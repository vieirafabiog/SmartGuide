import { apiClient } from './apiClient';

export interface MyAssignmentItem {
  assignmentId: string;
  trainingId: string;
  title: string;
  description: string;
  coverUrl: string | null;
  categoryName: string | null;
  estimatedMinutes: number | null;
  isMandatory: boolean;
  dueDate: string | null;
  notes: string;
  totalSteps: number;
  completedSteps: number;
  progressPercent: number;
  hasQuiz: boolean;
  quizPassed: boolean;
  quizPendingReview: boolean;
  certificateCode: string | null;
  status: 'completed' | 'overdue' | 'in_progress' | 'pending';
}

export interface MyAssignmentsSummary {
  total: number;
  pending: number;
  inProgress: number;
  overdue: number;
  completed: number;
}

export interface AdminAssignmentItem {
  id: string;
  trainingId: string;
  trainingTitle: string;
  targetType: 'user' | 'group';
  targetUserId: string | null;
  targetGroupId: string | null;
  targetName: string;
  totalTargets: number;
  isMandatory: boolean;
  dueDate: string | null;
  notes: string;
  createdAt: string;
}

export const assignmentsService = {
  async listMine(): Promise<{ assignments: MyAssignmentItem[]; summary: MyAssignmentsSummary }> {
    return apiClient.get('/api/v1/assignments/me');
  },

  async listAll(): Promise<AdminAssignmentItem[]> {
    const res = await apiClient.get<{ assignments: AdminAssignmentItem[] }>('/api/v1/assignments');
    return res.assignments;
  },

  async create(payload: {
    trainingId: string;
    targetType: 'user' | 'group';
    targetUserId?: string;
    targetGroupId?: string;
    isMandatory?: boolean;
    dueDate?: string | null;
    notes?: string;
  }) {
    const res = await apiClient.post<{ assignment: AdminAssignmentItem }>('/api/v1/assignments', payload);
    return res.assignment;
  },

  async createPathAssignment(payload: {
    pathId: string;
    targetType: 'user' | 'group';
    targetUserId?: string;
    targetGroupId?: string;
    isMandatory?: boolean;
    dueDate?: string | null;
    notes?: string;
  }) {
    return apiClient.post<{ assignedCount: number; skippedCount: number; pathTitle: string }>(
      '/api/v1/assignments/learning-path',
      payload,
    );
  },

  async remove(id: string) {
    await apiClient.delete(`/api/v1/assignments/${id}`);
  },
};
