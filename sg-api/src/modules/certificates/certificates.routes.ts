import { asc, count, desc, eq, ilike } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthInstance } from '../../auth/auth.js';
import { createAuthGuards } from '../../auth/guards.js';
import { canViewTraining } from '../../auth/permissions.js';
import { resolveEffectiveTrainingPermission } from '../../auth/training-access.js';
import type { Database } from '../../db/index.js';
import {
  CERTIFICATE_BORDER_STYLES,
  CERTIFICATE_LAYOUTS,
  certificates,
  certificateTemplates,
  instanceSettings,
  trainings,
} from '../../db/schema/index.js';
import { issueCertificateIfEligible } from './certificates.service.js';

const trainingIdParamSchema = z.object({
  trainingId: z.string().uuid(),
});

const templateIdParamSchema = z.object({
  id: z.string().uuid(),
});

const verifyCodeParamSchema = z.object({
  code: z.string().trim().min(4).max(64),
});

const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Invalid hex color');

const listTemplatesQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const createTemplateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional().default(''),
  isDefault: z.boolean().optional().default(false),
  layout: z.enum(CERTIFICATE_LAYOUTS).optional().default('executive'),
  primaryColor: hexColorSchema.optional().default('#D97706'),
  secondaryColor: hexColorSchema.optional().default('#0F172A'),
  accentColor: hexColorSchema.optional().default('#F59E0B'),
  backgroundColor: hexColorSchema.optional().default('#FFFFFF'),
  textColor: hexColorSchema.optional().default('#111C2A'),
  borderStyle: z.enum(CERTIFICATE_BORDER_STYLES).optional().default('double'),
  titleText: z.string().trim().min(1).max(180).optional().default('Certificado de Conclusão'),
  subtitleText: z.string().trim().max(240).optional().default('Certificamos para os devidos fins que'),
  bodyTemplate: z.string().trim().min(1).max(2000).optional().default(
    'concluiu com êxito o treinamento "{{trainingTitle}}" em {{completedDate}}, atendendo integralmente aos requisitos estabelecidos.',
  ),
  footerText: z.string().trim().max(500).optional().default(''),
  signerName: z.string().trim().max(120).nullable().optional(),
  signerRole: z.string().trim().max(120).nullable().optional(),
  secondarySignerName: z.string().trim().max(120).nullable().optional(),
  secondarySignerRole: z.string().trim().max(120).nullable().optional(),
  logoUrl: z
    .string()
    .trim()
    .max(2048)
    .refine(
      (val) => val === '' || val.startsWith('/api/v1/media/') || /^https?:\/\//i.test(val),
      'Must be an http(s) URL or internal media path',
    )
    .nullable()
    .optional(),
  backgroundImageUrl: z
    .string()
    .trim()
    .max(2048)
    .refine(
      (val) => val === '' || val.startsWith('/api/v1/media/') || /^https?:\/\//i.test(val),
      'Must be an http(s) URL or internal media path',
    )
    .nullable()
    .optional(),
  showQrCode: z.boolean().optional().default(true),
  showScore: z.boolean().optional().default(true),
  showDuration: z.boolean().optional().default(true),
});

const updateTemplateSchema = createTemplateSchema.partial();

export function registerCertificateRoutes(
  app: FastifyInstance,
  deps: { db: Database; auth: AuthInstance },
): void {
  const guards = createAuthGuards(deps.auth);

  // ==================== CERTIFICATE TEMPLATES CRUD ====================

  app.get(
    '/api/v1/certificate-templates',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = listTemplatesQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.code(400).send({ errorCode: 'INVALID_QUERY', message: 'Invalid query params' });
      }
      const { search, page, pageSize } = parsed.data;
      const whereClause = search ? ilike(certificateTemplates.name, `%${search}%`) : undefined;

      const [totalRow] = await deps.db
        .select({ total: count() })
        .from(certificateTemplates)
        .where(whereClause);
      const total = Number(totalRow?.total ?? 0);

      const rows = await deps.db
        .select()
        .from(certificateTemplates)
        .where(whereClause)
        .orderBy(desc(certificateTemplates.isDefault), asc(certificateTemplates.name))
        .limit(pageSize)
        .offset((page - 1) * pageSize);

      return reply.code(200).send({
        templates: rows,
        pagination: {
          page,
          pageSize,
          total,
          totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
        },
      });
    },
  );

  app.post(
    '/api/v1/certificate-templates',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'creator'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = createTemplateSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: parsed.error.issues.map((i) => i.message).join('; '),
        });
      }

      try {
        const created = await deps.db.transaction(async (tx) => {
          if (parsed.data.isDefault) {
            await tx.update(certificateTemplates).set({ isDefault: false });
          }
          const [row] = await tx
            .insert(certificateTemplates)
            .values({
              ...parsed.data,
              signerName: parsed.data.signerName || null,
              signerRole: parsed.data.signerRole || null,
              secondarySignerName: parsed.data.secondarySignerName || null,
              secondarySignerRole: parsed.data.secondarySignerRole || null,
              logoUrl: parsed.data.logoUrl || null,
              backgroundImageUrl: parsed.data.backgroundImageUrl || null,
            })
            .returning();
          return row!;
        });
        return reply.code(201).send({ template: created });
      } catch (err) {
        const pgCode =
          (err as { code?: string; cause?: { code?: string } })?.code ??
          (err as { cause?: { code?: string } })?.cause?.code;
        if (pgCode === '23505') {
          return reply.code(409).send({
            errorCode: 'TEMPLATE_NAME_EXISTS',
            message: 'Já existe um modelo de certificado com este nome.',
          });
        }
        throw err;
      }
    },
  );

  app.patch(
    '/api/v1/certificate-templates/:id',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'creator'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = templateIdParamSchema.safeParse(request.params);
      const parsed = updateTemplateSchema.safeParse(request.body);
      if (!params.success || !parsed.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: parsed.success ? 'Invalid template ID' : parsed.error.issues.map((i) => i.message).join('; '),
        });
      }

      try {
        const updated = await deps.db.transaction(async (tx) => {
          if (parsed.data.isDefault) {
            await tx.update(certificateTemplates).set({ isDefault: false });
          }
          const [row] = await tx
            .update(certificateTemplates)
            .set({
              ...parsed.data,
              updatedAt: new Date(),
            })
            .where(eq(certificateTemplates.id, params.data.id))
            .returning();
          return row ?? null;
        });
        if (!updated) {
          return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Template not found' });
        }
        return reply.code(200).send({ template: updated });
      } catch (err) {
        const pgCode =
          (err as { code?: string; cause?: { code?: string } })?.code ??
          (err as { cause?: { code?: string } })?.cause?.code;
        if (pgCode === '23505') {
          return reply.code(409).send({
            errorCode: 'TEMPLATE_NAME_EXISTS',
            message: 'Já existe um modelo de certificado com este nome.',
          });
        }
        throw err;
      }
    },
  );

  app.delete(
    '/api/v1/certificate-templates/:id',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'creator'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = templateIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid template ID' });
      }
      const deleted = await deps.db
        .delete(certificateTemplates)
        .where(eq(certificateTemplates.id, params.data.id))
        .returning({ id: certificateTemplates.id });
      if (deleted.length === 0) {
        return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Template not found' });
      }
      return reply.code(204).send();
    },
  );

  // ==================== USER CERTIFICATES & PUBLIC VERIFY ====================

  app.get(
    '/api/v1/certificates/me',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const currentUser = request.currentUser!;
      const rows = await deps.db
        .select()
        .from(certificates)
        .where(eq(certificates.userId, currentUser.id))
        .orderBy(desc(certificates.issuedAt));

      const [settings] = await deps.db
        .select({
          certificateFooterText: instanceSettings.certificateFooterText,
          logoUrl: instanceSettings.logoUrl,
        })
        .from(instanceSettings)
        .where(eq(instanceSettings.id, 1))
        .limit(1);

      return reply.code(200).send({
        certificates: rows,
        footerText: settings?.certificateFooterText ?? null,
        issuerLogoUrl: settings?.logoUrl ?? null,
      });
    },
  );

  app.post(
    '/api/v1/trainings/:trainingId/certificate',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = trainingIdParamSchema.safeParse(request.params);
      if (!parsed.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: 'Invalid training ID',
        });
      }

      const [tr] = await deps.db
        .select({
          createdBy: trainings.createdBy,
          status: trainings.status,
          isPublic: trainings.isPublic,
        })
        .from(trainings)
        .where(eq(trainings.id, parsed.data.trainingId))
        .limit(1);

      if (!tr) {
        return reply.code(404).send({ errorCode: 'TRAINING_NOT_FOUND', message: 'Training not found' });
      }
      const actor = request.currentUser!;
      const perm = await resolveEffectiveTrainingPermission(deps.db, parsed.data.trainingId, actor.id);
      if (!canViewTraining(actor.role, actor.id, tr, perm) || tr.status !== 'published') {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }

      const result = await issueCertificateIfEligible(
        deps.db,
        actor.id,
        parsed.data.trainingId,
      );

      if (!result.ok) {
        const status = result.reason === 'TRAINING_NOT_FOUND' ? 404 : 400;
        return reply.code(status).send({
          errorCode: result.reason,
          message: result.reason,
        });
      }

      return reply.code(result.created ? 201 : 200).send({
        certificate: result.certificate,
      });
    },
  );

  /** Public verification endpoint (no authentication required). */
  app.get(
    '/api/v1/certificates/verify/:code',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = verifyCodeParamSchema.safeParse(request.params);
      if (!parsed.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: 'Invalid certificate code',
        });
      }

      const normalizedCode = parsed.data.code.toUpperCase();
      const [cert] = await deps.db
        .select()
        .from(certificates)
        .where(eq(certificates.code, normalizedCode))
        .limit(1);

      if (!cert) {
        return reply.code(404).send({
          valid: false,
          errorCode: 'CERTIFICATE_NOT_FOUND',
          message: 'Certificate not found',
        });
      }

      const [settings] = await deps.db
        .select({
          logoUrl: instanceSettings.logoUrl,
          certificateFooterText: instanceSettings.certificateFooterText,
        })
        .from(instanceSettings)
        .where(eq(instanceSettings.id, 1))
        .limit(1);

      return reply.code(200).send({
        valid: true,
        certificate: {
          code: cert.code,
          holderName: cert.holderName,
          trainingTitle: cert.trainingTitle,
          issuerName: cert.issuerName,
          issuerLogoUrl: settings?.logoUrl ?? null,
          signerName: cert.signerName,
          signerRole: cert.signerRole,
          footerText: settings?.certificateFooterText ?? null,
          scorePercentage: cert.scorePercentage,
          estimatedMinutes: cert.estimatedMinutes ?? null,
          templateSnapshot: cert.templateSnapshot ?? null,
          issuedAt: cert.issuedAt,
          expiresAt: cert.expiresAt,
        },
      });
    },
  );
}
