import type { Category, PermissionLevel, Training, TrainingLevel, TrainingStatus } from '@/types/database';
import { apiClient } from './apiClient';

interface ApiTrainingCategory {
  id: string;
  name: string;
  color: string;
  icon: string | null;
}

interface ApiTraining {
  id: string;
  title: string;
  description: string;
  coverUrl: string | null;
  status: TrainingStatus;
  isPublic: boolean;
  allowComments?: boolean;
  certificateEnabled?: boolean;
  certificateTemplateId?: string | null;
  estimatedMinutes?: number | null;
  level?: TrainingLevel;
  tags?: string[];
  version?: number;
  validityDays?: number | null;
  requireAcknowledgement?: boolean;
  ratingAverage?: number;
  ratingCount?: number;
  createdBy: string;
  creatorName?: string | null;
  categories?: ApiTrainingCategory[];
  stepCount?: number;
  completedSteps?: number;
  userProgress?: number;
  permissionLevel?: PermissionLevel | null;
  createdAt: string;
  updatedAt: string;
}

export interface TrainingsListParams {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: TrainingStatus;
  level?: TrainingLevel;
  categoryId?: string;
  isPublic?: boolean;
}

export interface TrainingsListResponse {
  trainings: Training[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

function mapCategory(raw: ApiTrainingCategory): Category {
  return {
    id: raw.id,
    name: raw.name,
    color: raw.color,
    icon: raw.icon,
  };
}

function mapTraining(raw: ApiTraining): Training {
  return {
    id: raw.id,
    title: raw.title,
    description: raw.description,
    cover_url: raw.coverUrl,
    status: raw.status,
    is_public: raw.isPublic,
    allow_comments: raw.allowComments ?? true,
    certificate_enabled: raw.certificateEnabled ?? true,
    certificate_template_id: raw.certificateTemplateId ?? null,
    estimated_minutes: raw.estimatedMinutes ?? null,
    level: raw.level ?? 'beginner',
    tags: raw.tags ?? [],
    version: raw.version ?? 1,
    validity_days: raw.validityDays ?? null,
    require_acknowledgement: raw.requireAcknowledgement ?? false,
    rating_average: raw.ratingAverage ?? 0,
    rating_count: raw.ratingCount ?? 0,
    created_by: raw.createdBy,
    creator_name: raw.creatorName ?? null,
    created_at: raw.createdAt,
    updated_at: raw.updatedAt,
    categories: raw.categories ? raw.categories.map(mapCategory) : [],
    total_steps: raw.stepCount ?? 0,
    user_progress: raw.userProgress ?? 0,
    permission_level: raw.permissionLevel ?? null,
  };
}

export const trainingsService = {
  async getTrainings(params?: TrainingsListParams): Promise<Training[]> {
    const result = await this.listTrainingsPaginated(params);
    return result.trainings;
  },

  async listTrainingsPaginated(
    params?: TrainingsListParams,
  ): Promise<TrainingsListResponse> {
    const query = new URLSearchParams();
    if (params?.page) query.set('page', String(params.page));
    if (params?.pageSize) query.set('pageSize', String(params.pageSize));
    if (params?.search?.trim()) query.set('search', params.search.trim());
    if (params?.status) query.set('status', params.status);
    if (params?.level) query.set('level', params.level);
    if (params?.categoryId) query.set('categoryId', params.categoryId);
    if (params?.isPublic !== undefined) {
      query.set('isPublic', String(params.isPublic));
    }

    const qs = query.toString();
    const res = await apiClient.get<{
      trainings: ApiTraining[];
      pagination: TrainingsListResponse['pagination'];
    }>(`/api/v1/trainings${qs ? `?${qs}` : ''}`);

    return {
      trainings: (res.trainings ?? []).map(mapTraining),
      pagination: res.pagination,
    };
  },

  async getTrainingById(id: string): Promise<Training> {
    const res = await apiClient.get<{ training: ApiTraining }>(
      `/api/v1/trainings/${id}`,
    );
    return mapTraining(res.training);
  },

  async createTraining(input: {
    title: string;
    description?: string;
    coverUrl?: string | null;
    status?: TrainingStatus;
    isPublic?: boolean;
    allowComments?: boolean;
    certificateEnabled?: boolean;
    certificateTemplateId?: string | null;
    estimatedMinutes?: number | null;
    level?: TrainingLevel;
    tags?: string[];
    validityDays?: number | null;
    requireAcknowledgement?: boolean;
    categoryIds?: string[];
  }): Promise<Training> {
    const res = await apiClient.post<{ training: ApiTraining }>('/api/v1/trainings', {
      title: input.title.trim(),
      description: input.description ?? '',
      coverUrl: input.coverUrl ?? null,
      status: input.status ?? 'draft',
      isPublic: input.isPublic ?? true,
      allowComments: input.allowComments ?? true,
      certificateEnabled: input.certificateEnabled ?? true,
      certificateTemplateId: input.certificateTemplateId ?? null,
      estimatedMinutes: input.estimatedMinutes ?? null,
      level: input.level ?? 'beginner',
      tags: input.tags ?? [],
      validityDays: input.validityDays ?? null,
      requireAcknowledgement: input.requireAcknowledgement ?? false,
      categoryIds: input.categoryIds ?? [],
    });
    return mapTraining(res.training);
  },

  async updateTraining(
    id: string,
    input: Partial<{
      title: string;
      description: string;
      coverUrl: string | null;
      status: TrainingStatus;
      isPublic: boolean;
      allowComments: boolean;
      certificateEnabled: boolean;
      certificateTemplateId: string | null;
      estimatedMinutes: number | null;
      level: TrainingLevel;
      tags: string[];
      validityDays: number | null;
      requireAcknowledgement: boolean;
      categoryIds: string[];
    }>,
  ): Promise<Training> {
    const res = await apiClient.patch<{ training: ApiTraining }>(
      `/api/v1/trainings/${id}`,
      input,
    );
    return mapTraining(res.training);
  },

  async deleteTraining(id: string): Promise<void> {
    await apiClient.delete(`/api/v1/trainings/${id}`);
  },
};
