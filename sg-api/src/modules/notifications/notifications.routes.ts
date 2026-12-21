import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import { and, eq, gt } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthInstance } from '../../auth/auth.js';
import { createAuthGuards } from '../../auth/guards.js';
import type { Database } from '../../db/index.js';
import { account, session, user, verification } from '../../db/schema/index.js';
import {
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  sendTransactionalEmail,
} from './notifications.service.js';
import {
  ensureVapidConfig,
  removePushSubscription,
  savePushSubscription,
  sendWebPushToUsers,
} from './push.service.js';

const pushSubscribeSchema = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({
    p256dh: z.string().min(10).max(500),
    auth: z.string().min(6).max(200),
  }),
});

const idParamSchema = z.object({ id: z.string().uuid() });

const forgotPasswordSchema = z.object({
  email: z.string().trim().email(),
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(16).max(128),
  newPassword: z.string().min(8).max(128),
});

export function registerNotificationAndAuthExtraRoutes(
  app: FastifyInstance,
  deps: { db: Database; auth: AuthInstance },
): void {
  const guards = createAuthGuards(deps.auth);

  app.get(
    '/api/v1/notifications',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const result = await listUserNotifications(deps.db, request.currentUser!.id);
      return reply.code(200).send(result);
    },
  );

  app.patch(
    '/api/v1/notifications/:id/read',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = idParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid ID' });
      }
      await markNotificationRead(deps.db, request.currentUser!.id, params.data.id);
      return reply.code(200).send({ ok: true });
    },
  );

  app.post(
    '/api/v1/notifications/read-all',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      await markAllNotificationsRead(deps.db, request.currentUser!.id);
      return reply.code(200).send({ ok: true });
    },
  );

  /** Returns the VAPID public key (auto-generating and persisting on first use if not in .env). */
  app.get(
    '/api/v1/push/vapid-public-key',
    { preHandler: [guards.requireAuth] },
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const cfg = await ensureVapidConfig(deps.db);
      return reply.code(200).send({
        publicKey: cfg.publicKey,
        configured: true,
      });
    },
  );

  app.post(
    '/api/v1/push/subscribe',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = pushSubscribeSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ errorCode: 'INVALID_SUBSCRIPTION', message: 'Invalid push subscription' });
      }
      await savePushSubscription(deps.db, {
        userId: request.currentUser!.id,
        endpoint: parsed.data.endpoint,
        p256dh: parsed.data.keys.p256dh,
        auth: parsed.data.keys.auth,
        userAgent: typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : null,
      });
      return reply.code(201).send({ subscribed: true });
    },
  );

  app.delete(
    '/api/v1/push/subscribe',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const body = z.object({ endpoint: z.string().url() }).safeParse(request.body);
      if (!body.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid endpoint' });
      }
      await removePushSubscription(deps.db, body.data.endpoint, request.currentUser!.id);
      return reply.code(200).send({ subscribed: false });
    },
  );

  app.post(
    '/api/v1/push/unsubscribe',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const body = z.object({ endpoint: z.string().url() }).safeParse(request.body);
      if (!body.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid endpoint' });
      }
      await removePushSubscription(deps.db, body.data.endpoint, request.currentUser!.id);
      return reply.code(200).send({ subscribed: false });
    },
  );

  app.post(
    '/api/v1/push/test',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      await sendWebPushToUsers(deps.db, [
        {
          userId: request.currentUser!.id,
          title: 'Smart Guide',
          body: 'As notificações push estão ativas neste dispositivo.',
          url: '/',
        },
      ]);
      return reply.code(200).send({ sent: true });
    },
  );

  /** Public password reset request (never reveals whether email exists). */
  app.post('/api/v1/auth/forgot-password', async (request: FastifyRequest, reply: FastifyReply) => {
    const parsed = forgotPasswordSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid email' });
    }

    const email = parsed.data.email.toLowerCase();
    const [found] = await deps.db
      .select({ id: user.id, name: user.name, email: user.email, isActive: user.isActive })
      .from(user)
      .where(eq(user.email, email))
      .limit(1);

    if (found && found.isActive) {
      const token = randomBytes(24).toString('hex');
      const tokenHash = createHash('sha256').update(token).digest('hex');
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
      const identifier = `pwd-reset:${found.id}`;
      await deps.db.delete(verification).where(eq(verification.identifier, identifier));
      await deps.db.insert(verification).values({
        id: randomUUID(),
        identifier,
        value: tokenHash,
        expiresAt,
      });

      const webUrl = (process.env.WEB_PUBLIC_URL || 'http://localhost:8081').replace(/\/+$/, '');
      const resetLink = `${webUrl}/forgot-password?token=${token}`;
      await sendTransactionalEmail({
        to: found.email,
        subject: 'Redefinição de senha — Smart Guide',
        text: `Olá ${found.name},\n\nUse o link abaixo para redefinir sua senha (válido por 1 hora):\n${resetLink}\n`,
      });
    }

    return reply.code(200).send({
      ok: true,
      message: 'Se o e-mail existir, enviaremos instruções de redefinição.',
    });
  });

  /** Complete password reset with valid token and revoke existing sessions. */
  app.post('/api/v1/auth/reset-password', async (request: FastifyRequest, reply: FastifyReply) => {
    const parsed = resetPasswordSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid payload' });
    }

    const now = new Date();
    const tokenHash = createHash('sha256').update(parsed.data.token).digest('hex');
    const [record] = await deps.db
      .select()
      .from(verification)
      .where(and(eq(verification.value, tokenHash), gt(verification.expiresAt, now)))
      .limit(1);

    if (!record || !record.identifier.startsWith('pwd-reset:')) {
      return reply.code(400).send({
        errorCode: 'INVALID_OR_EXPIRED_TOKEN',
        message: 'Token inválido ou expirado.',
      });
    }

    const userId = record.identifier.slice('pwd-reset:'.length);
    const passwordHash = await hashPassword(parsed.data.newPassword);

    await deps.db.transaction(async (tx) => {
      const updatedAcc = await tx
        .update(account)
        .set({ password: passwordHash, updatedAt: new Date() })
        .where(and(eq(account.userId, userId), eq(account.providerId, 'credential')))
        .returning({ id: account.id });
      if (updatedAcc.length === 0) {
        await tx.insert(account).values({
          id: randomUUID(),
          accountId: userId,
          providerId: 'credential',
          userId,
          password: passwordHash,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }
      await tx.delete(session).where(eq(session.userId, userId));
      await tx.delete(verification).where(eq(verification.id, record.id));
    });

    return reply.code(200).send({ ok: true });
  });
}
