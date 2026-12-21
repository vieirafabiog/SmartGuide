import { and, asc, count, desc, eq, gte, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthInstance } from '../../auth/auth.js';
import { createAuthGuards } from '../../auth/guards.js';
import type { AppEnv } from '../../config/env.js';
import type { Database } from '../../db/index.js';
import {
  AI_AUDIT_STATUSES,
  AI_MANAGER_SCOPES,
  AI_OVERRIDE_MODES,
  AI_PROVIDER_TYPES,
  aiAuditLogs,
  aiConversations,
  aiKnowledgeChunks,
  aiMessages,
  aiProviders,
  aiSettings,
  aiUserOverrides,
  USER_ROLES,
  user,
} from '../../db/schema/index.js';
import { decryptSecret, encryptSecret, maskApiKey } from '../../security/crypto.js';
import {
  generateLlmCompletion,
  testLlmConnection,
  type FetchLike,
  type LlmProviderConfig,
} from './providers.js';
import {
  buildGroundedSystemPrompt,
  collectAuthorizedAnalytics,
  ensureAiSettings,
  evaluateUserAiAccess,
  reindexAllKnowledge,
  searchAuthorizedKnowledge,
} from './rls-rag.service.js';

const uuidParamSchema = z.object({ id: z.string().uuid() });
const userIdParamSchema = z.object({ userId: z.string().min(1) });

const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
});

const renameConversationSchema = z.object({
  title: z.string().trim().min(1).max(160),
});

const sendMessageSchema = z.object({
  content: z.string().trim().min(1).max(4000),
});

const createProviderSchema = z.object({
  name: z.string().trim().min(1).max(120),
  providerType: z.enum(AI_PROVIDER_TYPES),
  model: z.string().trim().min(1).max(160),
  baseUrl: z.string().trim().max(500).nullable().optional(),
  apiKey: z.string().trim().max(500).nullable().optional(),
  customHeaders: z.record(z.string(), z.string()).nullable().optional(),
  maxTokens: z.coerce.number().int().min(64).max(32768).optional().default(1024),
  temperature: z.coerce.number().min(0).max(2).optional().default(0.2),
  isActive: z.boolean().optional().default(false),
});

const updateProviderSchema = createProviderSchema.partial();

const testProviderSchema = z.object({
  providerId: z.string().uuid().optional(),
  providerType: z.enum(AI_PROVIDER_TYPES).optional(),
  model: z.string().trim().min(1).max(160).optional(),
  baseUrl: z.string().trim().max(500).nullable().optional(),
  apiKey: z.string().trim().max(500).nullable().optional(),
  customHeaders: z.record(z.string(), z.string()).nullable().optional(),
});

const updateSettingsSchema = z.object({
  isEnabled: z.boolean().optional(),
  activeProviderId: z.string().uuid().nullable().optional(),
  allowedRoles: z.array(z.enum(USER_ROLES)).optional(),
  allowedGroupIds: z.array(z.string().uuid()).optional(),
  allowTrainingQa: z.boolean().optional(),
  allowSelfAnalytics: z.boolean().optional(),
  allowTeamAnalytics: z.boolean().optional(),
  managerScope: z.enum(AI_MANAGER_SCOPES).optional(),
  dailyMessageLimit: z.coerce.number().int().min(0).max(10000).optional(),
  monthlyTokenLimit: z.coerce.number().int().min(0).max(100000000).optional(),
  systemInstructions: z.string().max(4000).optional(),
});

const upsertOverrideSchema = z.object({
  mode: z.enum(AI_OVERRIDE_MODES),
  dailyMessageLimitOverride: z.coerce.number().int().min(0).max(10000).nullable().optional(),
  reason: z.string().trim().max(300).optional().default(''),
});

const auditQuerySchema = z.object({
  userId: z.string().optional(),
  status: z.enum(AI_AUDIT_STATUSES).optional(),
  providerName: z.string().optional(),
  days: z.coerce.number().int().min(1).max(365).optional().default(30),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(20),
});

function toPublicProvider(p: typeof aiProviders.$inferSelect) {
  return {
    id: p.id,
    name: p.name,
    providerType: p.providerType,
    model: p.model,
    baseUrl: p.baseUrl,
    hasApiKey: Boolean(p.encryptedApiKey),
    apiKeyMasked: maskApiKey(p.apiKeyLast4),
    customHeaders: p.customHeadersJson ?? null,
    maxTokens: p.maxTokens,
    temperature: p.temperature,
    isActive: p.isActive,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export function registerAiRoutes(
  app: FastifyInstance,
  deps: { db: Database; auth: AuthInstance; env: AppEnv; fetchImpl?: FetchLike },
): void {
  const guards = createAuthGuards(deps.auth);
  const masterSecret = deps.env.AI_ENCRYPTION_KEY || deps.env.BETTER_AUTH_SECRET;
  const fetchFn = deps.fetchImpl ?? fetch;

  // ==================== USER AI ENDPOINTS ====================

  app.get(
    '/api/v1/ai/access',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const actor = request.currentUser!;
      const access = await evaluateUserAiAccess(deps.db, actor);
      return reply.code(200).send({
        enabled: access.enabled,
        canAccess: access.canAccess,
        reason: access.reason ?? null,
        capabilities: access.capabilities,
        quota: access.quota,
        activeModel: access.activeModel,
      });
    },
  );

  app.get(
    '/api/v1/ai/conversations',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const rows = await deps.db
        .select()
        .from(aiConversations)
        .where(eq(aiConversations.userId, request.currentUser!.id))
        .orderBy(desc(aiConversations.updatedAt))
        .limit(50);
      return reply.code(200).send({ conversations: rows });
    },
  );

  app.post(
    '/api/v1/ai/conversations',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const actor = request.currentUser!;
      const access = await evaluateUserAiAccess(deps.db, actor);
      if (!access.enabled || !access.canAccess) {
        return reply.code(403).send({
          errorCode: access.reason || 'FORBIDDEN',
          message: 'AI Assistant is not available for your account',
        });
      }
      const parsed = createConversationSchema.safeParse(request.body ?? {});
      if (!parsed.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid payload' });
      }
      const [created] = await deps.db
        .insert(aiConversations)
        .values({
          userId: actor.id,
          title: parsed.data.title || 'Nova conversa',
        })
        .returning();
      return reply.code(201).send({ conversation: created });
    },
  );

  app.get(
    '/api/v1/ai/conversations/:id',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = uuidParamSchema.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid ID' });

      const [conv] = await deps.db
        .select()
        .from(aiConversations)
        .where(
          and(eq(aiConversations.id, params.data.id), eq(aiConversations.userId, request.currentUser!.id)),
        )
        .limit(1);
      if (!conv) return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Conversation not found' });

      const messages = await deps.db
        .select()
        .from(aiMessages)
        .where(eq(aiMessages.conversationId, conv.id))
        .orderBy(asc(aiMessages.createdAt));

      return reply.code(200).send({ conversation: conv, messages });
    },
  );

  app.patch(
    '/api/v1/ai/conversations/:id',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = uuidParamSchema.safeParse(request.params);
      const body = renameConversationSchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid payload' });
      }
      const [updated] = await deps.db
        .update(aiConversations)
        .set({ title: body.data.title, updatedAt: new Date() })
        .where(
          and(eq(aiConversations.id, params.data.id), eq(aiConversations.userId, request.currentUser!.id)),
        )
        .returning();
      if (!updated) return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Conversation not found' });
      return reply.code(200).send({ conversation: updated });
    },
  );

  app.delete(
    '/api/v1/ai/conversations/:id',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = uuidParamSchema.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid ID' });
      await deps.db
        .delete(aiConversations)
        .where(
          and(eq(aiConversations.id, params.data.id), eq(aiConversations.userId, request.currentUser!.id)),
        );
      return reply.code(204).send();
    },
  );

  app.post(
    '/api/v1/ai/conversations/:id/messages',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = uuidParamSchema.safeParse(request.params);
      const body = sendMessageSchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid message payload' });
      }

      const actor = request.currentUser!;
      const [conv] = await deps.db
        .select()
        .from(aiConversations)
        .where(and(eq(aiConversations.id, params.data.id), eq(aiConversations.userId, actor.id)))
        .limit(1);
      if (!conv) return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Conversation not found' });

      const access = await evaluateUserAiAccess(deps.db, actor);
      if (!access.enabled || !access.canAccess) {
        await deps.db.insert(aiAuditLogs).values({
          userId: actor.id,
          conversationId: conv.id,
          status: 'blocked',
          errorCode: access.reason || 'FORBIDDEN',
        });
        return reply.code(403).send({
          errorCode: access.reason || 'FORBIDDEN',
          message: 'AI Assistant access denied',
        });
      }

      if (access.reason === 'AI_QUOTA_EXCEEDED') {
        await deps.db.insert(aiAuditLogs).values({
          userId: actor.id,
          conversationId: conv.id,
          status: 'quota_exceeded',
          errorCode: 'AI_QUOTA_EXCEEDED',
        });
        return reply.code(429).send({
          errorCode: 'AI_QUOTA_EXCEEDED',
          message: 'Daily or monthly AI usage limit reached',
        });
      }

      const settings = await ensureAiSettings(deps.db);
      const [provider] = settings.activeProviderId
        ? await deps.db.select().from(aiProviders).where(eq(aiProviders.id, settings.activeProviderId)).limit(1)
        : await deps.db.select().from(aiProviders).where(eq(aiProviders.isActive, true)).limit(1);

      if (!provider) {
        return reply.code(503).send({
          errorCode: 'NO_ACTIVE_PROVIDER',
          message: 'No active AI provider configured',
        });
      }

      // Persist user message
      const [userMsg] = await deps.db
        .insert(aiMessages)
        .values({
          conversationId: conv.id,
          role: 'user',
          content: body.data.content,
        })
        .returning();

      // Auto-title conversation on first message
      const historyRows = await deps.db
        .select()
        .from(aiMessages)
        .where(eq(aiMessages.conversationId, conv.id))
        .orderBy(asc(aiMessages.createdAt));

      if (historyRows.length === 1 && conv.title === 'Nova conversa') {
        const autoTitle = body.data.content.slice(0, 60);
        await deps.db
          .update(aiConversations)
          .set({ title: autoTitle, updatedAt: new Date() })
          .where(eq(aiConversations.id, conv.id));
      }

      // Strictly RLS-filtered knowledge retrieval & analytics
      const citations = access.capabilities.trainingQa
        ? await searchAuthorizedKnowledge(deps.db, actor, body.data.content, 6)
        : [];
      const analytics = await collectAuthorizedAnalytics(deps.db, actor, access);

      const systemPrompt = buildGroundedSystemPrompt({
        userName: actor.name,
        userRole: actor.role,
        customInstructions: access.settings.systemInstructions,
        citations,
        analyticsContext: analytics.contextText,
      });

      const llmMessages = historyRows.slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      let decryptedKey: string | null = null;
      if (provider.encryptedApiKey) {
        decryptedKey = decryptSecret(provider.encryptedApiKey, masterSecret);
      }

      const started = Date.now();
      try {
        const completion = await generateLlmCompletion(
          {
            providerType: provider.providerType,
            model: provider.model,
            apiKey: decryptedKey,
            baseUrl: provider.baseUrl,
            customHeaders: provider.customHeadersJson,
            maxTokens: provider.maxTokens,
            temperature: provider.temperature,
          },
          {
            systemPrompt,
            messages: llmMessages,
          },
          fetchFn,
        );

        const latencyMs = Date.now() - started;
        const [assistantMsg] = await deps.db
          .insert(aiMessages)
          .values({
            conversationId: conv.id,
            role: 'assistant',
            content: completion.content,
            citationsJson: citations,
            providerName: provider.name,
            model: completion.model,
            inputTokens: completion.inputTokens,
            outputTokens: completion.outputTokens,
          })
          .returning();

        await deps.db
          .update(aiConversations)
          .set({ updatedAt: new Date() })
          .where(eq(aiConversations.id, conv.id));

        const consultedIds = Array.from(new Set(citations.map((c) => c.trainingId)));
        await deps.db.insert(aiAuditLogs).values({
          userId: actor.id,
          conversationId: conv.id,
          providerId: provider.id,
          providerName: provider.name,
          model: completion.model,
          status: 'success',
          inputTokens: completion.inputTokens,
          outputTokens: completion.outputTokens,
          latencyMs,
          consultedTrainingIds: consultedIds,
          toolsUsed: analytics.toolsUsed,
        });

        return reply.code(201).send({
          userMessage: userMsg,
          assistantMessage: assistantMsg,
          citations,
          usage: {
            inputTokens: completion.inputTokens,
            outputTokens: completion.outputTokens,
          },
        });
      } catch (err) {
        const latencyMs = Date.now() - started;
        await deps.db.insert(aiAuditLogs).values({
          userId: actor.id,
          conversationId: conv.id,
          providerId: provider.id,
          providerName: provider.name,
          model: provider.model,
          status: 'error',
          latencyMs,
          errorCode: err instanceof Error ? err.message.slice(0, 120) : 'LLM_ERROR',
        });
        return reply.code(502).send({
          errorCode: 'AI_PROVIDER_ERROR',
          message: 'Não foi possível obter resposta do provedor de IA. Tente novamente em instantes.',
        });
      }
    },
  );

  // ==================== ADMIN GOVERNANCE ENDPOINTS ====================

  app.get(
    '/api/v1/ai/admin/settings',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const settings = await ensureAiSettings(deps.db);
      return reply.code(200).send({ settings });
    },
  );

  app.patch(
    '/api/v1/ai/admin/settings',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = updateSettingsSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid AI settings payload' });
      }
      await ensureAiSettings(deps.db);
      const d = parsed.data;
      const [updated] = await deps.db
        .update(aiSettings)
        .set({
          ...(d.isEnabled !== undefined ? { isEnabled: d.isEnabled } : {}),
          ...(d.activeProviderId !== undefined ? { activeProviderId: d.activeProviderId } : {}),
          ...(d.allowedRoles !== undefined ? { allowedRoles: d.allowedRoles } : {}),
          ...(d.allowedGroupIds !== undefined ? { allowedGroupIds: d.allowedGroupIds } : {}),
          ...(d.allowTrainingQa !== undefined ? { allowTrainingQa: d.allowTrainingQa } : {}),
          ...(d.allowSelfAnalytics !== undefined ? { allowSelfAnalytics: d.allowSelfAnalytics } : {}),
          ...(d.allowTeamAnalytics !== undefined ? { allowTeamAnalytics: d.allowTeamAnalytics } : {}),
          ...(d.managerScope !== undefined ? { managerScope: d.managerScope } : {}),
          ...(d.dailyMessageLimit !== undefined ? { dailyMessageLimit: d.dailyMessageLimit } : {}),
          ...(d.monthlyTokenLimit !== undefined ? { monthlyTokenLimit: d.monthlyTokenLimit } : {}),
          ...(d.systemInstructions !== undefined ? { systemInstructions: d.systemInstructions } : {}),
          updatedAt: new Date(),
        })
        .where(eq(aiSettings.id, 1))
        .returning();
      return reply.code(200).send({ settings: updated });
    },
  );

  app.get(
    '/api/v1/ai/admin/providers',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const rows = await deps.db.select().from(aiProviders).orderBy(desc(aiProviders.createdAt));
      return reply.code(200).send({ providers: rows.map(toPublicProvider) });
    },
  );

  app.post(
    '/api/v1/ai/admin/providers',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = createProviderSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid provider payload' });
      }
      const d = parsed.data;
      const encrypted = d.apiKey ? encryptSecret(d.apiKey, masterSecret) : null;
      const last4 = d.apiKey ? d.apiKey.slice(-4) : null;

      const created = await deps.db.transaction(async (tx) => {
        if (d.isActive) {
          await tx.update(aiProviders).set({ isActive: false });
        }
        const [row] = await tx
          .insert(aiProviders)
          .values({
            name: d.name,
            providerType: d.providerType,
            model: d.model,
            baseUrl: d.baseUrl || null,
            encryptedApiKey: encrypted,
            apiKeyLast4: last4,
            customHeadersJson: d.customHeaders ?? null,
            maxTokens: d.maxTokens,
            temperature: d.temperature,
            isActive: d.isActive,
            createdBy: request.currentUser!.id,
          })
          .returning();
        if (d.isActive && row) {
          await tx
            .update(aiSettings)
            .set({ activeProviderId: row.id, updatedAt: new Date() })
            .where(eq(aiSettings.id, 1));
        }
        return row!;
      });

      return reply.code(201).send({ provider: toPublicProvider(created) });
    },
  );

  app.patch(
    '/api/v1/ai/admin/providers/:id',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = uuidParamSchema.safeParse(request.params);
      const body = updateProviderSchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid provider update payload' });
      }
      const d = body.data;
      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (d.name !== undefined) patch.name = d.name;
      if (d.providerType !== undefined) patch.providerType = d.providerType;
      if (d.model !== undefined) patch.model = d.model;
      if (d.baseUrl !== undefined) patch.baseUrl = d.baseUrl || null;
      if (d.customHeaders !== undefined) patch.customHeadersJson = d.customHeaders;
      if (d.maxTokens !== undefined) patch.maxTokens = d.maxTokens;
      if (d.temperature !== undefined) patch.temperature = d.temperature;
      if (d.apiKey !== undefined && d.apiKey !== null && d.apiKey !== '') {
        patch.encryptedApiKey = encryptSecret(d.apiKey, masterSecret);
        patch.apiKeyLast4 = d.apiKey.slice(-4);
      }

      const [updated] = await deps.db
        .update(aiProviders)
        .set(patch)
        .where(eq(aiProviders.id, params.data.id))
        .returning();
      if (!updated) return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Provider not found' });
      return reply.code(200).send({ provider: toPublicProvider(updated) });
    },
  );

  app.post(
    '/api/v1/ai/admin/providers/:id/activate',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = uuidParamSchema.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid ID' });

      const [target] = await deps.db
        .select()
        .from(aiProviders)
        .where(eq(aiProviders.id, params.data.id))
        .limit(1);
      if (!target) return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Provider not found' });

      await deps.db.transaction(async (tx) => {
        await tx.update(aiProviders).set({ isActive: false });
        await tx.update(aiProviders).set({ isActive: true, updatedAt: new Date() }).where(eq(aiProviders.id, target.id));
        await tx
          .update(aiSettings)
          .set({ activeProviderId: target.id, updatedAt: new Date() })
          .where(eq(aiSettings.id, 1));
      });

      return reply.code(200).send({ activated: true, providerId: target.id });
    },
  );

  app.delete(
    '/api/v1/ai/admin/providers/:id',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = uuidParamSchema.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid ID' });
      await deps.db.delete(aiProviders).where(eq(aiProviders.id, params.data.id));
      return reply.code(204).send();
    },
  );

  app.post(
    '/api/v1/ai/admin/providers/test',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = testProviderSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid test payload' });
      }
      const d = parsed.data;
      let cfg: LlmProviderConfig;

      if (d.providerId) {
        const [saved] = await deps.db
          .select()
          .from(aiProviders)
          .where(eq(aiProviders.id, d.providerId))
          .limit(1);
        if (!saved) return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Provider not found' });
        cfg = {
          providerType: d.providerType ?? saved.providerType,
          model: d.model ?? saved.model,
          baseUrl: d.baseUrl !== undefined ? d.baseUrl : saved.baseUrl,
          apiKey: d.apiKey
            ? d.apiKey
            : saved.encryptedApiKey
              ? decryptSecret(saved.encryptedApiKey, masterSecret)
              : null,
          customHeaders: d.customHeaders !== undefined ? d.customHeaders : saved.customHeadersJson,
        };
      } else {
        if (!d.providerType || !d.model) {
          return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'providerType and model are required' });
        }
        cfg = {
          providerType: d.providerType,
          model: d.model,
          baseUrl: d.baseUrl ?? null,
          apiKey: d.apiKey ?? null,
          customHeaders: d.customHeaders ?? null,
        };
      }

      const result = await testLlmConnection(cfg, fetchFn);
      return reply.code(200).send(result);
    },
  );

  app.get(
    '/api/v1/ai/admin/overrides',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const rows = await deps.db
        .select({
          userId: aiUserOverrides.userId,
          userName: user.name,
          userEmail: user.email,
          userRole: user.role,
          mode: aiUserOverrides.mode,
          dailyMessageLimitOverride: aiUserOverrides.dailyMessageLimitOverride,
          reason: aiUserOverrides.reason,
          updatedAt: aiUserOverrides.updatedAt,
        })
        .from(aiUserOverrides)
        .innerJoin(user, eq(aiUserOverrides.userId, user.id))
        .orderBy(desc(aiUserOverrides.updatedAt));
      return reply.code(200).send({ overrides: rows });
    },
  );

  app.put(
    '/api/v1/ai/admin/overrides/:userId',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = userIdParamSchema.safeParse(request.params);
      const body = upsertOverrideSchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid override payload' });
      }
      const [row] = await deps.db
        .insert(aiUserOverrides)
        .values({
          userId: params.data.userId,
          mode: body.data.mode,
          dailyMessageLimitOverride: body.data.dailyMessageLimitOverride ?? null,
          reason: body.data.reason,
          updatedBy: request.currentUser!.id,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: aiUserOverrides.userId,
          set: {
            mode: body.data.mode,
            dailyMessageLimitOverride: body.data.dailyMessageLimitOverride ?? null,
            reason: body.data.reason,
            updatedBy: request.currentUser!.id,
            updatedAt: new Date(),
          },
        })
        .returning();
      return reply.code(200).send({ override: row });
    },
  );

  app.delete(
    '/api/v1/ai/admin/overrides/:userId',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = userIdParamSchema.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid ID' });
      await deps.db.delete(aiUserOverrides).where(eq(aiUserOverrides.userId, params.data.userId));
      return reply.code(204).send();
    },
  );

  app.get(
    '/api/v1/ai/admin/audit',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = auditQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.code(400).send({ errorCode: 'INVALID_QUERY', message: 'Invalid audit query' });
      }
      const { userId, status, providerName, days, page, pageSize } = parsed.data;
      const since = new Date(Date.now() - days * 86400 * 1000);
      const conditions = [gte(aiAuditLogs.createdAt, since)];
      if (userId) conditions.push(eq(aiAuditLogs.userId, userId));
      if (status) conditions.push(eq(aiAuditLogs.status, status));
      if (providerName) conditions.push(eq(aiAuditLogs.providerName, providerName));
      const whereClause = and(...conditions);

      const [summaryRow, rows] = await Promise.all([
        deps.db
          .select({
            total: count(),
            totalInputTokens: sql<number>`coalesce(sum(${aiAuditLogs.inputTokens}), 0)`,
            totalOutputTokens: sql<number>`coalesce(sum(${aiAuditLogs.outputTokens}), 0)`,
          })
          .from(aiAuditLogs)
          .where(whereClause),
        deps.db
          .select({
            id: aiAuditLogs.id,
            userId: aiAuditLogs.userId,
            userName: user.name,
            userEmail: user.email,
            providerName: aiAuditLogs.providerName,
            model: aiAuditLogs.model,
            status: aiAuditLogs.status,
            inputTokens: aiAuditLogs.inputTokens,
            outputTokens: aiAuditLogs.outputTokens,
            latencyMs: aiAuditLogs.latencyMs,
            consultedTrainingIds: aiAuditLogs.consultedTrainingIds,
            toolsUsed: aiAuditLogs.toolsUsed,
            errorCode: aiAuditLogs.errorCode,
            createdAt: aiAuditLogs.createdAt,
          })
          .from(aiAuditLogs)
          .innerJoin(user, eq(aiAuditLogs.userId, user.id))
          .where(whereClause)
          .orderBy(desc(aiAuditLogs.createdAt))
          .limit(pageSize)
          .offset((page - 1) * pageSize),
      ]);

      const total = Number(summaryRow[0]?.total ?? 0);
      return reply.code(200).send({
        logs: rows,
        summary: {
          totalRequests: total,
          totalTokens:
            Number(summaryRow[0]?.totalInputTokens ?? 0) +
            Number(summaryRow[0]?.totalOutputTokens ?? 0),
        },
        pagination: {
          page,
          pageSize,
          total,
          totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
        },
      });
    },
  );

  app.get(
    '/api/v1/ai/admin/knowledge/status',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const [settings, chunkCount] = await Promise.all([
        ensureAiSettings(deps.db),
        deps.db.select({ total: count() }).from(aiKnowledgeChunks),
      ]);
      return reply.code(200).send({
        indexedSteps: Number(chunkCount[0]?.total ?? 0),
        lastIndexedAt: settings.lastIndexedAt,
      });
    },
  );

  app.post(
    '/api/v1/ai/admin/knowledge/reindex',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const res = await reindexAllKnowledge(deps.db);
      return reply.code(200).send(res);
    },
  );
}
