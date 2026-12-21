import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import type { Readable } from 'node:stream';
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { z } from 'zod';
import type { AuthInstance } from '../../auth/auth.js';
import { createAuthGuards } from '../../auth/guards.js';
import { canEditTraining, canManageTrainingOwnership, canViewTraining } from '../../auth/permissions.js';
import { getManageableTrainingIds, resolveEffectiveTrainingPermission } from '../../auth/training-access.js';
import { isPgForeignKeyViolation } from '../../db/pg-error.js';
import { MediaValidationError, validateMediaBuffer } from '../../security/file-validator.js';
import { sanitizeRichTextHtml } from '../../security/html-sanitizer.js';
import type { Database } from '../../db/index.js';
import {
  ATTACHMENT_TYPES,
  groups,
  PERMISSION_LEVELS,
  QUIZ_QUESTION_TYPES,
  quizOptions,
  quizQuestions,
  quizzes,
  stepAttachments,
  stepComments,
  TRAINING_LEVELS,
  trainingAcknowledgements,
  trainingGroupPermissions,
  trainingPermissions,
  trainingProgress,
  trainings,
  trainingSteps,
  trainingVersions,
  user,
  userGroups,
} from '../../db/schema/index.js';
import type { StorageConnector } from '../../storage/index.js';
import { issueCertificateIfEligible } from '../certificates/certificates.service.js';
import { extractTrainingCoverStorageKey } from '../trainings/trainings.service.js';

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function slugifyFilename(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'treinamento'
  );
}

const trainingIdParamSchema = z.object({ id: z.string().uuid() });
const versionParamSchema = z.object({ id: z.string().uuid(), versionId: z.string().uuid() });
const groupPermParamSchema = z.object({ id: z.string().uuid(), groupId: z.string().uuid() });

const sgQuizSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().optional().default(''),
  passingScore: z.number().int().min(1).max(100).default(70),
  maxAttempts: z.number().int().min(1).max(50).nullable().optional(),
  randomizeQuestions: z.boolean().optional().default(false),
  isRequired: z.boolean().optional().default(true),
  afterStepIndex: z.number().int().min(0).nullable().optional(),
  quizOrder: z.number().int().min(0).optional(),
  questions: z.array(
    z.object({
      questionType: z.enum(QUIZ_QUESTION_TYPES),
      prompt: z.string().trim().min(1).max(1000),
      points: z.number().int().min(1).max(100).default(1),
      options: z
        .array(z.object({ label: z.string().trim().min(1), isCorrect: z.boolean().default(false) }))
        .optional()
        .default([]),
    }),
  ),
});

const sgAttachmentSchema = z.object({
  originalId: z.string().optional(),
  fileName: z.string().trim().min(1).max(260),
  fileType: z.enum(ATTACHMENT_TYPES),
  mimeType: z.string().trim().min(1).max(160).default('application/octet-stream'),
  fileSize: z.number().int().min(0).default(0),
  attOrder: z.number().int().min(0).default(0),
  archivePath: z.string().trim().min(1).optional(),
});

const importSgPackageSchema = z.object({
  format: z.literal('smart-guide-package'),
  version: z.number().int().min(1).max(10),
  training: z.object({
    title: z.string().trim().min(1).max(200),
    description: z.string().optional().default(''),
    level: z.enum(TRAINING_LEVELS).optional().default('beginner'),
    estimatedMinutes: z.number().int().min(1).max(10000).nullable().optional(),
    certificateEnabled: z.boolean().optional().default(true),
    validityDays: z.number().int().min(1).max(3650).nullable().optional(),
    requireAcknowledgement: z.boolean().optional().default(false),
    tags: z.array(z.string().trim().max(50)).optional().default([]),
    coverArchivePath: z.string().nullable().optional(),
    coverMimeType: z.string().nullable().optional(),
  }),
  steps: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        content: z.string().optional().default(''),
        stepOrder: z.number().int().min(0).optional(),
        attachments: z.array(sgAttachmentSchema).optional().default([]),
      }),
    )
    .optional()
    .default([]),
  quiz: sgQuizSchema.nullable().optional(),
  quizzes: z.array(sgQuizSchema).optional(),
});

const batchSyncProgressSchema = z.object({
  items: z
    .array(
      z.object({
        trainingId: z.string().uuid(),
        stepId: z.string().uuid(),
        completed: z.boolean(),
        completedAt: z.string().datetime().optional(),
      }),
    )
    .min(1)
    .max(200),
});

interface VersionSnapshotPayload {
  title: string;
  description: string;
  level?: 'beginner' | 'intermediate' | 'advanced';
  estimatedMinutes?: number | null;
  certificateEnabled?: boolean;
  validityDays?: number | null;
  requireAcknowledgement?: boolean;
  allowComments?: boolean;
  tags?: string[];
  steps: Array<{
    title: string;
    content: string;
    stepOrder: number;
  }>;
  quizzes?: Array<{
    title: string;
    description: string;
    passingScore: number;
    maxAttempts: number | null;
    randomizeQuestions: boolean;
    isRequired: boolean;
    quizOrder: number;
    afterStepOrder?: number | null;
    questions: Array<{
      questionType: 'multiple_choice' | 'true_false' | 'open_ended';
      prompt: string;
      points: number;
      options: Array<{ label: string; isCorrect: boolean }>;
    }>;
  }>;
}

export function registerPackageAndComplianceRoutes(
  app: FastifyInstance,
  deps: { db: Database; auth: AuthInstance; storage?: StorageConnector },
): void {
  const guards = createAuthGuards(deps.auth);

  async function canEdit(trainingId: string, userId: string, role: string) {
    const [tr] = await deps.db
      .select({ createdBy: trainings.createdBy })
      .from(trainings)
      .where(eq(trainings.id, trainingId))
      .limit(1);
    if (!tr) return false;
    const [perm] = await deps.db
      .select({ permission: trainingPermissions.permission })
      .from(trainingPermissions)
      .where(and(eq(trainingPermissions.trainingId, trainingId), eq(trainingPermissions.userId, userId)))
      .limit(1);

    let effective = perm?.permission ?? null;
    if (!effective || effective === 'viewer') {
      const groupRows = await deps.db
        .select({ permission: trainingGroupPermissions.permission })
        .from(trainingGroupPermissions)
        .innerJoin(userGroups, eq(trainingGroupPermissions.groupId, userGroups.groupId))
        .where(and(eq(trainingGroupPermissions.trainingId, trainingId), eq(userGroups.userId, userId)));
      for (const row of groupRows) {
        if (row.permission === 'owner' || row.permission === 'editor') {
          effective = row.permission;
          break;
        }
      }
    }

    return canEditTraining(
      role as 'admin' | 'manager' | 'creator' | 'user',
      userId,
      tr,
      effective,
    );
  }

  async function serializeTrainingQuizzes(
    trainingId: string,
    steps: Array<{ id: string; stepOrder: number }>,
  ) {
    const trainingQuizzes = await deps.db
      .select()
      .from(quizzes)
      .where(eq(quizzes.trainingId, trainingId))
      .orderBy(asc(quizzes.quizOrder), asc(quizzes.createdAt));

    if (trainingQuizzes.length === 0) return [];

    const quizIds = trainingQuizzes.map((q) => q.id);
    const qs = await deps.db
      .select()
      .from(quizQuestions)
      .where(inArray(quizQuestions.quizId, quizIds))
      .orderBy(asc(quizQuestions.questionOrder));
    const qIds = qs.map((q) => q.id);
    const opts =
      qIds.length > 0
        ? await deps.db
            .select()
            .from(quizOptions)
            .where(inArray(quizOptions.questionId, qIds))
            .orderBy(asc(quizOptions.optionOrder))
        : [];

    const optMap = new Map<string, typeof opts>();
    for (const o of opts) {
      const l = optMap.get(o.questionId) ?? [];
      l.push(o);
      optMap.set(o.questionId, l);
    }

    const qMap = new Map<string, typeof qs>();
    for (const q of qs) {
      const l = qMap.get(q.quizId) ?? [];
      l.push(q);
      qMap.set(q.quizId, l);
    }

    const stepIndexById = new Map(steps.map((s, idx) => [s.id, idx]));

    return trainingQuizzes.map((quiz) => ({
      title: quiz.title,
      description: quiz.description,
      passingScore: quiz.passingScore,
      maxAttempts: quiz.maxAttempts,
      randomizeQuestions: quiz.randomizeQuestions,
      isRequired: quiz.isRequired,
      quizOrder: quiz.quizOrder,
      afterStepIndex: quiz.afterStepId ? (stepIndexById.get(quiz.afterStepId) ?? null) : null,
      questions: (qMap.get(quiz.id) ?? []).map((q) => ({
        questionType: q.questionType,
        prompt: q.prompt,
        points: q.points,
        options: (optMap.get(q.id) ?? []).map((o) => ({
          label: o.label,
          isCorrect: o.isCorrect,
        })),
      })),
    }));
  }

  /** Export a portable binary `.sg` archive (manifest.json + cover + ALL step media/document files). */
  app.get(
    '/api/v1/trainings/:id/export-sg',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = trainingIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid ID' });
      }
      const actor = request.currentUser!;
      if (!(await canEdit(params.data.id, actor.id, actor.role))) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Insufficient permissions' });
      }

      const [tr] = await deps.db
        .select()
        .from(trainings)
        .where(eq(trainings.id, params.data.id))
        .limit(1);
      if (!tr) {
        return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Training not found' });
      }

      const steps = await deps.db
        .select()
        .from(trainingSteps)
        .where(eq(trainingSteps.trainingId, tr.id))
        .orderBy(asc(trainingSteps.stepOrder));

      const stepIds = steps.map((s) => s.id);
      const attachments =
        stepIds.length > 0
          ? await deps.db
              .select()
              .from(stepAttachments)
              .where(inArray(stepAttachments.stepId, stepIds))
              .orderBy(asc(stepAttachments.attOrder))
          : [];

      const attsByStep = new Map<string, typeof attachments>();
      for (const a of attachments) {
        const list = attsByStep.get(a.stepId) ?? [];
        list.push(a);
        attsByStep.set(a.stepId, list);
      }

      const archiveFiles: Record<string, Uint8Array> = {};
      let coverArchivePath: string | null = null;
      let coverMimeType: string | null = null;

      if (deps.storage && tr.coverUrl) {
        const coverKey = extractTrainingCoverStorageKey(tr.coverUrl);
        if (coverKey) {
          try {
            const obj = await deps.storage.getObjectStream('training-covers', coverKey);
            if (obj) {
              const buf = await streamToBuffer(obj.stream);
              const ext = extname(coverKey) || '.bin';
              coverArchivePath = `media/cover${ext}`;
              coverMimeType = obj.contentType || 'image/jpeg';
              archiveFiles[coverArchivePath] = new Uint8Array(buf);
            }
          } catch {
            // Skip unreachable cover without breaking export
          }
        }
      }

      const exportedSteps = [];
      for (const s of steps) {
        const sAtts = attsByStep.get(s.id) ?? [];
        const exportedAtts = [];
        for (const a of sAtts) {
          let archivePath: string | undefined;
          if (deps.storage && a.storageKey) {
            try {
              const obj = await deps.storage.getObjectStream('step-attachments', a.storageKey);
              if (obj) {
                const buf = await streamToBuffer(obj.stream);
                const safeName = a.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
                archivePath = `media/${a.id}_${safeName}`;
                archiveFiles[archivePath] = new Uint8Array(buf);
              }
            } catch {
              // Non-fatal missing media file
            }
          }
          exportedAtts.push({
            originalId: a.id,
            fileName: a.fileName,
            fileType: a.fileType,
            mimeType: a.mimeType,
            fileSize: a.fileSize,
            attOrder: a.attOrder,
            ...(archivePath ? { archivePath } : {}),
          });
        }
        exportedSteps.push({
          title: s.title,
          content: s.content,
          stepOrder: s.stepOrder,
          attachments: exportedAtts,
        });
      }

      const exportedQuizzes = await serializeTrainingQuizzes(tr.id, steps);

      const manifest = {
        format: 'smart-guide-package',
        version: 3,
        exportedAt: new Date().toISOString(),
        training: {
          title: tr.title,
          description: tr.description,
          level: tr.level,
          estimatedMinutes: tr.estimatedMinutes,
          certificateEnabled: tr.certificateEnabled,
          validityDays: tr.validityDays,
          requireAcknowledgement: tr.requireAcknowledgement,
          tags: tr.tags,
          coverArchivePath,
          coverMimeType,
        },
        steps: exportedSteps,
        quiz: exportedQuizzes[0] ?? null,
        quizzes: exportedQuizzes,
      };

      archiveFiles['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));
      const zipBytes = zipSync(archiveFiles, { level: 6 });
      const filename = `${slugifyFilename(tr.title)}.sg`;

      return reply
        .code(200)
        .header('Content-Type', 'application/octet-stream')
        .header('Content-Disposition', `attachment; filename="${filename}"`)
        .send(Buffer.from(zipBytes));
    },
  );

  /** Import a `.sg` archive (multipart file upload with embedded media, or legacy JSON body). */
  app.post(
    '/api/v1/trainings/import-sg',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'creator'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      let rawPayload: unknown = null;
      let extractedFiles: Record<string, Uint8Array> = {};

      if (request.isMultipart()) {
        const file = await request.file();
        if (!file) {
          return reply.code(400).send({
            errorCode: 'INVALID_SG_PACKAGE',
            message: 'Arquivo .sg não enviado.',
          });
        }
        const buf = await file.toBuffer();
        // Check if ZIP magic bytes (PK..) or raw JSON
        if (buf.length >= 2 && buf[0] === 0x50 && buf[1] === 0x4b) {
          try {
            let entryCount = 0;
            let totalUncompressed = 0;
            const MAX_ENTRIES = 200;
            const MAX_UNCOMPRESSED_BYTES = 250 * 1024 * 1024;
            let unsafeArchive = false;

            extractedFiles = unzipSync(new Uint8Array(buf), {
              filter(entry) {
                entryCount += 1;
                totalUncompressed += entry.originalSize || 0;
                if (
                  entryCount > MAX_ENTRIES ||
                  totalUncompressed > MAX_UNCOMPRESSED_BYTES ||
                  entry.name.includes('..') ||
                  entry.name.startsWith('/') ||
                  entry.name.includes('\\')
                ) {
                  unsafeArchive = true;
                  return false;
                }
                return true;
              },
            });
            if (unsafeArchive) {
              return reply.code(400).send({
                errorCode: 'INVALID_SG_PACKAGE',
                message: 'Pacote .sg rejeitado por exceder os limites de segurança.',
              });
            }
            const manifestBytes = extractedFiles['manifest.json'];
            if (!manifestBytes) {
              return reply.code(400).send({
                errorCode: 'INVALID_SG_PACKAGE',
                message: 'Pacote .sg inválido: manifest.json ausente.',
              });
            }
            rawPayload = JSON.parse(strFromU8(manifestBytes));
          } catch {
            return reply.code(400).send({
              errorCode: 'INVALID_SG_PACKAGE',
              message: 'Não foi possível ler o arquivo .sg.',
            });
          }
        } else {
          try {
            rawPayload = JSON.parse(buf.toString('utf8'));
          } catch {
            return reply.code(400).send({
              errorCode: 'INVALID_SG_PACKAGE',
              message: 'Formato de arquivo .sg inválido.',
            });
          }
        }
      } else {
        rawPayload = request.body;
      }

      const parsed = importSgPackageSchema.safeParse(rawPayload);
      if (!parsed.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_SG_PACKAGE',
          message: parsed.error.issues.map((i) => i.message).join('; '),
        });
      }

      const data = parsed.data;
      const actor = request.currentUser!;
      const uploadedObjects: Array<{ bucket: 'training-covers' | 'step-attachments'; key: string }> = [];
      const mediaLimits = {
        maxImageBytes: 15 * 1024 * 1024,
        maxVideoBytes: 150 * 1024 * 1024,
        maxDocumentBytes: 30 * 1024 * 1024,
      };

      // Validate & upload embedded cover if present
      let uploadedCoverUrl: string | null = null;
      if (deps.storage && data.training.coverArchivePath) {
        const coverBytes = extractedFiles[data.training.coverArchivePath];
        if (coverBytes && coverBytes.byteLength > 0) {
          try {
            const validatedCover = await validateMediaBuffer(
              Buffer.from(coverBytes),
              data.training.coverArchivePath,
              mediaLimits,
              { allowDocuments: false, allowVideos: false },
            );
            const ext = extname(validatedCover.sanitizedFileName) || '.jpg';
            const key = `sg-import-${randomUUID()}${ext}`;
            await deps.storage.putObject({
              bucket: 'training-covers',
              key,
              body: Buffer.from(coverBytes),
              contentType: validatedCover.mimeType,
              contentLength: coverBytes.byteLength,
            });
            uploadedObjects.push({ bucket: 'training-covers', key });
            uploadedCoverUrl = `/api/v1/media/training-covers/${key}`;
          } catch (err) {
            const msg = err instanceof MediaValidationError ? err.message : 'Capa inválida no pacote .sg.';
            return reply.code(400).send({ errorCode: 'INVALID_SG_MEDIA', message: msg });
          }
        }
      }

      const quizzesToCreate =
        data.quizzes && data.quizzes.length > 0
          ? data.quizzes
          : data.quiz
            ? [data.quiz]
            : [];

      let created: typeof trainings.$inferSelect;
      try {
        created = await deps.db.transaction(async (tx) => {
          const [tr] = await tx
            .insert(trainings)
            .values({
              title: data.training.title,
              description: sanitizeRichTextHtml(data.training.description),
              coverUrl: uploadedCoverUrl,
              level: data.training.level,
              estimatedMinutes: data.training.estimatedMinutes ?? null,
              certificateEnabled: data.training.certificateEnabled,
              validityDays: data.training.validityDays ?? null,
              requireAcknowledgement: data.training.requireAcknowledgement,
              tags: data.training.tags,
              status: 'draft',
              isPublic: false,
              createdBy: actor.id,
            })
            .returning();

          const insertedSteps: Array<typeof trainingSteps.$inferSelect> = [];
          for (let idx = 0; idx < data.steps.length; idx += 1) {
            const s = data.steps[idx]!;
            const [insertedStep] = await tx
              .insert(trainingSteps)
              .values({
                trainingId: tr!.id,
                title: s.title,
                content: sanitizeRichTextHtml(s.content),
                stepOrder: s.stepOrder ?? idx,
              })
              .returning();
            insertedSteps.push(insertedStep!);

            // Validate & upload embedded step attachments
            if (deps.storage && s.attachments && s.attachments.length > 0) {
              for (let aIdx = 0; aIdx < s.attachments.length; aIdx += 1) {
                const att = s.attachments[aIdx]!;
                if (!att.archivePath) continue;
                const fileBytes = extractedFiles[att.archivePath];
                if (!fileBytes || fileBytes.byteLength === 0) continue;

                const validatedAtt = await validateMediaBuffer(
                  Buffer.from(fileBytes),
                  att.fileName,
                  mediaLimits,
                  { allowDocuments: true, allowVideos: true },
                );

                const ext = extname(validatedAtt.sanitizedFileName) || '.bin';
                const storageKey = `${tr!.id}/${insertedStep!.id}/${randomUUID()}${ext}`;
                await deps.storage.putObject({
                  bucket: 'step-attachments',
                  key: storageKey,
                  body: Buffer.from(fileBytes),
                  contentType: validatedAtt.mimeType,
                  contentLength: fileBytes.byteLength,
                });
                uploadedObjects.push({ bucket: 'step-attachments', key: storageKey });
                await tx.insert(stepAttachments).values({
                  stepId: insertedStep!.id,
                  fileName: validatedAtt.sanitizedFileName,
                  storageKey,
                  fileUrl: `/api/v1/media/step-attachments/${storageKey}`,
                  fileType: validatedAtt.fileType,
                  mimeType: validatedAtt.mimeType,
                  fileSize: fileBytes.byteLength,
                  attOrder: att.attOrder ?? aIdx,
                });
              }
            }
          }

          for (let qIdx = 0; qIdx < quizzesToCreate.length; qIdx += 1) {
            const quizDef = quizzesToCreate[qIdx]!;
            if (quizDef.questions.length === 0) continue;
            const afterStep =
              quizDef.afterStepIndex !== null && quizDef.afterStepIndex !== undefined
                ? insertedSteps[quizDef.afterStepIndex]
                : null;

            const [q] = await tx
              .insert(quizzes)
              .values({
                trainingId: tr!.id,
                afterStepId: afterStep?.id ?? null,
                quizOrder: quizDef.quizOrder ?? qIdx,
                title: quizDef.title,
                description: quizDef.description,
                passingScore: quizDef.passingScore,
                maxAttempts: quizDef.maxAttempts ?? null,
                randomizeQuestions: quizDef.randomizeQuestions,
                isRequired: quizDef.isRequired,
              })
              .returning();

            for (let i = 0; i < quizDef.questions.length; i += 1) {
              const qItem = quizDef.questions[i]!;
              const [insertedQ] = await tx
                .insert(quizQuestions)
                .values({
                  quizId: q!.id,
                  questionType: qItem.questionType,
                  prompt: qItem.prompt,
                  points: qItem.points,
                  questionOrder: i,
                })
                .returning();

              if (qItem.questionType !== 'open_ended' && qItem.options.length > 0) {
                await tx.insert(quizOptions).values(
                  qItem.options.map((o, oIdx) => ({
                    questionId: insertedQ!.id,
                    label: o.label,
                    isCorrect: o.isCorrect,
                    optionOrder: oIdx,
                  })),
                );
              }
            }
          }

          return tr!;
        });
      } catch (err) {
        if (deps.storage && uploadedObjects.length > 0) {
          for (const obj of uploadedObjects) {
            await deps.storage.deleteObject(obj.bucket, obj.key).catch(() => {});
          }
        }
        if (err instanceof MediaValidationError) {
          return reply.code(err.statusCode).send({ errorCode: err.errorCode, message: err.message });
        }
        throw err;
      }

      return reply.code(201).send({ training: created });
    },
  );

  /** Create a new DRAFT version snapshot (does NOT publish yet). */
  app.post(
    '/api/v1/trainings/:id/versions',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = trainingIdParamSchema.safeParse(request.params);
      const body = z.object({ changelog: z.string().trim().max(1000).optional().default('') }).safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid payload' });
      }
      const actor = request.currentUser!;
      if (!(await canEdit(params.data.id, actor.id, actor.role))) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }

      const [tr] = await deps.db.select().from(trainings).where(eq(trainings.id, params.data.id)).limit(1);
      if (!tr) return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Not found' });

      const steps = await deps.db
        .select()
        .from(trainingSteps)
        .where(eq(trainingSteps.trainingId, tr.id))
        .orderBy(asc(trainingSteps.stepOrder));

      const quizSnapshots = await serializeTrainingQuizzes(tr.id, steps);

      const maxRow = await deps.db
        .select({ maxVer: sql<number>`COALESCE(MAX(${trainingVersions.versionNumber}), 0)` })
        .from(trainingVersions)
        .where(eq(trainingVersions.trainingId, tr.id));
      const nextVer = Math.max(tr.version, Number(maxRow[0]?.maxVer ?? 0)) + 1;

      const snapshot: VersionSnapshotPayload = {
        title: tr.title,
        description: tr.description,
        level: tr.level,
        estimatedMinutes: tr.estimatedMinutes,
        certificateEnabled: tr.certificateEnabled,
        validityDays: tr.validityDays,
        requireAcknowledgement: tr.requireAcknowledgement,
        allowComments: tr.allowComments,
        tags: tr.tags,
        steps: steps.map((s) => ({
          title: s.title,
          content: s.content,
          stepOrder: s.stepOrder,
        })),
        quizzes: quizSnapshots.map((qz, idx) => ({
          title: qz.title,
          description: qz.description,
          passingScore: qz.passingScore,
          maxAttempts: qz.maxAttempts,
          randomizeQuestions: qz.randomizeQuestions,
          isRequired: qz.isRequired,
          quizOrder: qz.quizOrder ?? idx,
          afterStepOrder: qz.afterStepIndex,
          questions: qz.questions,
        })),
      };

      const [ver] = await deps.db
        .insert(trainingVersions)
        .values({
          trainingId: tr.id,
          versionNumber: nextVer,
          status: 'draft',
          changelog: body.data.changelog,
          snapshotJson: snapshot,
          publishedBy: null,
          publishedAt: null,
        })
        .returning();

      return reply.code(201).send({ version: ver });
    },
  );

  /** Publish a draft/archived version: archives previous published version and marks training live at this version. */
  app.post(
    '/api/v1/trainings/:id/versions/:versionId/publish',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = versionParamSchema.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid ID' });

      const actor = request.currentUser!;
      if (!(await canEdit(params.data.id, actor.id, actor.role))) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }

      const [target] = await deps.db
        .select()
        .from(trainingVersions)
        .where(
          and(
            eq(trainingVersions.id, params.data.versionId),
            eq(trainingVersions.trainingId, params.data.id),
          ),
        )
        .limit(1);

      if (!target) {
        return reply.code(404).send({ errorCode: 'VERSION_NOT_FOUND', message: 'Version not found' });
      }

      const publishedVersion = await deps.db.transaction(async (tx) => {
        await tx
          .update(trainingVersions)
          .set({ status: 'archived' })
          .where(
            and(
              eq(trainingVersions.trainingId, params.data.id),
              eq(trainingVersions.status, 'published'),
            ),
          );

        const [updatedVer] = await tx
          .update(trainingVersions)
          .set({
            status: 'published',
            publishedBy: actor.id,
            publishedAt: new Date(),
          })
          .where(eq(trainingVersions.id, target.id))
          .returning();

        await tx
          .update(trainings)
          .set({
            version: target.versionNumber,
            status: 'published',
            updatedAt: new Date(),
          })
          .where(eq(trainings.id, params.data.id));

        return updatedVer!;
      });

      return reply.code(200).send({ version: publishedVersion });
    },
  );

  /** Restore a saved version snapshot into the live editable draft training. */
  app.post(
    '/api/v1/trainings/:id/versions/:versionId/restore',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = versionParamSchema.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid ID' });

      const actor = request.currentUser!;
      if (!(await canEdit(params.data.id, actor.id, actor.role))) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }

      const [target] = await deps.db
        .select()
        .from(trainingVersions)
        .where(
          and(
            eq(trainingVersions.id, params.data.versionId),
            eq(trainingVersions.trainingId, params.data.id),
          ),
        )
        .limit(1);

      if (!target) {
        return reply.code(404).send({ errorCode: 'VERSION_NOT_FOUND', message: 'Version not found' });
      }

      const snap = target.snapshotJson as VersionSnapshotPayload;

      await deps.db.transaction(async (tx) => {
        await tx
          .update(trainings)
          .set({
            title: snap.title,
            description: sanitizeRichTextHtml(snap.description ?? ''),
            level: snap.level ?? 'beginner',
            estimatedMinutes: snap.estimatedMinutes ?? null,
            certificateEnabled: snap.certificateEnabled ?? true,
            validityDays: snap.validityDays ?? null,
            requireAcknowledgement: snap.requireAcknowledgement ?? false,
            allowComments: snap.allowComments ?? true,
            tags: snap.tags ?? [],
            status: 'draft',
            updatedAt: new Date(),
          })
          .where(eq(trainings.id, params.data.id));

        await tx.delete(trainingSteps).where(eq(trainingSteps.trainingId, params.data.id));
        const restoredStepsByOrder = new Map<number, string>();
        if (Array.isArray(snap.steps) && snap.steps.length > 0) {
          const inserted = await tx
            .insert(trainingSteps)
            .values(
              snap.steps.map((s, idx) => ({
                trainingId: params.data.id,
                title: s.title,
                content: sanitizeRichTextHtml(s.content ?? ''),
                stepOrder: s.stepOrder ?? idx,
              })),
            )
            .returning({ id: trainingSteps.id, stepOrder: trainingSteps.stepOrder });
          for (const st of inserted) {
            restoredStepsByOrder.set(st.stepOrder, st.id);
          }
        }

        if (Array.isArray(snap.quizzes) && snap.quizzes.length > 0) {
          await tx.delete(quizzes).where(eq(quizzes.trainingId, params.data.id));
          for (let qIdx = 0; qIdx < snap.quizzes.length; qIdx += 1) {
            const qz = snap.quizzes[qIdx]!;
            const afterStepId =
              qz.afterStepOrder !== null && qz.afterStepOrder !== undefined
                ? (restoredStepsByOrder.get(qz.afterStepOrder) ?? null)
                : null;
            const [insertedQuiz] = await tx
              .insert(quizzes)
              .values({
                trainingId: params.data.id,
                afterStepId,
                quizOrder: qz.quizOrder ?? qIdx,
                title: qz.title,
                description: qz.description ?? '',
                passingScore: qz.passingScore ?? 70,
                maxAttempts: qz.maxAttempts ?? null,
                randomizeQuestions: qz.randomizeQuestions ?? false,
                isRequired: qz.isRequired ?? true,
              })
              .returning();
            for (let i = 0; i < (qz.questions ?? []).length; i += 1) {
              const qq = qz.questions[i]!;
              const [insertedQ] = await tx
                .insert(quizQuestions)
                .values({
                  quizId: insertedQuiz!.id,
                  questionType: qq.questionType,
                  prompt: qq.prompt,
                  points: qq.points ?? 1,
                  questionOrder: i,
                })
                .returning();
              if (qq.questionType !== 'open_ended' && Array.isArray(qq.options) && qq.options.length > 0) {
                await tx.insert(quizOptions).values(
                  qq.options.map((o, oIdx) => ({
                    questionId: insertedQ!.id,
                    label: o.label,
                    isCorrect: o.isCorrect,
                    optionOrder: oIdx,
                  })),
                );
              }
            }
          }
        }
      });

      return reply.code(200).send({ restoredFromVersion: target.versionNumber });
    },
  );

  /** Delete a draft version snapshot. */
  app.delete(
    '/api/v1/trainings/:id/versions/:versionId',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = versionParamSchema.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid ID' });

      const actor = request.currentUser!;
      if (!(await canEdit(params.data.id, actor.id, actor.role))) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }

      const [target] = await deps.db
        .select({ id: trainingVersions.id, status: trainingVersions.status })
        .from(trainingVersions)
        .where(
          and(
            eq(trainingVersions.id, params.data.versionId),
            eq(trainingVersions.trainingId, params.data.id),
          ),
        )
        .limit(1);

      if (!target) {
        return reply.code(404).send({ errorCode: 'VERSION_NOT_FOUND', message: 'Version not found' });
      }
      if (target.status !== 'draft') {
        return reply.code(400).send({
          errorCode: 'CANNOT_DELETE_NON_DRAFT',
          message: 'Only draft versions can be deleted',
        });
      }

      await deps.db.delete(trainingVersions).where(eq(trainingVersions.id, target.id));
      return reply.code(204).send();
    },
  );

  app.get(
    '/api/v1/trainings/:id/versions',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = trainingIdParamSchema.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid ID' });
      const [tr] = await deps.db
        .select({ createdBy: trainings.createdBy, status: trainings.status, isPublic: trainings.isPublic })
        .from(trainings)
        .where(eq(trainings.id, params.data.id))
        .limit(1);
      if (!tr) return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Not found' });
      const actor = request.currentUser!;
      const perm = await resolveEffectiveTrainingPermission(deps.db, params.data.id, actor.id);
      const allowed =
        tr.status === 'published'
          ? canViewTraining(actor.role, actor.id, tr, perm)
          : canEditTraining(actor.role, actor.id, tr, perm);
      if (!allowed) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }
      const publisher = alias(user, 'publisher');
      const rows = await deps.db
        .select({
          id: trainingVersions.id,
          versionNumber: trainingVersions.versionNumber,
          status: trainingVersions.status,
          changelog: trainingVersions.changelog,
          publishedByName: publisher.name,
          publishedAt: trainingVersions.publishedAt,
          createdAt: trainingVersions.createdAt,
        })
        .from(trainingVersions)
        .leftJoin(publisher, eq(trainingVersions.publishedBy, publisher.id))
        .where(eq(trainingVersions.trainingId, params.data.id))
        .orderBy(desc(trainingVersions.versionNumber));
      return reply.code(200).send({ versions: rows });
    },
  );

  /** Query acknowledgement status for the current user and training version. */
  app.get(
    '/api/v1/trainings/:id/acknowledge',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = trainingIdParamSchema.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid ID' });
      const [tr] = await deps.db
        .select({
          id: trainings.id,
          createdBy: trainings.createdBy,
          status: trainings.status,
          isPublic: trainings.isPublic,
          version: trainings.version,
          requireAcknowledgement: trainings.requireAcknowledgement,
        })
        .from(trainings)
        .where(eq(trainings.id, params.data.id))
        .limit(1);
      if (!tr) return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Not found' });
      const actor = request.currentUser!;
      const perm = await resolveEffectiveTrainingPermission(deps.db, tr.id, actor.id);
      if (!canViewTraining(actor.role, actor.id, tr, perm)) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }

      const [ack] = await deps.db
        .select({ acknowledgedAt: trainingAcknowledgements.acknowledgedAt })
        .from(trainingAcknowledgements)
        .where(
          and(
            eq(trainingAcknowledgements.trainingId, tr.id),
            eq(trainingAcknowledgements.userId, request.currentUser!.id),
            eq(trainingAcknowledgements.versionNumber, tr.version),
          ),
        )
        .limit(1);

      return reply.code(200).send({
        requireAcknowledgement: tr.requireAcknowledgement,
        acknowledged: Boolean(ack),
        versionNumber: tr.version,
        acknowledgedAt: ack?.acknowledgedAt ?? null,
      });
    },
  );

  /** Termo de ciência / formal training acknowledgement. */
  app.post(
    '/api/v1/trainings/:id/acknowledge',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = trainingIdParamSchema.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid ID' });
      const [tr] = await deps.db
        .select({
          id: trainings.id,
          createdBy: trainings.createdBy,
          status: trainings.status,
          isPublic: trainings.isPublic,
          version: trainings.version,
        })
        .from(trainings)
        .where(eq(trainings.id, params.data.id))
        .limit(1);
      if (!tr) return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Not found' });
      const actor = request.currentUser!;
      const perm = await resolveEffectiveTrainingPermission(deps.db, tr.id, actor.id);
      if (!canViewTraining(actor.role, actor.id, tr, perm) || tr.status !== 'published') {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }

      await deps.db
        .insert(trainingAcknowledgements)
        .values({
          trainingId: tr.id,
          userId: request.currentUser!.id,
          versionNumber: tr.version,
          ipAddress: request.ip || null,
        })
        .onConflictDoNothing();

      let certificate = null;
      try {
        const certRes = await issueCertificateIfEligible(deps.db, request.currentUser!.id, tr.id);
        if (certRes.ok) certificate = certRes.certificate;
      } catch {
        // non-fatal
      }

      return reply.code(200).send({
        acknowledged: true,
        versionNumber: tr.version,
        acknowledgedAt: new Date(),
        certificate,
      });
    },
  );

  /** Group-based sharing permissions on a training. */
  app.get(
    '/api/v1/trainings/:id/group-permissions',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = trainingIdParamSchema.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid ID' });
      const [tr] = await deps.db
        .select({ createdBy: trainings.createdBy })
        .from(trainings)
        .where(eq(trainings.id, params.data.id))
        .limit(1);
      if (!tr) return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Not found' });
      const actor = request.currentUser!;
      const perm = await resolveEffectiveTrainingPermission(deps.db, params.data.id, actor.id);
      if (!canManageTrainingOwnership(actor.role, actor.id, tr, perm)) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }
      const rows = await deps.db
        .select({
          id: trainingGroupPermissions.id,
          groupId: trainingGroupPermissions.groupId,
          groupName: groups.name,
          permission: trainingGroupPermissions.permission,
          createdAt: trainingGroupPermissions.createdAt,
        })
        .from(trainingGroupPermissions)
        .innerJoin(groups, eq(trainingGroupPermissions.groupId, groups.id))
        .where(eq(trainingGroupPermissions.trainingId, params.data.id));
      return reply.code(200).send({ permissions: rows });
    },
  );

  app.post(
    '/api/v1/trainings/:id/group-permissions',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = trainingIdParamSchema.safeParse(request.params);
      const body = z
        .object({ groupId: z.string().uuid(), permission: z.enum(PERMISSION_LEVELS).default('viewer') })
        .safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid payload' });
      }
      const [tr] = await deps.db
        .select({ createdBy: trainings.createdBy })
        .from(trainings)
        .where(eq(trainings.id, params.data.id))
        .limit(1);
      if (!tr) return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Not found' });
      const actor = request.currentUser!;
      const perm = await resolveEffectiveTrainingPermission(deps.db, params.data.id, actor.id);
      if (!canManageTrainingOwnership(actor.role, actor.id, tr, perm)) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }
      try {
        await deps.db
          .insert(trainingGroupPermissions)
          .values({
            trainingId: params.data.id,
            groupId: body.data.groupId,
            permission: body.data.permission,
          })
          .onConflictDoUpdate({
            target: [trainingGroupPermissions.trainingId, trainingGroupPermissions.groupId],
            set: { permission: body.data.permission },
          });
      } catch (err) {
        if (isPgForeignKeyViolation(err)) {
          return reply.code(404).send({ errorCode: 'GROUP_NOT_FOUND', message: 'Group not found' });
        }
        throw err;
      }
      return reply.code(200).send({ ok: true });
    },
  );

  app.delete(
    '/api/v1/trainings/:id/group-permissions/:groupId',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = groupPermParamSchema.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid ID' });
      const [tr] = await deps.db
        .select({ createdBy: trainings.createdBy })
        .from(trainings)
        .where(eq(trainings.id, params.data.id))
        .limit(1);
      if (!tr) return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Not found' });
      const actor = request.currentUser!;
      const perm = await resolveEffectiveTrainingPermission(deps.db, params.data.id, actor.id);
      if (!canManageTrainingOwnership(actor.role, actor.id, tr, perm)) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }
      await deps.db
        .delete(trainingGroupPermissions)
        .where(
          and(
            eq(trainingGroupPermissions.trainingId, params.data.id),
            eq(trainingGroupPermissions.groupId, params.data.groupId),
          ),
        );
      return reply.code(204).send();
    },
  );

  /** Instructor Q&A Inbox: learner questions across trainings with replies and filters. */
  app.get(
    '/api/v1/comments/inbox',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'manager', 'creator'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const q = request.query as { status?: string; search?: string; trainingId?: string };
      const search = q.search?.trim();
      const conditions = [isNull(stepComments.parentId)];
      const actor = request.currentUser!;

      if (actor.role === 'creator') {
        const manageableIds = await getManageableTrainingIds(deps.db, actor.id);
        if (manageableIds.length === 0) {
          return reply.code(200).send({ items: [] });
        }
        conditions.push(inArray(stepComments.trainingId, manageableIds));
      }

      if (q.trainingId && z.string().uuid().safeParse(q.trainingId).success) {
        conditions.push(eq(stepComments.trainingId, q.trainingId));
      }
      if (search) {
        const pat = `%${search}%`;
        const searchCond = or(
          ilike(stepComments.content, pat),
          ilike(trainings.title, pat),
          ilike(trainingSteps.title, pat),
          ilike(user.name, pat),
        );
        if (searchCond) conditions.push(searchCond);
      }

      const rows = await deps.db
        .select({
          id: stepComments.id,
          trainingId: stepComments.trainingId,
          trainingTitle: trainings.title,
          stepId: stepComments.stepId,
          stepTitle: trainingSteps.title,
          authorName: user.name,
          authorEmail: user.email,
          content: stepComments.content,
          isPrivate: stepComments.isPrivate,
          createdAt: stepComments.createdAt,
        })
        .from(stepComments)
        .innerJoin(trainings, eq(stepComments.trainingId, trainings.id))
        .innerJoin(trainingSteps, eq(stepComments.stepId, trainingSteps.id))
        .innerJoin(user, eq(stepComments.userId, user.id))
        .where(and(...conditions))
        .orderBy(desc(stepComments.createdAt))
        .limit(100);

      const parentIds = rows.map((r) => r.id);
      const replyRows =
        parentIds.length > 0
          ? await deps.db
              .select({
                id: stepComments.id,
                parentId: stepComments.parentId,
                authorName: user.name,
                content: stepComments.content,
                createdAt: stepComments.createdAt,
              })
              .from(stepComments)
              .innerJoin(user, eq(stepComments.userId, user.id))
              .where(inArray(stepComments.parentId, parentIds))
              .orderBy(asc(stepComments.createdAt))
          : [];

      const repliesByParent = new Map<string, typeof replyRows>();
      for (const rep of replyRows) {
        if (!rep.parentId) continue;
        const list = repliesByParent.get(rep.parentId) ?? [];
        list.push(rep);
        repliesByParent.set(rep.parentId, list);
      }

      let enriched = rows.map((r) => {
        const replies = repliesByParent.get(r.id) ?? [];
        return {
          ...r,
          replies,
          replyCount: replies.length,
          isAnswered: replies.length > 0,
        };
      });

      if (q.status === 'unanswered') {
        enriched = enriched.filter((i) => !i.isAnswered);
      } else if (q.status === 'answered') {
        enriched = enriched.filter((i) => i.isAnswered);
      }

      return reply.code(200).send({ items: enriched });
    },
  );

  /** Batch offline progress sync queue. */
  app.post(
    '/api/v1/progress/sync',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = batchSyncProgressSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid sync payload' });
      }
      const actor = request.currentUser!;
      const userId = actor.id;
      const touchedTrainings = new Set<string>();
      const accessCache = new Map<string, boolean>();

      for (const item of parsed.data.items) {
        let canSync = accessCache.get(item.trainingId);
        if (canSync === undefined) {
          const [tr] = await deps.db
            .select({
              createdBy: trainings.createdBy,
              status: trainings.status,
              isPublic: trainings.isPublic,
            })
            .from(trainings)
            .where(eq(trainings.id, item.trainingId))
            .limit(1);
          if (!tr) {
            canSync = false;
          } else {
            const perm = await resolveEffectiveTrainingPermission(deps.db, item.trainingId, userId);
            canSync =
              canViewTraining(actor.role, userId, tr, perm) &&
              (tr.status === 'published' || canEditTraining(actor.role, userId, tr, perm));
          }
          accessCache.set(item.trainingId, canSync);
        }
        if (!canSync) {
          return reply.code(403).send({
            errorCode: 'FORBIDDEN',
            message: 'You do not have permission to sync progress for this training',
          });
        }

        const [stepMatch] = await deps.db
          .select({ id: trainingSteps.id })
          .from(trainingSteps)
          .where(
            and(
              eq(trainingSteps.id, item.stepId),
              eq(trainingSteps.trainingId, item.trainingId),
            ),
          )
          .limit(1);
        if (!stepMatch) {
          return reply.code(400).send({
            errorCode: 'INVALID_STEP',
            message: 'Step does not belong to the specified training',
          });
        }

        touchedTrainings.add(item.trainingId);
        await deps.db
          .insert(trainingProgress)
          .values({
            userId,
            trainingId: item.trainingId,
            stepId: item.stepId,
            completed: item.completed,
            completedAt: item.completed ? (item.completedAt ? new Date(item.completedAt) : new Date()) : null,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [trainingProgress.userId, trainingProgress.stepId],
            set: {
              completed: item.completed,
              completedAt: item.completed ? (item.completedAt ? new Date(item.completedAt) : new Date()) : null,
              updatedAt: new Date(),
            },
          });
      }

      for (const tid of touchedTrainings) {
        try {
          await issueCertificateIfEligible(deps.db, userId, tid);
        } catch {
          // ignore
        }
      }

      return reply.code(200).send({ synced: parsed.data.items.length });
    },
  );
}
