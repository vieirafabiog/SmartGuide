import { and, asc, count, eq, ilike, inArray, or } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthInstance } from '../../auth/auth.js';
import { createAuthGuards } from '../../auth/guards.js';
import type { Database } from '../../db/index.js';
import { groups, user, userGroups } from '../../db/schema/index.js';

const groupIdParamSchema = z.object({
  id: z.string().uuid(),
});

const groupMemberParamSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().min(1),
});

const createGroupSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional().default(''),
  managerId: z.string().min(1).nullable().optional(),
});

const updateGroupSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(500).optional(),
    managerId: z.string().min(1).nullable().optional(),
  })
  .refine(
    (d) => d.name !== undefined || d.description !== undefined || d.managerId !== undefined,
    { message: 'At least one field must be provided' },
  );

const addMembersSchema = z.object({
  userIds: z.array(z.string().min(1)).min(1).max(200),
});

export function registerGroupRoutes(
  app: FastifyInstance,
  deps: { db: Database; auth: AuthInstance },
): void {
  const guards = createAuthGuards(deps.auth);

  app.get(
    '/api/v1/groups',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'manager', 'creator'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const q = request.query as { search?: string; page?: string; pageSize?: string };
      const search = q.search?.trim();
      const page = Math.max(1, Number(q.page) || 1);
      const pageSize = Math.min(100, Math.max(1, Number(q.pageSize) || 50));
      const whereClause = search
        ? or(ilike(groups.name, `%${search}%`), ilike(groups.description, `%${search}%`))
        : undefined;

      const [totalRow] = await deps.db
        .select({ total: count() })
        .from(groups)
        .where(whereClause);
      const total = Number(totalRow?.total ?? 0);

      const rows = await deps.db
        .select({
          id: groups.id,
          name: groups.name,
          description: groups.description,
          managerId: groups.managerId,
          managerName: user.name,
          createdAt: groups.createdAt,
          updatedAt: groups.updatedAt,
        })
        .from(groups)
        .leftJoin(user, eq(groups.managerId, user.id))
        .where(whereClause)
        .orderBy(asc(groups.name))
        .limit(pageSize)
        .offset((page - 1) * pageSize);

      const counts = await deps.db
        .select({
          groupId: userGroups.groupId,
          total: count(),
        })
        .from(userGroups)
        .groupBy(userGroups.groupId);

      const countMap = new Map(counts.map((c) => [c.groupId, Number(c.total)]));

      return reply.code(200).send({
        groups: rows.map((g) => ({
          ...g,
          memberCount: countMap.get(g.id) ?? 0,
        })),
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
    '/api/v1/groups',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = createGroupSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: parsed.error.issues.map((i) => i.message).join('; '),
        });
      }

      try {
        const [created] = await deps.db
          .insert(groups)
          .values({
            name: parsed.data.name,
            description: parsed.data.description,
            managerId: parsed.data.managerId ?? null,
          })
          .returning();

        return reply.code(201).send({ group: { ...created, memberCount: 0 } });
      } catch (err) {
        const pgCode =
          (err as { code?: string; cause?: { code?: string } })?.code ??
          (err as { cause?: { code?: string } })?.cause?.code;
        if (pgCode === '23505') {
          return reply.code(409).send({
            errorCode: 'GROUP_NAME_EXISTS',
            message: 'A group with this name already exists',
          });
        }
        if (pgCode === '23503') {
          return reply.code(400).send({
            errorCode: 'INVALID_MANAGER',
            message: 'Specified manager user does not exist',
          });
        }
        throw err;
      }
    },
  );

  app.patch(
    '/api/v1/groups/:id',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = groupIdParamSchema.safeParse(request.params);
      const body = updateGroupSchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: 'Invalid group update payload',
        });
      }

      try {
        const [updated] = await deps.db
          .update(groups)
          .set({
            ...(body.data.name !== undefined ? { name: body.data.name } : {}),
            ...(body.data.description !== undefined
              ? { description: body.data.description }
              : {}),
            ...(body.data.managerId !== undefined ? { managerId: body.data.managerId } : {}),
            updatedAt: new Date(),
          })
          .where(eq(groups.id, params.data.id))
          .returning();

        if (!updated) {
          return reply.code(404).send({
            errorCode: 'GROUP_NOT_FOUND',
            message: 'Group not found',
          });
        }

        return reply.code(200).send({ group: updated });
      } catch (err) {
        const pgCode =
          (err as { code?: string; cause?: { code?: string } })?.code ??
          (err as { cause?: { code?: string } })?.cause?.code;
        if (pgCode === '23505') {
          return reply.code(409).send({
            errorCode: 'GROUP_NAME_EXISTS',
            message: 'A group with this name already exists',
          });
        }
        if (pgCode === '23503') {
          return reply.code(400).send({
            errorCode: 'INVALID_MANAGER',
            message: 'Specified manager user does not exist',
          });
        }
        throw err;
      }
    },
  );

  app.delete(
    '/api/v1/groups/:id',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = groupIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid ID' });
      }

      const deleted = await deps.db
        .delete(groups)
        .where(eq(groups.id, params.data.id))
        .returning({ id: groups.id });

      if (!deleted[0]) {
        return reply.code(404).send({ errorCode: 'GROUP_NOT_FOUND', message: 'Group not found' });
      }
      return reply.code(204).send();
    },
  );

  app.get(
    '/api/v1/groups/:id/members',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'manager'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = groupIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid ID' });
      }

      const [groupRow] = await deps.db
        .select({ id: groups.id, managerId: groups.managerId })
        .from(groups)
        .where(eq(groups.id, params.data.id))
        .limit(1);

      if (!groupRow) {
        return reply.code(404).send({ errorCode: 'GROUP_NOT_FOUND', message: 'Group not found' });
      }
      const actor = request.currentUser!;
      if (actor.role === 'manager' && groupRow.managerId !== actor.id) {
        return reply.code(403).send({
          errorCode: 'FORBIDDEN',
          message: 'Only administrators or the group manager can view members',
        });
      }

      const members = await deps.db
        .select({
          userId: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          isActive: user.isActive,
          joinedAt: userGroups.createdAt,
        })
        .from(userGroups)
        .innerJoin(user, eq(userGroups.userId, user.id))
        .where(eq(userGroups.groupId, params.data.id))
        .orderBy(asc(user.name));

      return reply.code(200).send({ members });
    },
  );

  app.post(
    '/api/v1/groups/:id/members',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'manager'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = groupIdParamSchema.safeParse(request.params);
      const body = addMembersSchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: 'Invalid group members payload',
        });
      }

      const [groupRow] = await deps.db
        .select({ id: groups.id, managerId: groups.managerId })
        .from(groups)
        .where(eq(groups.id, params.data.id))
        .limit(1);

      if (!groupRow) {
        return reply.code(404).send({ errorCode: 'GROUP_NOT_FOUND', message: 'Group not found' });
      }

      const actor = request.currentUser!;
      if (actor.role === 'manager' && groupRow.managerId !== actor.id) {
        return reply.code(403).send({
          errorCode: 'FORBIDDEN',
          message: 'Only administrators or the group manager can edit members',
        });
      }

      const validUsers = await deps.db
        .select({ id: user.id })
        .from(user)
        .where(inArray(user.id, body.data.userIds));

      let added = 0;
      if (validUsers.length > 0) {
        const inserted = await deps.db
          .insert(userGroups)
          .values(validUsers.map((u) => ({ groupId: groupRow.id, userId: u.id })))
          .onConflictDoNothing()
          .returning({ userId: userGroups.userId });
        added = inserted.length;
      }

      return reply.code(200).send({ added });
    },
  );

  app.delete(
    '/api/v1/groups/:id/members/:userId',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'manager'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = groupMemberParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid params' });
      }

      const [groupRow] = await deps.db
        .select({ id: groups.id, managerId: groups.managerId })
        .from(groups)
        .where(eq(groups.id, params.data.id))
        .limit(1);

      if (!groupRow) {
        return reply.code(404).send({ errorCode: 'GROUP_NOT_FOUND', message: 'Group not found' });
      }

      const actor = request.currentUser!;
      if (actor.role === 'manager' && groupRow.managerId !== actor.id) {
        return reply.code(403).send({
          errorCode: 'FORBIDDEN',
          message: 'Only administrators or the group manager can edit members',
        });
      }

      await deps.db
        .delete(userGroups)
        .where(
          and(
            eq(userGroups.groupId, params.data.id),
            eq(userGroups.userId, params.data.userId),
          ),
        );

      return reply.code(204).send();
    },
  );
}
