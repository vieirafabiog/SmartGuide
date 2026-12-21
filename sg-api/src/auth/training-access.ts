import { and, eq, inArray } from 'drizzle-orm';
import type { Database } from '../db/index.js';
import {
  type PermissionLevel,
  trainingAssignments,
  trainingGroupPermissions,
  trainingPermissions,
  trainings,
  userGroups,
} from '../db/schema/index.js';

const PERM_RANK: Record<PermissionLevel, number> = {
  viewer: 1,
  editor: 2,
  owner: 3,
};

/**
 * Resolves a user's highest effective permission on a training by combining:
 * 1. Direct `training_permissions`
 * 2. Group-level `training_group_permissions` (via `user_groups`)
 * 3. Direct or group `training_assignments` (grants `'viewer'`)
 */
export async function resolveEffectiveTrainingPermission(
  db: Database,
  trainingId: string,
  userId: string,
): Promise<PermissionLevel | null> {
  const userGroupRows = await db
    .select({ groupId: userGroups.groupId })
    .from(userGroups)
    .where(eq(userGroups.userId, userId));
  const groupIds = userGroupRows.map((g) => g.groupId);

  const [directRows, groupPermRows, directAssignRows, groupAssignRows] = await Promise.all([
    db
      .select({ permission: trainingPermissions.permission })
      .from(trainingPermissions)
      .where(
        and(
          eq(trainingPermissions.trainingId, trainingId),
          eq(trainingPermissions.userId, userId),
        ),
      ),
    groupIds.length > 0
      ? db
          .select({ permission: trainingGroupPermissions.permission })
          .from(trainingGroupPermissions)
          .where(
            and(
              eq(trainingGroupPermissions.trainingId, trainingId),
              inArray(trainingGroupPermissions.groupId, groupIds),
            ),
          )
      : Promise.resolve([]),
    db
      .select({ id: trainingAssignments.id })
      .from(trainingAssignments)
      .where(
        and(
          eq(trainingAssignments.trainingId, trainingId),
          eq(trainingAssignments.targetType, 'user'),
          eq(trainingAssignments.targetUserId, userId),
        ),
      )
      .limit(1),
    groupIds.length > 0
      ? db
          .select({ id: trainingAssignments.id })
          .from(trainingAssignments)
          .where(
            and(
              eq(trainingAssignments.trainingId, trainingId),
              eq(trainingAssignments.targetType, 'group'),
              inArray(trainingAssignments.targetGroupId, groupIds),
            ),
          )
          .limit(1)
      : Promise.resolve([]),
  ]);

  let best: PermissionLevel | null = null;
  const consider = (perm: PermissionLevel) => {
    if (!best || PERM_RANK[perm] > PERM_RANK[best]) {
      best = perm;
    }
  };

  for (const r of directRows) consider(r.permission);
  for (const r of groupPermRows) consider(r.permission);
  if (directAssignRows.length > 0 || groupAssignRows.length > 0) {
    consider('viewer');
  }

  return best;
}

/**
 * Returns deduplicated training IDs that `actorId` owns or can edit
 * (created by actor, or direct/group `owner`/`editor` permission).
 */
export async function getManageableTrainingIds(
  db: Database,
  actorId: string,
): Promise<string[]> {
  const [ownedRows, directPermRows, groupPermRows] = await Promise.all([
    db
      .select({ id: trainings.id })
      .from(trainings)
      .where(eq(trainings.createdBy, actorId)),
    db
      .select({ id: trainingPermissions.trainingId })
      .from(trainingPermissions)
      .where(
        and(
          eq(trainingPermissions.userId, actorId),
          inArray(trainingPermissions.permission, ['owner', 'editor']),
        ),
      ),
    db
      .select({ id: trainingGroupPermissions.trainingId })
      .from(trainingGroupPermissions)
      .innerJoin(userGroups, eq(trainingGroupPermissions.groupId, userGroups.groupId))
      .where(
        and(
          eq(userGroups.userId, actorId),
          inArray(trainingGroupPermissions.permission, ['owner', 'editor']),
        ),
      ),
  ]);

  return Array.from(
    new Set([
      ...ownedRows.map((r) => r.id),
      ...directPermRows.map((r) => r.id),
      ...groupPermRows.map((r) => r.id),
    ]),
  );
}
