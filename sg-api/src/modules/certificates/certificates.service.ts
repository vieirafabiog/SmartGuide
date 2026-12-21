import { randomBytes } from 'node:crypto';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { Database } from '../../db/index.js';
import {
  certificates,
  certificateTemplates,
  instanceSettings,
  quizAttempts,
  quizzes,
  trainingAcknowledgements,
  trainingProgress,
  trainings,
  trainingSteps,
  user,
} from '../../db/schema/index.js';
import { createNotifications } from '../notifications/notifications.service.js';
import { dispatchWebhookEvent } from '../webhooks/webhooks.service.js';

export type CertificateEligibilityError =
  | 'TRAINING_NOT_FOUND'
  | 'TRAINING_NOT_PUBLISHED'
  | 'CERTIFICATE_DISABLED'
  | 'STEPS_INCOMPLETE'
  | 'QUIZ_NOT_PASSED'
  | 'ACKNOWLEDGEMENT_REQUIRED';

export interface CertificateRecord {
  id: string;
  code: string;
  userId: string;
  trainingId: string;
  quizAttemptId: string | null;
  templateId: string | null;
  templateSnapshot: Record<string, unknown> | null;
  estimatedMinutes: number | null;
  holderName: string;
  trainingTitle: string;
  issuerName: string;
  signerName: string | null;
  signerRole: string | null;
  scorePercentage: number | null;
  issuedAt: Date;
  expiresAt: Date | null;
}

export type IssueCertificateResult =
  | { ok: true; certificate: CertificateRecord; created: boolean }
  | { ok: false; reason: CertificateEligibilityError };

function generateCertificateCode(): string {
  const raw = randomBytes(6).toString('hex').toUpperCase();
  return `SG-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

/**
 * Idempotently issues a verifiable certificate if the user has completed all steps
 * and passed any required quiz for a certificate-enabled training.
 */
export async function issueCertificateIfEligible(
  db: Database,
  userId: string,
  trainingId: string,
): Promise<IssueCertificateResult> {
  const existing = await db
    .select()
    .from(certificates)
    .where(and(eq(certificates.userId, userId), eq(certificates.trainingId, trainingId)))
    .limit(1);

  if (existing[0]) {
    return {
      ok: true,
      certificate: existing[0] as unknown as CertificateRecord,
      created: false,
    };
  }

  const [training] = await db
    .select({
      id: trainings.id,
      title: trainings.title,
      status: trainings.status,
      version: trainings.version,
      certificateEnabled: trainings.certificateEnabled,
      certificateTemplateId: trainings.certificateTemplateId,
      estimatedMinutes: trainings.estimatedMinutes,
      validityDays: trainings.validityDays,
      requireAcknowledgement: trainings.requireAcknowledgement,
    })
    .from(trainings)
    .where(eq(trainings.id, trainingId))
    .limit(1);

  if (!training) {
    return { ok: false, reason: 'TRAINING_NOT_FOUND' };
  }
  if (training.status !== 'published') {
    return { ok: false, reason: 'TRAINING_NOT_PUBLISHED' };
  }
  if (!training.certificateEnabled) {
    return { ok: false, reason: 'CERTIFICATE_DISABLED' };
  }

  const steps = await db
    .select({ id: trainingSteps.id })
    .from(trainingSteps)
    .where(eq(trainingSteps.trainingId, trainingId));

  if (steps.length > 0) {
    const completedRows = await db
      .select({ stepId: trainingProgress.stepId })
      .from(trainingProgress)
      .where(
        and(
          eq(trainingProgress.userId, userId),
          eq(trainingProgress.trainingId, trainingId),
          eq(trainingProgress.completed, true),
        ),
      );
    const completedSet = new Set(completedRows.map((r) => r.stepId));
    const allCompleted = steps.every((s) => completedSet.has(s.id));
    if (!allCompleted) {
      return { ok: false, reason: 'STEPS_INCOMPLETE' };
    }
  }

  const trainingQuizzes = await db
    .select({
      id: quizzes.id,
      isRequired: quizzes.isRequired,
    })
    .from(quizzes)
    .where(eq(quizzes.trainingId, trainingId))
    .orderBy(asc(quizzes.quizOrder), asc(quizzes.createdAt));

  let passingAttempt: { id: string; percentage: number } | null = null;
  if (trainingQuizzes.length > 0) {
    const quizIds = trainingQuizzes.map((q) => q.id);
    const allAttempts = await db
      .select({
        id: quizAttempts.id,
        quizId: quizAttempts.quizId,
        percentage: quizAttempts.percentage,
        passed: quizAttempts.passed,
      })
      .from(quizAttempts)
      .where(and(inArray(quizAttempts.quizId, quizIds), eq(quizAttempts.userId, userId)))
      .orderBy(desc(quizAttempts.percentage), desc(quizAttempts.submittedAt));

    const bestPassedByQuiz = new Map<string, { id: string; percentage: number }>();
    for (const attempt of allAttempts) {
      if (attempt.passed && !bestPassedByQuiz.has(attempt.quizId)) {
        bestPassedByQuiz.set(attempt.quizId, { id: attempt.id, percentage: attempt.percentage });
      }
    }

    for (const q of trainingQuizzes) {
      if (q.isRequired && !bestPassedByQuiz.has(q.id)) {
        return { ok: false, reason: 'QUIZ_NOT_PASSED' };
      }
    }

    const passedEntries = Array.from(bestPassedByQuiz.values());
    if (passedEntries.length > 0) {
      const avgPct = Math.round(
        passedEntries.reduce((acc, item) => acc + item.percentage, 0) / passedEntries.length,
      );
      const topEntry = passedEntries.reduce((best, cur) =>
        cur.percentage > best.percentage ? cur : best,
      );
      passingAttempt = { id: topEntry.id, percentage: avgPct };
    }
  } else if (steps.length === 0) {
    return { ok: false, reason: 'STEPS_INCOMPLETE' };
  }

  if (training.requireAcknowledgement) {
    const [ack] = await db
      .select({ id: trainingAcknowledgements.id })
      .from(trainingAcknowledgements)
      .where(
        and(
          eq(trainingAcknowledgements.trainingId, trainingId),
          eq(trainingAcknowledgements.userId, userId),
          eq(trainingAcknowledgements.versionNumber, training.version),
        ),
      )
      .limit(1);
    if (!ack) {
      return { ok: false, reason: 'ACKNOWLEDGEMENT_REQUIRED' };
    }
  }

  const [holder] = await db
    .select({ name: user.name })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);

  const [settings] = await db
    .select({
      siteName: instanceSettings.siteName,
      certificateSignerName: instanceSettings.certificateSignerName,
      certificateSignerRole: instanceSettings.certificateSignerRole,
    })
    .from(instanceSettings)
    .where(eq(instanceSettings.id, 1))
    .limit(1);

  // Resolve linked certificate template or default template
  let templateRow: typeof certificateTemplates.$inferSelect | undefined;
  if (training.certificateTemplateId) {
    const [found] = await db
      .select()
      .from(certificateTemplates)
      .where(eq(certificateTemplates.id, training.certificateTemplateId))
      .limit(1);
    templateRow = found;
  }
  if (!templateRow) {
    const [defaultTpl] = await db
      .select()
      .from(certificateTemplates)
      .where(eq(certificateTemplates.isDefault, true))
      .limit(1);
    templateRow = defaultTpl;
  }

  const templateSnapshot = templateRow
    ? {
        id: templateRow.id,
        name: templateRow.name,
        layout: templateRow.layout,
        primaryColor: templateRow.primaryColor,
        secondaryColor: templateRow.secondaryColor,
        accentColor: templateRow.accentColor,
        backgroundColor: templateRow.backgroundColor,
        textColor: templateRow.textColor,
        borderStyle: templateRow.borderStyle,
        titleText: templateRow.titleText,
        subtitleText: templateRow.subtitleText,
        bodyTemplate: templateRow.bodyTemplate,
        footerText: templateRow.footerText,
        signerName: templateRow.signerName ?? settings?.certificateSignerName ?? null,
        signerRole: templateRow.signerRole ?? settings?.certificateSignerRole ?? null,
        secondarySignerName: templateRow.secondarySignerName ?? null,
        secondarySignerRole: templateRow.secondarySignerRole ?? null,
        logoUrl: templateRow.logoUrl ?? null,
        backgroundImageUrl: templateRow.backgroundImageUrl ?? null,
        showQrCode: templateRow.showQrCode,
        showScore: templateRow.showScore,
        showDuration: templateRow.showDuration,
      }
    : null;

  const expiresAt =
    training.validityDays && training.validityDays > 0
      ? new Date(Date.now() + training.validityDays * 86_400_000)
      : null;

  const [inserted] = await db
    .insert(certificates)
    .values({
      code: generateCertificateCode(),
      userId,
      trainingId,
      quizAttemptId: passingAttempt?.id ?? null,
      templateId: templateRow?.id ?? null,
      templateSnapshot,
      estimatedMinutes: training.estimatedMinutes ?? null,
      holderName: holder?.name ?? 'Colaborador',
      trainingTitle: training.title,
      issuerName: settings?.siteName ?? 'Smart Guide',
      signerName: templateRow?.signerName ?? settings?.certificateSignerName ?? null,
      signerRole: templateRow?.signerRole ?? settings?.certificateSignerRole ?? null,
      scorePercentage: passingAttempt?.percentage ?? null,
      expiresAt,
    })
    .onConflictDoNothing({ target: [certificates.userId, certificates.trainingId] })
    .returning();

  if (inserted) {
    await createNotifications(db, [
      {
        userId,
        type: 'certificate',
        title: 'Certificado emitido',
        message: `Seu certificado de "${training.title}" está disponível (${inserted.code}).`,
        linkPath: `/verify/${inserted.code}`,
      },
    ]);
    void dispatchWebhookEvent(db, 'certificate.issued', {
      certificateId: inserted.id,
      code: inserted.code,
      userId,
      trainingId,
      trainingTitle: training.title,
    });
    return {
      ok: true,
      certificate: inserted as unknown as CertificateRecord,
      created: true,
    };
  }

  const [fallback] = await db
    .select()
    .from(certificates)
    .where(and(eq(certificates.userId, userId), eq(certificates.trainingId, trainingId)))
    .limit(1);

  if (!fallback) {
    return { ok: false, reason: 'TRAINING_NOT_FOUND' };
  }
  return {
    ok: true,
    certificate: fallback as unknown as CertificateRecord,
    created: false,
  };
}
