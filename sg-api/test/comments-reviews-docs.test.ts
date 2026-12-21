import { randomUUID } from 'node:crypto';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import type { AuthInstance } from '../src/auth/auth.js';
import type { Database } from '../src/db/index.js';
import type { PermissionLevel, TrainingStatus, UserRole } from '../src/db/schema/index.js';
import {
  registerCommentRoutes,
  type CommentsRepository,
  type StepCommentRecord,
} from '../src/modules/comments/comments.routes.js';
import {
  registerReviewRoutes,
  type ReviewsRepository,
  type TrainingReviewRecord,
} from '../src/modules/reviews/reviews.routes.js';
import { validateMediaBuffer } from '../src/security/file-validator.js';
import { sanitizeRichTextHtml } from '../src/security/html-sanitizer.js';

interface TestUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  isActive: boolean;
}

function createFakeAuth(usersByToken: Record<string, TestUser>): AuthInstance {
  return {
    api: {
      getSession: vi.fn(async ({ headers }: { headers: Headers }) => {
        const token = headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim();
        const found = token ? usersByToken[token] : undefined;
        if (!found) return null;
        return {
          user: { ...found, preferredLocale: 'pt-BR', image: null },
          session: {
            id: `sess-${found.id}`,
            token: token!,
            expiresAt: new Date(Date.now() + 60_000),
          },
        };
      }),
    },
  } as unknown as AuthInstance;
}

describe('Step Comments, Training Reviews, Extended Rich Text & Document Attachments', () => {
  it('validates safe document uploads (.pdf, .docx, .txt, .csv) and blocks XSS/bucket misuse', async () => {
    const limits = {
      maxImageBytes: 5 * 1024 * 1024,
      maxVideoBytes: 50 * 1024 * 1024,
      maxDocumentBytes: 10 * 1024 * 1024,
    };

    const pdfBytes = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n');
    const pdfRes = await validateMediaBuffer(pdfBytes, 'manual.pdf', limits);
    expect(pdfRes).toMatchObject({ fileType: 'document', mimeType: 'application/pdf' });

    const txtRes = await validateMediaBuffer(
      Buffer.from('Passo 1: verificar painel.\nPasso 2: concluir.'),
      'checklist.txt',
      limits,
    );
    expect(txtRes).toMatchObject({ fileType: 'document', mimeType: 'text/plain' });

    const csvRes = await validateMediaBuffer(
      Buffer.from('col1,col2\nval1,val2\n'),
      'dados.csv',
      limits,
    );
    expect(csvRes).toMatchObject({ fileType: 'document', mimeType: 'text/csv' });

    // Documents rejected when allowDocuments === false (e.g., training-covers bucket)
    await expect(
      validateMediaBuffer(pdfBytes, 'manual.pdf', limits, { allowDocuments: false }),
    ).rejects.toMatchObject({ errorCode: 'UNSUPPORTED_FILE_TYPE_FOR_BUCKET' });

    // HTML/XSS disguised as .txt or .csv must be rejected
    await expect(
      validateMediaBuffer(Buffer.from('<html><script>alert(1)</script></html>'), 'bad.txt', limits),
    ).rejects.toMatchObject({ errorCode: 'SVG_OR_HTML_FORBIDDEN' });

    await expect(
      validateMediaBuffer(Buffer.from('name,notes\n"a","<script>alert(1)</script>"'), 'evil.csv', limits),
    ).rejects.toMatchObject({ errorCode: 'INVALID_TEXT_DOCUMENT' });
  });

  it('sanitizes extended GLPI rich text (colors, tables, quotes, step links) while stripping XSS', () => {
    const dirty =
      '<p style="text-align:center;color:#EA580C;background-image:url(javascript:alert(1))">Texto</p>' +
      '<mark style="background-color:#FEF08A">Destaque</mark>' +
      '<a href="#step-1234" data-step-id="1234">Ir etapa</a>' +
      '<a href="https://example.com/docs" onclick="evil()">Doc</a>' +
      '<a href="javascript:alert(1)">Unsafe</a>' +
      '<table><thead><tr><th>Col</th></tr></thead><tbody><tr><td>Val</td></tr></tbody></table>';

    const clean = sanitizeRichTextHtml(dirty);
    expect(clean).toContain('text-align:center');
    expect(clean).toContain('color:#EA580C');
    expect(clean).not.toContain('background-image');
    expect(clean).toContain('<mark style="background-color:#FEF08A">Destaque</mark>');
    expect(clean).toContain('href="#step-1234"');
    expect(clean).toContain('data-step-id="1234"');
    expect(clean).toContain('href="https://example.com/docs"');
    expect(clean).toContain('rel="noopener noreferrer"');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('javascript:');
    expect(clean).toContain('Unsafe');
    expect(clean).toContain('<table>');
  });

  it('enforces step comment public/owner-only visibility, reply isolation, and allowComments toggle', async () => {
    const ownerUser: TestUser = { id: 'owner-1', email: 'o@ex.com', name: 'Owner', role: 'creator', isActive: true };
    const learnerA: TestUser = { id: 'user-a', email: 'a@ex.com', name: 'Alice', role: 'user', isActive: true };
    const learnerB: TestUser = { id: 'user-b', email: 'b@ex.com', name: 'Bob', role: 'user', isActive: true };
    const users = new Map([ownerUser, learnerA, learnerB].map((u) => [u.id, u]));

    const trainingId = randomUUID();
    const stepId = randomUUID();
    let allowComments = true;
    const rows: StepCommentRecord[] = [];

    const repo: CommentsRepository = {
      async getStepTrainingContext(tId, sId) {
        if (tId !== trainingId || sId !== stepId) return null;
        return {
          id: trainingId,
          createdBy: ownerUser.id,
          status: 'published' as TrainingStatus,
          isPublic: true,
          allowComments,
          permissionLevel: null as PermissionLevel | null,
        };
      },
      async getCommentWithTraining(commentId) {
        const c = rows.find((r) => r.id === commentId);
        if (!c) return null;
        return {
          comment: c,
          training: {
            id: trainingId,
            createdBy: ownerUser.id,
            status: 'published' as TrainingStatus,
            isPublic: true,
            allowComments,
            permissionLevel: null as PermissionLevel | null,
          },
        };
      },
      async listStepComments(sId) {
        return rows.filter((r) => r.stepId === sId);
      },
      async findCommentById(commentId) {
        return rows.find((r) => r.id === commentId) ?? null;
      },
      async createComment(input) {
        const u = users.get(input.userId)!;
        const created: StepCommentRecord = {
          id: randomUUID(),
          trainingId: input.trainingId,
          stepId: input.stepId,
          userId: input.userId,
          parentId: input.parentId,
          content: input.content,
          isPrivate: input.isPrivate,
          createdAt: new Date(),
          updatedAt: new Date(),
          author: { id: u.id, name: u.name, image: null },
        };
        rows.push(created);
        return created;
      },
      async deleteComment(commentId) {
        const idx = rows.findIndex((r) => r.id === commentId);
        if (idx === -1) return false;
        rows.splice(idx, 1);
        return true;
      },
    };

    const app = Fastify();
    registerCommentRoutes(
      app,
      {
        db: {} as Database,
        auth: createFakeAuth({ 'tok-owner': ownerUser, 'tok-a': learnerA, 'tok-b': learnerB }),
      },
      { repository: repo },
    );

    // Alice posts 1 public and 1 owner-only private comment
    const pubRes = await app.inject({
      method: 'POST',
      url: `/api/v1/trainings/${trainingId}/steps/${stepId}/comments`,
      headers: { authorization: 'Bearer tok-a' },
      payload: { content: 'Comentário público', isPrivate: false },
    });
    expect(pubRes.statusCode).toBe(201);
    const pubId = pubRes.json().comment.id as string;

    const privRes = await app.inject({
      method: 'POST',
      url: `/api/v1/trainings/${trainingId}/steps/${stepId}/comments`,
      headers: { authorization: 'Bearer tok-a' },
      payload: { content: 'Dúvida privada para proprietário', isPrivate: true },
    });
    expect(privRes.statusCode).toBe(201);
    const privId = privRes.json().comment.id as string;

    // Bob cannot see Alice's private comment or reply to it
    const bobList = await app.inject({
      method: 'GET',
      url: `/api/v1/trainings/${trainingId}/steps/${stepId}/comments`,
      headers: { authorization: 'Bearer tok-b' },
    });
    expect(bobList.statusCode).toBe(200);
    expect(bobList.json().comments).toHaveLength(1);
    expect(bobList.json().comments[0].id).toBe(pubId);

    const bobReplyPriv = await app.inject({
      method: 'POST',
      url: `/api/v1/trainings/${trainingId}/steps/${stepId}/comments`,
      headers: { authorization: 'Bearer tok-b' },
      payload: { content: 'Tentando responder privado', parentId: privId },
    });
    expect(bobReplyPriv.statusCode).toBe(403);

    // Owner sees both and replies to private comment -> visible to Owner and Alice, hidden from Bob
    const ownerReply = await app.inject({
      method: 'POST',
      url: `/api/v1/trainings/${trainingId}/steps/${stepId}/comments`,
      headers: { authorization: 'Bearer tok-owner' },
      payload: { content: 'Resposta do proprietário', parentId: privId, isPrivate: false },
    });
    expect(ownerReply.statusCode).toBe(201);
    expect(ownerReply.json().comment.isPrivate).toBe(true);

    const aliceList = await app.inject({
      method: 'GET',
      url: `/api/v1/trainings/${trainingId}/steps/${stepId}/comments`,
      headers: { authorization: 'Bearer tok-a' },
    });
    expect(aliceList.json().comments).toHaveLength(2);
    expect(aliceList.json().comments[1].replies).toHaveLength(1);

    const bobListAfter = await app.inject({
      method: 'GET',
      url: `/api/v1/trainings/${trainingId}/steps/${stepId}/comments`,
      headers: { authorization: 'Bearer tok-b' },
    });
    expect(bobListAfter.json().comments).toHaveLength(1);

    // Bob cannot delete Alice's comment -> 403
    const bobDelete = await app.inject({
      method: 'DELETE',
      url: `/api/v1/comments/${pubId}`,
      headers: { authorization: 'Bearer tok-b' },
    });
    expect(bobDelete.statusCode).toBe(403);

    // Disabling comments blocks new posts -> 403 COMMENTS_DISABLED
    allowComments = false;
    const disabledRes = await app.inject({
      method: 'POST',
      url: `/api/v1/trainings/${trainingId}/steps/${stepId}/comments`,
      headers: { authorization: 'Bearer tok-a' },
      payload: { content: 'Bloqueado' },
    });
    expect(disabledRes.statusCode).toBe(403);
    expect(disabledRes.json().errorCode).toBe('COMMENTS_DISABLED');

    await app.close();
  });

  it('aggregates both public and private ratings in average while isolating private review text', async () => {
    const ownerUser: TestUser = { id: 'owner-1', email: 'o@ex.com', name: 'Owner', role: 'creator', isActive: true };
    const learnerA: TestUser = { id: 'user-a', email: 'a@ex.com', name: 'Alice', role: 'user', isActive: true };
    const learnerB: TestUser = { id: 'user-b', email: 'b@ex.com', name: 'Bob', role: 'user', isActive: true };
    const users = new Map([ownerUser, learnerA, learnerB].map((u) => [u.id, u]));

    const trainingId = randomUUID();
    const reviewsList: TrainingReviewRecord[] = [];

    const repo: ReviewsRepository = {
      async getTrainingContext(tId) {
        if (tId !== trainingId) return null;
        return {
          id: trainingId,
          createdBy: ownerUser.id,
          status: 'published' as TrainingStatus,
          isPublic: true,
          permissionLevel: null as PermissionLevel | null,
        };
      },
      async listReviewsForTraining(tId) {
        return reviewsList.filter((r) => r.trainingId === tId);
      },
      async upsertReview(input) {
        const existing = reviewsList.find(
          (r) => r.trainingId === input.trainingId && r.userId === input.userId,
        );
        if (existing) {
          existing.rating = input.rating;
          existing.comment = input.comment;
          existing.isPublic = input.isPublic;
          existing.updatedAt = new Date();
          return existing;
        }
        const u = users.get(input.userId)!;
        const created: TrainingReviewRecord = {
          id: randomUUID(),
          trainingId: input.trainingId,
          userId: input.userId,
          rating: input.rating,
          comment: input.comment,
          isPublic: input.isPublic,
          createdAt: new Date(),
          updatedAt: new Date(),
          author: { id: u.id, name: u.name, image: null },
        };
        reviewsList.push(created);
        return created;
      },
      async deleteReviewByUser(tId, uId) {
        const idx = reviewsList.findIndex((r) => r.trainingId === tId && r.userId === uId);
        if (idx === -1) return false;
        reviewsList.splice(idx, 1);
        return true;
      },
    };

    const app = Fastify();
    registerReviewRoutes(
      app,
      {
        db: {} as Database,
        auth: createFakeAuth({ 'tok-owner': ownerUser, 'tok-a': learnerA, 'tok-b': learnerB }),
      },
      { repository: repo },
    );

    // Alice submits private 5-star review
    const r1 = await app.inject({
      method: 'PUT',
      url: `/api/v1/trainings/${trainingId}/reviews/me`,
      headers: { authorization: 'Bearer tok-a' },
      payload: { rating: 5, comment: 'Excelente, feedback privado', isPublic: false },
    });
    expect(r1.statusCode).toBe(200);
    expect(r1.json().summary).toEqual({ ratingAverage: 5, ratingCount: 1 });

    // Bob submits public 3-star review -> average = 4.0 (5+3)/2 across BOTH public and private!
    const r2 = await app.inject({
      method: 'PUT',
      url: `/api/v1/trainings/${trainingId}/reviews/me`,
      headers: { authorization: 'Bearer tok-b' },
      payload: { rating: 3, comment: 'Bom guia', isPublic: true },
    });
    expect(r2.statusCode).toBe(200);
    expect(r2.json().summary).toEqual({ ratingAverage: 4, ratingCount: 2 });

    // Bob only sees public review text, NOT Alice's private text, yet sees ratingCount=2 & avg=4
    const bobGet = await app.inject({
      method: 'GET',
      url: `/api/v1/trainings/${trainingId}/reviews`,
      headers: { authorization: 'Bearer tok-b' },
    });
    expect(bobGet.statusCode).toBe(200);
    expect(bobGet.json().summary).toEqual({ ratingAverage: 4, ratingCount: 2 });
    expect(bobGet.json().reviews).toHaveLength(1);
    expect(bobGet.json().reviews[0].comment).toBe('Bom guia');

    // Owner sees ALL reviews including private ones
    const ownerGet = await app.inject({
      method: 'GET',
      url: `/api/v1/trainings/${trainingId}/reviews`,
      headers: { authorization: 'Bearer tok-owner' },
    });
    expect(ownerGet.statusCode).toBe(200);
    expect(ownerGet.json().summary).toEqual({ ratingAverage: 4, ratingCount: 2 });
    expect(ownerGet.json().reviews).toHaveLength(2);

    await app.close();
  });
});
