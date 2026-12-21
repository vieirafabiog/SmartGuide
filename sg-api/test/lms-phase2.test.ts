import { describe, expect, it } from 'vitest';
import { canManageTeam, canCreateTraining, canManageInstance } from '../src/auth/permissions.js';
import {
  ASSIGNMENT_TARGET_TYPES,
  QUIZ_ATTEMPT_STATUSES,
  QUIZ_QUESTION_TYPES,
  TRAINING_LEVELS,
  USER_ROLES,
  WEBHOOK_EVENTS,
} from '../src/db/schema/index.js';

describe('LMS Pillars A-H — RBAC & Domain Constants', () => {
  it('includes manager in USER_ROLES and grants team management permissions', () => {
    expect(USER_ROLES).toContain('manager');
    expect(canManageTeam('admin')).toBe(true);
    expect(canManageTeam('manager')).toBe(true);
    expect(canManageTeam('creator')).toBe(false);
    expect(canManageTeam('user')).toBe(false);
  });

  it('keeps instance management restricted to admin', () => {
    expect(canManageInstance('admin')).toBe(true);
    expect(canManageInstance('manager')).toBe(false);
    expect(canCreateTraining('admin')).toBe(true);
    expect(canCreateTraining('creator')).toBe(true);
    expect(canCreateTraining('manager')).toBe(false);
  });

  it('defines assignment, quiz, training level, and webhook enums', () => {
    expect(ASSIGNMENT_TARGET_TYPES).toEqual(['user', 'group']);
    expect(QUIZ_QUESTION_TYPES).toEqual(['multiple_choice', 'true_false', 'open_ended']);
    expect(QUIZ_ATTEMPT_STATUSES).toEqual(['graded', 'pending_review']);
    expect(TRAINING_LEVELS).toEqual(['beginner', 'intermediate', 'advanced']);
    expect(WEBHOOK_EVENTS).toContain('certificate.issued');
    expect(WEBHOOK_EVENTS).toContain('assignment.created');
  });
});
