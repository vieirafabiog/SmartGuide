import { and, eq, inArray } from 'drizzle-orm';
import * as webpush from 'web-push';
import type { Database } from '../../db/index.js';
import { instanceSettings, pushSubscriptions } from '../../db/schema/index.js';

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

let cachedVapid: VapidConfig | null = null;

/**
 * Resolves VAPID credentials with automatic first-run generation:
 * 1) Uses `VAPID_PUBLIC_KEY` + `VAPID_PRIVATE_KEY` from `.env` if provided.
 * 2) Otherwise loads persisted keys from `instance_settings`.
 * 3) If still absent, generates a fresh VAPID keypair automatically and persists it in `instance_settings`.
 */
export async function ensureVapidConfig(db: Database): Promise<VapidConfig> {
  const envPublic = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim();
  const envSubject =
    process.env.VAPID_SUBJECT?.trim() ||
    (process.env.SEED_ADMIN_EMAIL ? `mailto:${process.env.SEED_ADMIN_EMAIL}` : 'mailto:admin@smartguide.local');

  if (envPublic && envPrivate) {
    cachedVapid = { publicKey: envPublic, privateKey: envPrivate, subject: envSubject };
    webpush.setVapidDetails(cachedVapid.subject, cachedVapid.publicKey, cachedVapid.privateKey);
    return cachedVapid;
  }

  if (cachedVapid) {
    return cachedVapid;
  }

  const [settings] = await db
    .select({
      vapidPublicKey: instanceSettings.vapidPublicKey,
      vapidPrivateKey: instanceSettings.vapidPrivateKey,
      vapidSubject: instanceSettings.vapidSubject,
    })
    .from(instanceSettings)
    .where(eq(instanceSettings.id, 1))
    .limit(1);

  if (settings?.vapidPublicKey && settings?.vapidPrivateKey) {
    cachedVapid = {
      publicKey: settings.vapidPublicKey,
      privateKey: settings.vapidPrivateKey,
      subject: settings.vapidSubject || envSubject,
    };
    webpush.setVapidDetails(cachedVapid.subject, cachedVapid.publicKey, cachedVapid.privateKey);
    return cachedVapid;
  }

  const generated = webpush.generateVAPIDKeys();
  const subject = envSubject;
  try {
    await db
      .update(instanceSettings)
      .set({
        vapidPublicKey: generated.publicKey,
        vapidPrivateKey: generated.privateKey,
        vapidSubject: subject,
        updatedAt: new Date(),
      })
      .where(eq(instanceSettings.id, 1));
  } catch {
    // Non-fatal in minimal test environments without seeded instance_settings
  }

  cachedVapid = {
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
    subject,
  };
  webpush.setVapidDetails(cachedVapid.subject, cachedVapid.publicKey, cachedVapid.privateKey);
  return cachedVapid;
}

export async function savePushSubscription(
  db: Database,
  input: {
    userId: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    userAgent?: string | null;
  },
) {
  await db
    .insert(pushSubscriptions)
    .values({
      userId: input.userId,
      endpoint: input.endpoint,
      p256dh: input.p256dh,
      auth: input.auth,
      userAgent: input.userAgent ?? null,
    })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: {
        userId: input.userId,
        p256dh: input.p256dh,
        auth: input.auth,
        userAgent: input.userAgent ?? null,
      },
    });
}

export async function removePushSubscription(db: Database, endpoint: string, userId: string) {
  await db
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, userId)));
}

export async function sendWebPushToUsers(
  db: Database,
  items: Array<{ userId: string; title: string; body: string; url?: string | null }>,
): Promise<void> {
  if (items.length === 0) return;
  try {
    const vapid = await ensureVapidConfig(db);
    webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

    const userIds = Array.from(new Set(items.map((i) => i.userId)));
    const subs = await db
      .select()
      .from(pushSubscriptions)
      .where(inArray(pushSubscriptions.userId, userIds));

    if (subs.length === 0) return;

    const subsByUser = new Map<string, typeof subs>();
    for (const s of subs) {
      const list = subsByUser.get(s.userId) ?? [];
      list.push(s);
      subsByUser.set(s.userId, list);
    }

    const expiredEndpoints: string[] = [];

    await Promise.all(
      items.flatMap((item) => {
        const userSubs = subsByUser.get(item.userId) ?? [];
        const payload = JSON.stringify({
          title: item.title,
          body: item.body,
          url: item.url || '/',
          icon: '/icons/icon-192.png',
          badge: '/icons/icon-192.png',
        });

        return userSubs.map(async (sub) => {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: { p256dh: sub.p256dh, auth: sub.auth },
              },
              payload,
              { TTL: 86400 },
            );
          } catch (err: unknown) {
            const statusCode = (err as { statusCode?: number })?.statusCode;
            if (statusCode === 404 || statusCode === 410) {
              expiredEndpoints.push(sub.endpoint);
            }
          }
        });
      }),
    );

    if (expiredEndpoints.length > 0) {
      await db
        .delete(pushSubscriptions)
        .where(inArray(pushSubscriptions.endpoint, expiredEndpoints));
    }
  } catch {
    // Non-fatal web push error
  }
}
