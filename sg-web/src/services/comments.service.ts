import type { StepComment } from '@/types/database';
import { apiClient } from './apiClient';

interface ApiStepCommentAuthor {
  id: string;
  name: string;
  image?: string | null;
}

interface ApiStepComment {
  id: string;
  trainingId: string;
  stepId: string;
  userId: string;
  parentId: string | null;
  content: string;
  isPrivate: boolean;
  createdAt: string;
  updatedAt: string;
  author: ApiStepCommentAuthor;
  replies?: ApiStepComment[];
}

function mapComment(raw: ApiStepComment): StepComment {
  return {
    id: raw.id,
    training_id: raw.trainingId,
    step_id: raw.stepId,
    user_id: raw.userId,
    parent_id: raw.parentId,
    content: raw.content,
    is_private: raw.isPrivate,
    created_at: raw.createdAt,
    updated_at: raw.updatedAt,
    author: {
      id: raw.author.id,
      name: raw.author.name,
      image: raw.author.image ?? null,
    },
    replies: raw.replies ? raw.replies.map(mapComment) : [],
  };
}

export const commentsService = {
  async getStepComments(
    trainingId: string,
    stepId: string,
  ): Promise<{ allowComments: boolean; comments: StepComment[] }> {
    const res = await apiClient.get<{
      allowComments: boolean;
      comments: ApiStepComment[];
    }>(`/api/v1/trainings/${trainingId}/steps/${stepId}/comments`);
    return {
      allowComments: res.allowComments ?? true,
      comments: (res.comments ?? []).map(mapComment),
    };
  },

  async createStepComment(
    trainingId: string,
    stepId: string,
    input: { content: string; parentId?: string | null; isPrivate?: boolean },
  ): Promise<StepComment> {
    const res = await apiClient.post<{ comment: ApiStepComment }>(
      `/api/v1/trainings/${trainingId}/steps/${stepId}/comments`,
      {
        content: input.content.trim(),
        parentId: input.parentId ?? null,
        isPrivate: input.isPrivate ?? false,
      },
    );
    return mapComment(res.comment);
  },

  async deleteComment(commentId: string): Promise<void> {
    await apiClient.delete(`/api/v1/comments/${commentId}`);
  },
};
