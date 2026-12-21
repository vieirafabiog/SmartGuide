import { randomUUID } from 'node:crypto';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import type { AuthInstance } from '../src/auth/auth.js';
import { canEditTraining, canManageTrainingOwnership, canViewTraining } from '../src/auth/permissions.js';
import type { Database } from '../src/db/index.js';
import type { PermissionLevel, TrainingStatus, UserRole } from '../src/db/schema/index.js';
import {
  registerAttachmentRoutes,
  type AttachmentRecord,
  type AttachmentsRepository,
} from '../src/modules/attachments/attachments.routes.js';
import {
  registerExternalApiRoutes,
  type ExternalApiRepository,
  type ExternalUserRecord,
} from '../src/modules/integrations/external-api.routes.js';
import {
  registerProgressRoutes,
  type ProgressRepository,
} from '../src/modules/progress/progress.routes.js';
import { registerTrainingRoutes } from '../src/modules/trainings/trainings.routes.js';
import type {
  TrainingRecord,
  TrainingsRepository,
} from '../src/modules/trainings/trainings.service.js';
import {
  registerUsersRoutes,
  type SafeUserRecord,
  type UsersRepository,
} from '../src/modules/users/users.routes.js';
import { generateApiKey } from '../src/security/api-key.js';
import type { StorageConnector } from '../src/storage/index.js';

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

function createMockStorage(): StorageConnector {
  return {
    driver: 'local',
    putObject: vi.fn(),
    getObjectStream: vi.fn(),
    headObject: vi.fn(),
    deleteObject: vi.fn(async () => undefined),
    deleteObjects: vi.fn(async () => undefined),
    healthcheck: vi.fn(async () => true),
  };
}

describe('Security Audit Regression Suite', () => {
  it('enforces strict permission matrix: viewer cannot view archived or edit/manage', () => {
    const draftPrivate = { createdBy: 'creator-1', status: 'draft' as TrainingStatus, isPublic: false };
    const archivedPublic = { createdBy: 'creator-1', status: 'archived' as TrainingStatus, isPublic: true };
    const publishedPrivate = { createdBy: 'creator-1', status: 'published' as TrainingStatus, isPublic: false };

    // Viewer can view explicitly shared draft/published trainings, never archived
    expect(canViewTraining('user', 'viewer-1', draftPrivate, 'viewer')).toBe(true);
    expect(canViewTraining('user', 'viewer-1', archivedPublic, 'viewer')).toBe(false);
    expect(canViewTraining('user', 'viewer-1', publishedPrivate, 'viewer')).toBe(true);

    // Editor and owner can view draft & archived
    expect(canViewTraining('user', 'editor-1', draftPrivate, 'editor')).toBe(true);
    expect(canViewTraining('user', 'owner-1', archivedPublic, 'owner')).toBe(true);

    // Viewer can NEVER edit or manage ownership
    expect(canEditTraining('user', 'viewer-1', publishedPrivate, 'viewer')).toBe(false);
    expect(canManageTrainingOwnership('user', 'viewer-1', publishedPrivate, 'viewer')).toBe(false);

    // Unrelated creator CANNOT edit or manage another creator's training
    expect(canEditTraining('creator', 'creator-2', publishedPrivate, null)).toBe(false);
    expect(canManageTrainingOwnership('creator', 'creator-2', publishedPrivate, null)).toBe(false);

    // Editor can edit but CANNOT manage ownership
    expect(canEditTraining('user', 'editor-1', publishedPrivate, 'editor')).toBe(true);
    expect(canManageTrainingOwnership('user', 'editor-1', publishedPrivate, 'editor')).toBe(false);

    // Owner can edit and manage ownership even with global role 'user'
    expect(canEditTraining('user', 'owner-1', publishedPrivate, 'owner')).toBe(true);
    expect(canManageTrainingOwnership('user', 'owner-1', publishedPrivate, 'owner')).toBe(true);
  });

  it('blocks user directory enumeration on GET /api/v1/users/search for plain users without ownership', async () => {
    const plainUser: TestUser = {
      id: 'user-plain',
      email: 'plain@example.com',
      name: 'Plain User',
      role: 'user',
      isActive: true,
    };
    const ownerUser: TestUser = {
      id: 'user-owner',
      email: 'owner@example.com',
      name: 'Delegated Owner',
      role: 'user',
      isActive: true,
    };

    const usersRepo: UsersRepository = {
      async canSearchUsers(userId, role) {
        return role === 'admin' || role === 'creator' || userId === ownerUser.id;
      },
      async searchActiveUsers() {
        return [{ id: 'u1', name: 'Alice', email: 'alice@example.com', image: null }];
      },
      async listUsers() {
        return { users: [] as SafeUserRecord[], total: 0 };
      },
      async findById() {
        return null;
      },
      async countOtherActiveAdmins() {
        return 1;
      },
      async createUser() {
        throw new Error('unused');
      },
      async updateUser() {
        return null;
      },
      async deleteUser() {
        return false;
      },
      async getAdminStats() {
        throw new Error('unused');
      },
    };

    const app = Fastify();
    registerUsersRoutes(
      app,
      {
        db: {} as Database,
        auth: createFakeAuth({
          'tok-plain': plainUser,
          'tok-owner': ownerUser,
        }),
      },
      { repository: usersRepo },
    );

    const blocked = await app.inject({
      method: 'GET',
      url: '/api/v1/users/search?q=a',
      headers: { authorization: 'Bearer tok-plain' },
    });
    expect(blocked.statusCode).toBe(403);

    const allowedOwner = await app.inject({
      method: 'GET',
      url: '/api/v1/users/search?q=a',
      headers: { authorization: 'Bearer tok-owner' },
    });
    expect(allowedOwner.statusCode).toBe(200);
    expect(allowedOwner.json().users).toHaveLength(1);

    await app.close();
  });

  it('blocks cross-training cover hijacking and attachment storageKey hijacking/traversal', async () => {
    const creatorUser: TestUser = {
      id: 'creator-1',
      email: 'c@example.com',
      name: 'Creator',
      role: 'creator',
      isActive: true,
    };
    const trainingId = randomUUID();
    const stepId = randomUUID();

    const trainingsRepo: TrainingsRepository = {
      async listTrainings() {
        return { trainings: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } };
      },
      async findByIdForActor(): Promise<TrainingRecord | null> {
        return null;
      },
      async getAccessSnapshot() {
        return {
          id: trainingId,
          createdBy: creatorUser.id,
          status: 'draft',
          isPublic: false,
          coverUrl: null,
          permissionLevel: null,
        };
      },
      async countExistingCategories() {
        return 0;
      },
      async isCoverKeyOwnedByOtherTraining(coverKey) {
        return coverKey === 'covers/victim-secret.png';
      },
      async createTraining() {
        throw new Error('should not reach createTraining');
      },
      async updateTraining() {
        throw new Error('should not reach updateTraining');
      },
      async deleteTrainingAndCollectMedia() {
        return { deleted: false, coverUrl: null, attachmentStorageKeys: [] };
      },
    };

    const attachmentsRepo: AttachmentsRepository = {
      async getStepTrainingContext() {
        return {
          stepId,
          training: {
            id: trainingId,
            createdBy: creatorUser.id,
            status: 'draft',
            isPublic: false,
            permissionLevel: null,
          },
        };
      },
      async getAttachmentTrainingContext() {
        return null;
      },
      async listByStep() {
        return [];
      },
      async createAttachment(): Promise<AttachmentRecord> {
        throw new Error('should not reach createAttachment');
      },
      async updateAttachment() {
        return null;
      },
      async deleteAttachment() {
        return { deleted: false, storageKey: null };
      },
      async isStorageKeyUsedByOtherTraining(key) {
        return key === 'attachments/victim-private.png';
      },
      async reorderAttachments() {
        return { ok: false, reason: 'unused' };
      },
    };

    const app = Fastify();
    const auth = createFakeAuth({ 'tok-creator': creatorUser });
    const storage = createMockStorage();

    registerTrainingRoutes(app, { db: {} as Database, auth, storage }, { repository: trainingsRepo });
    registerAttachmentRoutes(app, { db: {} as Database, auth, storage }, { repository: attachmentsRepo });

    // Cross-training cover hijacking on POST -> 403
    const hijackCover = await app.inject({
      method: 'POST',
      url: '/api/v1/trainings',
      headers: { authorization: 'Bearer tok-creator' },
      payload: {
        title: 'Attacker Training',
        coverUrl: '/api/v1/media/training-covers/covers/victim-secret.png',
      },
    });
    expect(hijackCover.statusCode).toBe(403);

    // Path traversal in attachment storageKey -> 400
    const traversalAtt = await app.inject({
      method: 'POST',
      url: `/api/v1/steps/${stepId}/attachments`,
      headers: { authorization: 'Bearer tok-creator' },
      payload: {
        fileName: 'evil.png',
        storageKey: '../covers/secret.png',
        fileUrl: '/api/v1/media/step-attachments/attachments/evil.png',
        fileType: 'image',
        mimeType: 'image/png',
        fileSize: 123,
      },
    });
    expect(traversalAtt.statusCode).toBe(400);

    // Cross-training attachment storageKey hijacking -> 403
    const hijackAtt = await app.inject({
      method: 'POST',
      url: `/api/v1/steps/${stepId}/attachments`,
      headers: { authorization: 'Bearer tok-creator' },
      payload: {
        fileName: 'stolen.png',
        storageKey: 'attachments/victim-private.png',
        fileUrl: '/api/v1/media/step-attachments/attachments/victim-private.png',
        fileType: 'image',
        mimeType: 'image/png',
        fileSize: 123,
      },
    });
    expect(hijackAtt.statusCode).toBe(403);

    await app.close();
  });

  it('blocks private-training progress probing of outsider users and blocks last-admin demotion via External API', async () => {
    const creatorUser: TestUser = {
      id: 'creator-1',
      email: 'creator@example.com',
      name: 'Creator',
      role: 'creator',
      isActive: true,
    };
    const trainingId = randomUUID();

    const progressRepo: ProgressRepository = {
      async getTrainingContext() {
        return {
          id: trainingId,
          createdBy: creatorUser.id,
          status: 'published',
          isPublic: false,
          permissionLevel: null as PermissionLevel | null,
        };
      },
      async stepBelongsToTraining() {
        return false;
      },
      async getProgressSummary() {
        throw new Error('unused');
      },
      async upsertStepProgress() {
        throw new Error('unused');
      },
      async getUsersProgressReport() {
        throw new Error('unused');
      },
      async isUserEligibleForPrivateTraining(_tId, createdBy, targetUserId) {
        return targetUserId === createdBy;
      },
      async getUserProgressDetail() {
        throw new Error('should not leak outsider profile');
      },
    };

    const writeKey = generateApiKey();
    const soleAdmin: ExternalUserRecord = {
      id: 'admin-sole',
      name: 'Sole Admin',
      email: 'admin@example.com',
      role: 'admin',
      isActive: true,
      preferredLocale: 'pt-BR',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const extRepo: ExternalApiRepository = {
      async findApiKeyByHash(hash) {
        if (hash !== writeKey.keyHash) return null;
        return { id: 'k1', keyHash: writeKey.keyHash, scopes: ['users:write'], isActive: true };
      },
      async touchApiKeyLastUsed() {},
      async listUsers() {
        return { users: [soleAdmin], total: 1 };
      },
      async createUser() {
        throw new Error('unused');
      },
      async findUserById(id) {
        return id === soleAdmin.id ? soleAdmin : null;
      },
      async countOtherActiveAdmins() {
        return 0;
      },
      async updateUser() {
        throw new Error('should not demote last active admin');
      },
      async listTrainings() {
        return { trainings: [], total: 0 };
      },
    };

    const app = Fastify();
    registerProgressRoutes(
      app,
      { db: {} as Database, auth: createFakeAuth({ 'tok-creator': creatorUser }) },
      { repository: progressRepo },
    );
    registerExternalApiRoutes(app, { db: {} as Database }, { repository: extRepo });

    // Non-admin owner probing an unrelated user on a private training -> 404
    const probeRes = await app.inject({
      method: 'GET',
      url: `/api/v1/trainings/${trainingId}/progress/users/outsider-99`,
      headers: { authorization: 'Bearer tok-creator' },
    });
    expect(probeRes.statusCode).toBe(404);

    // External API attempting to demote the sole active admin -> 400 LAST_ADMIN_REQUIRED
    const demoteRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/ext/users/${soleAdmin.id}`,
      headers: { 'x-api-key': writeKey.plaintextKey },
      payload: { role: 'user' },
    });
    expect(demoteRes.statusCode).toBe(400);
    expect(demoteRes.json().errorCode).toBe('LAST_ADMIN_REQUIRED');

    // External API attempting to deactivate the sole active admin -> 400 LAST_ADMIN_REQUIRED
    const deactivateRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/ext/users/${soleAdmin.id}`,
      headers: { 'x-api-key': writeKey.plaintextKey },
      payload: { isActive: false },
    });
    expect(deactivateRes.statusCode).toBe(400);
    expect(deactivateRes.json().errorCode).toBe('LAST_ADMIN_REQUIRED');

    await app.close();
  });
});
