import { createHmac, randomBytes } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthInstance } from '../../auth/auth.js';
import { createAuthGuards } from '../../auth/guards.js';
import type { Database } from '../../db/index.js';
import { WEBHOOK_EVENTS, webhooks } from '../../db/schema/index.js';
import { assertSafeWebhookUrl, UnsafeWebhookUrlError } from '../../security/ssrf.js';

const idParamSchema = z.object({ id: z.string().uuid() });

const createWebhookSchema = z.object({
  name: z.string().trim().min(1).max(120),
  url: z
    .string()
    .trim()
    .url()
    .refine((u) => u.startsWith('https://') || u.startsWith('http://'), 'Must be http(s) URL'),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1),
  secret: z.string().trim().min(12).max(128).optional(),
});

const updateWebhookSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  url: z
    .string()
    .trim()
    .url()
    .refine((u) => u.startsWith('https://') || u.startsWith('http://'), 'Must be http(s) URL')
    .optional(),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1).optional(),
  isActive: z.boolean().optional(),
});

export function registerWebhookRoutes(
  app: FastifyInstance,
  deps: { db: Database; auth: AuthInstance },
): void {
  const guards = createAuthGuards(deps.auth);

  app.get(
    '/api/v1/webhooks',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const rows = await deps.db.select().from(webhooks).orderBy(desc(webhooks.createdAt));
      return reply.code(200).send({
        webhooks: rows.map((w) => ({
          ...w,
          secret: `${w.secret.slice(0, 6)}••••••`,
        })),
      });
    },
  );

  app.post(
    '/api/v1/webhooks',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = createWebhookSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid webhook payload' });
      }
      try {
        await assertSafeWebhookUrl(parsed.data.url);
      } catch (err) {
        return reply.code(400).send({
          errorCode: 'UNSAFE_WEBHOOK_URL',
          message: err instanceof UnsafeWebhookUrlError ? err.message : 'Invalid webhook URL',
        });
      }
      const secret = parsed.data.secret || randomBytes(24).toString('hex');
      const [created] = await deps.db
        .insert(webhooks)
        .values({
          name: parsed.data.name,
          url: parsed.data.url,
          secret,
          events: parsed.data.events,
          createdBy: request.currentUser!.id,
        })
        .returning();
      return reply.code(201).send({ webhook: created });
    },
  );

  app.patch(
    '/api/v1/webhooks/:id',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = idParamSchema.safeParse(request.params);
      const body = updateWebhookSchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid payload' });
      }
      if (body.data.url !== undefined) {
        try {
          await assertSafeWebhookUrl(body.data.url);
        } catch (err) {
          return reply.code(400).send({
            errorCode: 'UNSAFE_WEBHOOK_URL',
            message: err instanceof UnsafeWebhookUrlError ? err.message : 'Invalid webhook URL',
          });
        }
      }
      const [updated] = await deps.db
        .update(webhooks)
        .set({
          ...(body.data.name !== undefined ? { name: body.data.name } : {}),
          ...(body.data.url !== undefined ? { url: body.data.url } : {}),
          ...(body.data.events !== undefined ? { events: body.data.events } : {}),
          ...(body.data.isActive !== undefined ? { isActive: body.data.isActive } : {}),
        })
        .where(eq(webhooks.id, params.data.id))
        .returning();
      if (!updated) {
        return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Webhook not found' });
      }
      return reply.code(200).send({
        webhook: {
          ...updated,
          secret: `${updated.secret.slice(0, 6)}••••••`,
        },
      });
    },
  );

  app.post(
    '/api/v1/webhooks/:id/test',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = idParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid ID' });
      }
      const [hook] = await deps.db
        .select()
        .from(webhooks)
        .where(eq(webhooks.id, params.data.id))
        .limit(1);
      if (!hook) {
        return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Webhook not found' });
      }
      try {
        await assertSafeWebhookUrl(hook.url);
      } catch (err) {
        return reply.code(400).send({
          errorCode: 'UNSAFE_WEBHOOK_URL',
          message: err instanceof UnsafeWebhookUrlError ? err.message : 'Invalid webhook URL',
        });
      }

      const bodyStr = JSON.stringify({
        event: 'webhook.test',
        timestamp: new Date().toISOString(),
        data: { webhookId: hook.id, name: hook.name, test: true },
      });
      const signature = createHmac('sha256', hook.secret).update(bodyStr).digest('hex');

      try {
        const res = await fetch(hook.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-SmartGuide-Event': 'webhook.test',
            'X-SmartGuide-Signature': `sha256=${signature}`,
          },
          body: bodyStr,
          signal: AbortSignal.timeout(5000),
        });
        await deps.db
          .update(webhooks)
          .set({ lastTriggeredAt: new Date() })
          .where(eq(webhooks.id, hook.id));
        return reply.code(200).send({
          ok: res.ok,
          statusCode: res.status,
          message: res.ok ? `HTTP ${res.status}` : `Endpoint returned HTTP ${res.status}`,
        });
      } catch (err) {
        return reply.code(200).send({
          ok: false,
          statusCode: 0,
          message: err instanceof Error ? err.message : 'Request failed',
        });
      }
    },
  );

  app.delete(
    '/api/v1/webhooks/:id',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = idParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid ID' });
      }
      await deps.db.delete(webhooks).where(eq(webhooks.id, params.data.id));
      return reply.code(204).send();
    },
  );
}
