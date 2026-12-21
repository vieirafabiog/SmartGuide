import { randomBytes } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthInstance } from '../../auth/auth.js';
import { createAuthGuards } from '../../auth/guards.js';
import type { Database } from '../../db/index.js';
import { WEBHOOK_EVENTS, webhooks } from '../../db/schema/index.js';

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
  url: z.string().trim().url().optional(),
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
      return reply.code(200).send({ webhook: updated });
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
