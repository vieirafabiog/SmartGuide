import type { PermissionLevel, StepProgress, UserRole } from '@/types/database';
import { apiClient, getApiAuthToken } from './apiClient';
import { getApiBaseUrl } from './serverConfig.service';

export type UserProgressStatus = 'not_started' | 'in_progress' | 'completed';
export type UserProgressSortBy = 'percentage' | 'lastActivity' | 'name';

export interface StepProgressSummaryItem {
  stepId: string;
  stepOrder: number;
  title: string;
  completed: boolean;
  completedAt: string | null;
  updatedAt: string | null;
}

export interface TrainingProgressSummary {
  trainingId: string;
  userId: string;
  totalSteps: number;
  completedSteps: number;
  percentage: number;
  steps: StepProgressSummaryItem[];
}

export interface TrainingUserProgressItem {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  permissionLevel: PermissionLevel | null;
  completedSteps: number;
  totalSteps: number;
  percentage: number;
  status: UserProgressStatus;
  lastActivityAt: string | null;
  completedAt: string | null;
}

export interface TrainingUsersProgressSummary {
  totalSteps: number;
  totalUsers: number;
  completedUsers: number;
  inProgressUsers: number;
  notStartedUsers: number;
  averagePercentage: number;
}

export interface TrainingUsersProgressReport {
  trainingId: string;
  summary: TrainingUsersProgressSummary;
  users: TrainingUserProgressItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface TrainingUserProgressDetail {
  user: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
  };
  summary: TrainingProgressSummary;
}

interface ApiStepProgress {
  id: string;
  userId: string;
  trainingId: string;
  stepId: string;
  completed: boolean;
  completedAt: string | null;
}

function mapProgress(raw: ApiStepProgress): StepProgress {
  return {
    id: raw.id,
    user_id: raw.userId,
    training_id: raw.trainingId,
    step_id: raw.stepId,
    completed: raw.completed,
    completed_at: raw.completedAt,
  };
}

export const progressService = {
  async getTrainingProgress(trainingId: string): Promise<TrainingProgressSummary> {
    const res = await apiClient.get<{ summary: TrainingProgressSummary }>(
      `/api/v1/trainings/${trainingId}/progress`,
    );
    return res.summary;
  },

  async setStepCompleted(
    trainingId: string,
    stepId: string,
    completed: boolean,
  ): Promise<{ progress: StepProgress; summary: TrainingProgressSummary }> {
    const res = await apiClient.put<{
      progress: ApiStepProgress;
      summary: TrainingProgressSummary;
    }>(`/api/v1/trainings/${trainingId}/steps/${stepId}/progress`, { completed });

    return {
      progress: mapProgress(res.progress),
      summary: res.summary,
    };
  },

  async getTrainingUsersProgress(
    trainingId: string,
    params?: {
      page?: number;
      pageSize?: number;
      search?: string;
      status?: UserProgressStatus | 'all';
      sortBy?: UserProgressSortBy;
    },
  ): Promise<TrainingUsersProgressReport> {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    if (params?.search?.trim()) qs.set('search', params.search.trim());
    if (params?.status) qs.set('status', params.status);
    if (params?.sortBy) qs.set('sortBy', params.sortBy);

    const querySuffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiClient.get<TrainingUsersProgressReport>(
      `/api/v1/trainings/${trainingId}/progress/users${querySuffix}`,
    );
  },

  async getUserProgressDetail(
    trainingId: string,
    userId: string,
  ): Promise<TrainingUserProgressDetail> {
    return apiClient.get<TrainingUserProgressDetail>(
      `/api/v1/trainings/${trainingId}/progress/users/${encodeURIComponent(userId)}`,
    );
  },

  async downloadProgressCsv(trainingId: string): Promise<string> {
    const baseUrl = await getApiBaseUrl();
    const token = getApiAuthToken();
    const res = await fetch(`${baseUrl}/api/v1/trainings/${trainingId}/progress/export`, {
      method: 'GET',
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return res.text();
  },
};
