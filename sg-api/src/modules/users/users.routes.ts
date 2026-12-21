import { randomUUID } from 'node:crypto';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { and, asc, count, eq, ilike, ne, or, type SQL } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthInstance } from '../../auth/auth.js';
import { createAuthGuards } from '../../auth/guards.js';
import { getPgErrorCode } from '../../db/pg-error.js';
import type { Database } from '../../db/index.js';
import {
  account,
  apiKeys,
  categories,
  groups,
  session,
  SUPPORTED_LOCALES,
  trainingPermissions,
  trainings,
  trainingSteps,
  user,
  USER_ROLES,
  userGroups,
  type SupportedLocale,
  type UserRole,
} from '../../db/schema/index.js';

export interface SafeUserRecord {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  allowOauth?: boolean;
  preferredLocale: SupportedLocale;
  image: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserSearchRecord {
  id: string;
  name: string;
  email: string;
  image: string | null;
}

export interface AdminStats {
  totalUsers: number;
  activeUsers: number;
  totalTrainings: number;
  publishedTrainings: number;
  totalCategories: number;
  totalSteps: number;
  activeApiKeys: number;
}

export interface UsersRepository {
  canSearchUsers?(userId: string, role: UserRole): Promise<boolean>;
  searchActiveUsers(query: string, limit: number): Promise<UserSearchRecord[]>;
  listUsers(params: {
    page: number;
    pageSize: number;
    search?: string;
    role?: UserRole;
    isActive?: boolean;
  }): Promise<{ users: SafeUserRecord[]; total: number }>;
  findById(id: string): Promise<SafeUserRecord | null>;
  countOtherActiveAdmins(excludeUserId: string): Promise<number>;
  createUser(input: {
    name: string;
    email: string;
    passwordHash: string;
    role: UserRole;
    allowOauth?: boolean;
    preferredLocale: SupportedLocale;
  }): Promise<SafeUserRecord>;
  updateUser(
    id: string,
    patch: Partial<{
      name: string;
      role: UserRole;
      isActive: boolean;
      allowOauth: boolean;
      preferredLocale: SupportedLocale;
      image: string | null;
    }>,
  ): Promise<SafeUserRecord | null>;
  getCredentialPasswordHash?(userId: string): Promise<string | null>;
  updateCredentialPasswordHash?(userId: string, passwordHash: string): Promise<boolean>;
  deleteUser(id: string): Promise<boolean>;
  getAdminStats(): Promise<AdminStats>;
}

const safeUserColumns = {
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  isActive: user.isActive,
  allowOauth: user.allowOauth,
  preferredLocale: user.preferredLocale,
  image: user.image,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
};

export function createDrizzleUsersRepository(db: Database): UsersRepository {
  return {
    async canSearchUsers(userId, role) {
      if (role === 'admin' || role === 'manager' || role === 'creator') return true;
      const ownedPerm = await db
        .select({ id: trainingPermissions.id })
        .from(trainingPermissions)
        .where(
          and(
            eq(trainingPermissions.userId, userId),
            eq(trainingPermissions.permission, 'owner'),
          ),
        )
        .limit(1);
      return Boolean(ownedPerm[0]);
    },

    async searchActiveUsers(query, limit) {
      const conditions: SQL[] = [eq(user.isActive, true)];
      if (query.trim()) {
        const pattern = `%${query.trim()}%`;
        const match = or(ilike(user.name, pattern), ilike(user.email, pattern));
        if (match) conditions.push(match);
      }

      return db
        .select({
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
        })
        .from(user)
        .where(and(...conditions))
        .orderBy(asc(user.name))
        .limit(limit);
    },

    async listUsers({ page, pageSize, search, role, isActive }) {
      const conditions: SQL[] = [];
      if (search?.trim()) {
        const pattern = `%${search.trim()}%`;
        const match = or(ilike(user.name, pattern), ilike(user.email, pattern));
        if (match) conditions.push(match);
      }
      if (role !== undefined) conditions.push(eq(user.role, role));
      if (isActive !== undefined) conditions.push(eq(user.isActive, isActive));

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      const [rows, totalRows] = await Promise.all([
        db
          .select(safeUserColumns)
          .from(user)
          .where(whereClause)
          .orderBy(asc(user.name))
          .limit(pageSize)
          .offset((page - 1) * pageSize),
        db.select({ value: count() }).from(user).where(whereClause),
      ]);

      return {
        users: rows,
        total: Number(totalRows[0]?.value ?? 0),
      };
    },

    async findById(id) {
      const rows = await db
        .select(safeUserColumns)
        .from(user)
        .where(eq(user.id, id))
        .limit(1);
      return rows[0] ?? null;
    },

    async countOtherActiveAdmins(excludeUserId) {
      const rows = await db
        .select({ value: count() })
        .from(user)
        .where(
          and(
            eq(user.role, 'admin'),
            eq(user.isActive, true),
            ne(user.id, excludeUserId),
          ),
        );
      return Number(rows[0]?.value ?? 0);
    },

    async createUser(input) {
      return db.transaction(async (tx) => {
        const id = randomUUID();
        const inserted = await tx
          .insert(user)
          .values({
            id,
            name: input.name,
            email: input.email,
            emailVerified: true,
            role: input.role,
            isActive: true,
            allowOauth: input.allowOauth ?? true,
            preferredLocale: input.preferredLocale,
          })
          .returning(safeUserColumns);

        await tx.insert(account).values({
          id: randomUUID(),
          accountId: id,
          providerId: 'credential',
          userId: id,
          password: input.passwordHash,
        });

        return inserted[0]!;
      });
    },

    async updateUser(id, patch) {
      return db.transaction(async (tx) => {
        const updated = await tx
          .update(user)
          .set({ ...patch, updatedAt: new Date() })
          .where(eq(user.id, id))
          .returning(safeUserColumns);

        if (updated[0] && patch.isActive === false) {
          await tx.delete(session).where(eq(session.userId, id));
        }

        return updated[0] ?? null;
      });
    },

    async getCredentialPasswordHash(userId) {
      const rows = await db
        .select({ password: account.password })
        .from(account)
        .where(and(eq(account.userId, userId), eq(account.providerId, 'credential')))
        .limit(1);
      return rows[0]?.password ?? null;
    },

    async updateCredentialPasswordHash(userId, passwordHash) {
      const updated = await db
        .update(account)
        .set({ password: passwordHash, updatedAt: new Date() })
        .where(and(eq(account.userId, userId), eq(account.providerId, 'credential')))
        .returning({ id: account.id });
      return updated.length > 0;
    },

    async deleteUser(id) {
      const deleted = await db
        .delete(user)
        .where(eq(user.id, id))
        .returning({ id: user.id });
      return deleted.length > 0;
    },

    async getAdminStats() {
      const [
        totalUsersRows,
        activeUsersRows,
        totalTrainingsRows,
        publishedTrainingsRows,
        totalCategoriesRows,
        totalStepsRows,
        activeApiKeysRows,
      ] = await Promise.all([
        db.select({ value: count() }).from(user),
        db.select({ value: count() }).from(user).where(eq(user.isActive, true)),
        db.select({ value: count() }).from(trainings),
        db
          .select({ value: count() })
          .from(trainings)
          .where(eq(trainings.status, 'published')),
        db.select({ value: count() }).from(categories),
        db.select({ value: count() }).from(trainingSteps),
        db.select({ value: count() }).from(apiKeys).where(eq(apiKeys.isActive, true)),
      ]);

      return {
        totalUsers: Number(totalUsersRows[0]?.value ?? 0),
        activeUsers: Number(activeUsersRows[0]?.value ?? 0),
        totalTrainings: Number(totalTrainingsRows[0]?.value ?? 0),
        publishedTrainings: Number(publishedTrainingsRows[0]?.value ?? 0),
        totalCategories: Number(totalCategoriesRows[0]?.value ?? 0),
        totalSteps: Number(totalStepsRows[0]?.value ?? 0),
        activeApiKeys: Number(activeApiKeysRows[0]?.value ?? 0),
      };
    },
  };
}

const searchQuerySchema = z.object({
  q: z.string().max(100).default(''),
  limit: z.coerce.number().int().min(1).max(25).default(10),
});

const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().max(100).optional(),
  role: z.enum(USER_ROLES).optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

const createUserSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
  role: z.enum(USER_ROLES).default('user'),
  allowOauth: z.boolean().optional().default(true),
  preferredLocale: z.enum(SUPPORTED_LOCALES).default('pt-BR'),
});

const updateUserSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    role: z.enum(USER_ROLES).optional(),
    isActive: z.boolean().optional(),
    allowOauth: z.boolean().optional(),
    preferredLocale: z.enum(SUPPORTED_LOCALES).optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.role !== undefined ||
      data.isActive !== undefined ||
      data.allowOauth !== undefined ||
      data.preferredLocale !== undefined,
    { message: 'At least one user field must be provided' },
  );

const updateMeSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    preferredLocale: z.enum(SUPPORTED_LOCALES).optional(),
    image: z
      .string()
      .trim()
      .max(500)
      .refine(
        (val) =>
          val === '' ||
          val.startsWith('/api/v1/media/') ||
          val.startsWith('https://') ||
          val.startsWith('http://'),
        'image must be a relative /api/v1/media/ path or http(s) URL',
      )
      .nullable()
      .optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.preferredLocale !== undefined ||
      data.image !== undefined,
    { message: 'At least one profile field must be provided' },
  );

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});


export interface UsersRoutesOptions {
  repository?: UsersRepository;
  passwordHasher?: (password: string) => Promise<string>;
}

/**
 * Registers single-tenant user management, sharing search autocomplete, and admin stats routes.
 */
export function registerUsersRoutes(
  app: FastifyInstance,
  deps: { db: Database; auth: AuthInstance },
  options?: UsersRoutesOptions,
): void {
  const guards = createAuthGuards(deps.auth);
  const repo = options?.repository ?? createDrizzleUsersRepository(deps.db);
  const hashFn = options?.passwordHasher ?? hashPassword;

  app.patch(
    '/api/v1/users/me',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = updateMeSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: parsed.error.issues.map((i) => i.message).join('; '),
        });
      }

      const patch: Partial<{
        name: string;
        preferredLocale: SupportedLocale;
        image: string | null;
      }> = {};
      if (parsed.data.name !== undefined) patch.name = parsed.data.name;
      if (parsed.data.preferredLocale !== undefined) {
        patch.preferredLocale = parsed.data.preferredLocale;
      }
      if (parsed.data.image !== undefined) {
        patch.image = parsed.data.image === '' ? null : parsed.data.image;
      }

      const updated = await repo.updateUser(request.currentUser!.id, patch);
      if (!updated) {
        return reply.code(404).send({
          errorCode: 'USER_NOT_FOUND',
          message: 'User not found',
        });
      }
      return reply.code(200).send({ user: updated });
    },
  );

  app.post(
    '/api/v1/users/me/password',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = changePasswordSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: parsed.error.issues.map((i) => i.message).join('; '),
        });
      }

      if (!repo.getCredentialPasswordHash || !repo.updateCredentialPasswordHash) {
        return reply.code(501).send({
          errorCode: 'NOT_IMPLEMENTED',
          message: 'Password change is not supported by this repository',
        });
      }

      const existingHash = await repo.getCredentialPasswordHash(request.currentUser!.id);
      if (!existingHash) {
        return reply.code(400).send({
          errorCode: 'NO_LOCAL_PASSWORD',
          message: 'This account uses external OAuth sign-in and has no local password',
        });
      }

      const valid = await verifyPassword({
        hash: existingHash,
        password: parsed.data.currentPassword,
      });
      if (!valid) {
        return reply.code(400).send({
          errorCode: 'INVALID_CURRENT_PASSWORD',
          message: 'Current password is incorrect',
        });
      }

      const nextHash = await hashFn(parsed.data.newPassword);
      await repo.updateCredentialPasswordHash(request.currentUser!.id, nextHash);
      if (deps.db && !options?.repository) {
        const currentSessionId = request.authSession?.id;
        await deps.db
          .delete(session)
          .where(
            currentSessionId
              ? and(eq(session.userId, request.currentUser!.id), ne(session.id, currentSessionId))
              : eq(session.userId, request.currentUser!.id),
          );
      }
      return reply.code(200).send({ updated: true });
    },
  );

  app.get(
    '/api/v1/users/search',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const actor = request.currentUser!;
      const allowed = repo.canSearchUsers
        ? await repo.canSearchUsers(actor.id, actor.role)
        : actor.role === 'admin' || actor.role === 'creator';
      if (!allowed) {
        return reply.code(403).send({
          errorCode: 'FORBIDDEN',
          message: 'Only administrators, creators, or training owners can search users',
        });
      }

      const parsed = searchQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: parsed.error.issues.map((i) => i.message).join('; '),
        });
      }

      const users = await repo.searchActiveUsers(parsed.data.q, parsed.data.limit);
      return reply.code(200).send({ users });
    },
  );

  app.get(
    '/api/v1/users',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = listUsersQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: parsed.error.issues.map((i) => i.message).join('; '),
        });
      }

      const result = await repo.listUsers(parsed.data);
      return reply.code(200).send({
        users: result.users,
        total: result.total,
        page: parsed.data.page,
        pageSize: parsed.data.pageSize,
      });
    },
  );

  app.post(
    '/api/v1/users',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = createUserSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: parsed.error.issues.map((i) => i.message).join('; '),
        });
      }

      try {
        const passwordHash = await hashFn(parsed.data.password);
        const created = await repo.createUser({
          name: parsed.data.name,
          email: parsed.data.email.toLowerCase(),
          passwordHash,
          role: parsed.data.role,
          allowOauth: parsed.data.allowOauth,
          preferredLocale: parsed.data.preferredLocale,
        });
        return reply.code(201).send({ user: created });
      } catch (err) {
        if (getPgErrorCode(err) === '23505') {
          return reply.code(409).send({
            errorCode: 'USER_ALREADY_EXISTS',
            message: 'A user with this email already exists',
          });
        }
        throw err;
      }
    },
  );

  app.patch(
    '/api/v1/users/:id',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { id } = request.params as { id: string };
      if (!id || id.trim() === '') {
        return reply.code(400).send({
          errorCode: 'INVALID_ID',
          message: 'User id is required',
        });
      }

      const parsed = updateUserSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: parsed.error.issues.map((i) => i.message).join('; '),
        });
      }

      const currentActorId = request.currentUser?.id;
      if (id === currentActorId) {
        if (parsed.data.role !== undefined && parsed.data.role !== 'admin') {
          return reply.code(400).send({
            errorCode: 'CANNOT_DEMOTE_SELF',
            message: 'Administrators cannot demote themselves',
          });
        }
        if (parsed.data.isActive === false) {
          return reply.code(400).send({
            errorCode: 'CANNOT_DEACTIVATE_SELF',
            message: 'Administrators cannot deactivate themselves',
          });
        }
      }

      const target = await repo.findById(id);
      if (!target) {
        return reply.code(404).send({
          errorCode: 'USER_NOT_FOUND',
          message: 'User not found',
        });
      }

      const removesAdminPrivileges =
        target.role === 'admin' &&
        target.isActive &&
        ((parsed.data.role !== undefined && parsed.data.role !== 'admin') ||
          parsed.data.isActive === false);

      if (removesAdminPrivileges) {
        const otherAdmins = await repo.countOtherActiveAdmins(id);
        if (otherAdmins === 0) {
          return reply.code(400).send({
            errorCode: 'LAST_ADMIN_REQUIRED',
            message: 'At least one active administrator must remain in the instance',
          });
        }
      }

      const updated = await repo.updateUser(id, parsed.data);
      return reply.code(200).send({ user: updated });
    },
  );

  app.delete(
    '/api/v1/users/:id',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { id } = request.params as { id: string };
      if (!id || id.trim() === '') {
        return reply.code(400).send({
          errorCode: 'INVALID_ID',
          message: 'User id is required',
        });
      }

      if (id === request.currentUser?.id) {
        return reply.code(400).send({
          errorCode: 'CANNOT_DELETE_SELF',
          message: 'Administrators cannot delete their own account',
        });
      }

      const target = await repo.findById(id);
      if (!target) {
        return reply.code(404).send({
          errorCode: 'USER_NOT_FOUND',
          message: 'User not found',
        });
      }

      if (target.role === 'admin' && target.isActive) {
        const otherAdmins = await repo.countOtherActiveAdmins(id);
        if (otherAdmins === 0) {
          return reply.code(400).send({
            errorCode: 'LAST_ADMIN_REQUIRED',
            message: 'Cannot delete the last active administrator',
          });
        }
      }

      try {
        await repo.deleteUser(id);
        return reply.code(200).send({ deleted: true, id });
      } catch (err) {
        if (getPgErrorCode(err) === '23503') {
          return reply.code(409).send({
            errorCode: 'USER_HAS_TRAININGS',
            message: 'Cannot delete user who owns existing trainings; deactivate instead',
          });
        }
        throw err;
      }
    },
  );

  app.get(
    '/api/v1/admin/stats',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const stats = await repo.getAdminStats();
      return reply.code(200).send({ stats });
    },
  );

  app.post(
    '/api/v1/users/import-csv',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const schema = z.object({
        csv: z.string().min(1).max(2_000_000),
        defaultPassword: z.string().min(8).max(128).optional().default('Mudar@123'),
      });
      const parsed = schema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: parsed.error.issues.map((i) => i.message).join('; '),
        });
      }

      const rawLines = parsed.data.csv
        .replace(/^\uFEFF/, '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);

      if (rawLines.length === 0) {
        return reply.code(400).send({ errorCode: 'EMPTY_CSV', message: 'CSV is empty' });
      }

      const delimiter = rawLines[0]!.includes(';') && !rawLines[0]!.includes(',') ? ';' : ',';
      const splitRow = (line: string) =>
        line.split(delimiter).map((cell) => cell.trim().replace(/^"|"$/g, ''));

      const firstCols = splitRow(rawLines[0]!).map((c) => c.toLowerCase());
      const hasHeader =
        firstCols.includes('email') || firstCols.includes('e-mail') || firstCols.includes('nome') || firstCols.includes('name');

      const startIdx = hasHeader ? 1 : 0;
      const colIndex = {
        name: hasHeader ? firstCols.findIndex((c) => c === 'name' || c === 'nome') : 0,
        email: hasHeader ? firstCols.findIndex((c) => c === 'email' || c === 'e-mail') : 1,
        role: hasHeader ? firstCols.findIndex((c) => c === 'role' || c === 'perfil' || c === 'papel') : 2,
        groups: hasHeader ? firstCols.findIndex((c) => c === 'groups' || c === 'grupos' || c === 'departamento' || c === 'departamentos') : 3,
        password: hasHeader ? firstCols.findIndex((c) => c === 'password' || c === 'senha') : 4,
      };

      const defaultHash = await hashPassword(parsed.data.defaultPassword);
      let created = 0;
      let skipped = 0;
      const errors: Array<{ line: number; email?: string; reason: string }> = [];

      const existingGroups = await deps.db.select({ id: groups.id, name: groups.name }).from(groups);
      const groupByName = new Map(existingGroups.map((g) => [g.name.toLowerCase(), g.id]));

      for (let i = startIdx; i < rawLines.length; i += 1) {
        const lineNum = i + 1;
        const cols = splitRow(rawLines[i]!);
        const name = (colIndex.name >= 0 ? cols[colIndex.name] : '')?.trim() ?? '';
        const email = (colIndex.email >= 0 ? cols[colIndex.email] : '')?.trim().toLowerCase() ?? '';
        const rawRole = (colIndex.role >= 0 ? cols[colIndex.role] : '')?.trim().toLowerCase() ?? 'user';
        const rawGroups = (colIndex.groups >= 0 ? cols[colIndex.groups] : '')?.trim() ?? '';
        const rawPassword = (colIndex.password >= 0 ? cols[colIndex.password] : '')?.trim() ?? '';

        if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          errors.push({ line: lineNum, email: email || undefined, reason: 'Nome ou e-mail inválido' });
          continue;
        }

        const role: UserRole = (USER_ROLES as readonly string[]).includes(rawRole)
          ? (rawRole as UserRole)
          : 'user';

        try {
          const passwordHash =
            rawPassword.length >= 8 ? await hashPassword(rawPassword) : defaultHash;
          const createdUser = await repo.createUser({
            name,
            email,
            passwordHash,
            role,
            preferredLocale: 'pt-BR',
          });
          created += 1;

          if (rawGroups) {
            const groupNames = rawGroups
              .split('|')
              .map((g) => g.trim())
              .filter(Boolean);
            for (const gName of groupNames) {
              let groupId = groupByName.get(gName.toLowerCase());
              if (!groupId) {
                const [newGroup] = await deps.db
                  .insert(groups)
                  .values({ name: gName })
                  .onConflictDoNothing()
                  .returning({ id: groups.id });
                if (newGroup) {
                  groupId = newGroup.id;
                  groupByName.set(gName.toLowerCase(), groupId);
                }
              }
              if (groupId) {
                await deps.db
                  .insert(userGroups)
                  .values({ groupId, userId: createdUser.id })
                  .onConflictDoNothing();
              }
            }
          }
        } catch (err) {
          if (getPgErrorCode(err) === '23505') {
            skipped += 1;
          } else {
            errors.push({ line: lineNum, email, reason: 'Erro ao criar usuário' });
          }
        }
      }

      return reply.code(200).send({ created, skipped, errors });
    },
  );
}

