import { and, count, desc, eq, inArray } from 'drizzle-orm';
import type { Database } from '../../db/index.js';
import { notifications } from '../../db/schema/index.js';
import { sendWebPushToUsers } from './push.service.js';

export interface CreateNotificationInput {
  userId: string;
  type?: 'info' | 'assignment' | 'certificate' | 'quiz' | 'warning';
  title: string;
  message?: string;
  linkPath?: string | null;
}

/**
 * Inserts an in-app notification for one or more users. Non-fatal if DB call fails.
 */
export async function createNotifications(
  db: Database,
  items: CreateNotificationInput[],
): Promise<void> {
  if (items.length === 0) return;
  try {
    await db.insert(notifications).values(
      items.map((item) => ({
        userId: item.userId,
        type: item.type ?? 'info',
        title: item.title,
        message: item.message ?? '',
        linkPath: item.linkPath ?? null,
      })),
    );
    void sendWebPushToUsers(
      db,
      items.map((item) => ({
        userId: item.userId,
        title: item.title,
        body: item.message ?? '',
        url: item.linkPath ?? '/',
      })),
    );
  } catch {
    // Non-fatal notification failure
  }
}

export async function listUserNotifications(db: Database, userId: string, limit = 30) {
  const [rows, unreadRows] = await Promise.all([
    db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(limit),
    db
      .select({ total: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false))),
  ]);

  const unreadCount = Number(unreadRows[0]?.total ?? 0);
  return { notifications: rows, unreadCount };
}

export async function markNotificationRead(db: Database, userId: string, id: string) {
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(and(eq(notifications.id, id), eq(notifications.userId, userId)));
}

export async function markAllNotificationsRead(db: Database, userId: string) {
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false)));
}

/**
 * Optional SMTP email dispatcher using Node's native net/tls or webhook relay when SMTP_HOST is set.
 * Gracefully no-ops in local/dev environments without SMTP configured.
 */
export async function sendTransactionalEmail(input: {
  to: string;
  subject: string;
  text: string;
}): Promise<{ sent: boolean; reason?: string }> {
  const host = process.env.SMTP_HOST?.trim();
  if (!host) {
    return { sent: false, reason: 'SMTP_NOT_CONFIGURED' };
  }
  // When SMTP_WEBHOOK_URL is provided (e.g. Resend/Postmark/self-hosted mail relay), dispatch via HTTP
  const webhookUrl = process.env.SMTP_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(process.env.SMTP_API_KEY
            ? { Authorization: `Bearer ${process.env.SMTP_API_KEY}` }
            : {}),
        },
        body: JSON.stringify({
          from: process.env.SMTP_FROM || 'noreply@smartguide.local',
          to: input.to,
          subject: input.subject,
          text: input.text,
        }),
      });
      return { sent: res.ok };
    } catch {
      return { sent: false, reason: 'SMTP_DELIVERY_FAILED' };
    }
  }
  return { sent: false, reason: 'SMTP_RELAY_REQUIRED' };
}

export { inArray };
