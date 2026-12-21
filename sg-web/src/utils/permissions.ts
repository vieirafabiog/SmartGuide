import type { PermissionLevel, Profile, Training } from '@/types/database';

type UserLike = Pick<Profile, 'id' | 'role'> | null | undefined;
type TrainingLike = Pick<Training, 'created_by' | 'permission_level'> | null | undefined;

export function canManageInstance(user: UserLike): boolean {
  return user?.role === 'admin';
}

export function canCreateTraining(user: UserLike): boolean {
  return user?.role === 'admin' || user?.role === 'creator';
}

/**
 * Mirrors backend `canEditTraining` (`sg-api/src/auth/permissions.ts`):
 * - `admin` can edit any training
 * - `creator` can edit trainings they created
 * - Any user with explicit `owner` or `editor` permission on the training can edit it
 */
export function canEditTraining(
  user: UserLike,
  training: TrainingLike,
  explicitPermission?: PermissionLevel | null,
): boolean {
  if (!user || !training) return false;
  if (user.role === 'admin') return true;
  if (training.created_by === user.id && user.role === 'creator') return true;
  const perm = explicitPermission ?? training.permission_level ?? null;
  return perm === 'owner' || perm === 'editor';
}

/**
 * Mirrors backend `canManageTrainingOwnership` (`sg-api/src/auth/permissions.ts`):
 * - `admin` can manage ownership/sharing/deletion/progress reports for any training
 * - `creator` can manage trainings they created
 * - Any user with explicit `owner` permission on the training can manage it
 */
export function canManageTrainingOwnership(
  user: UserLike,
  training: TrainingLike,
  explicitPermission?: PermissionLevel | null,
): boolean {
  if (!user || !training) return false;
  if (user.role === 'admin') return true;
  if (training.created_by === user.id && user.role === 'creator') return true;
  const perm = explicitPermission ?? training.permission_level ?? null;
  return perm === 'owner';
}
