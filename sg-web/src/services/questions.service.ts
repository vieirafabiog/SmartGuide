import { apiClient } from './apiClient';

export interface StepQuestionItem {
  id: string;
  trainingId: string;
  trainingTitle?: string;
  stepId: string;
  stepTitle?: string;
  userId: string;
  authorName: string;
  authorEmail: string;
  subject: string;
  body: string;
  isPrivate: boolean;
  status: 'pending' | 'answered';
  answer: string | null;
  answeredBy?: string | null;
  answeredByName: string | null;
  answeredAt: string | null;
  createdAt: string;
  canAnswer?: boolean;
  canDelete?: boolean;
}

export interface MyQuestionsResponse {
  pending: StepQuestionItem[];
  answered: StepQuestionItem[];
  toAnswer: StepQuestionItem[];
  counts: {
    pending: number;
    answered: number;
    toAnswer: number;
  };
}

export const questionsService = {
  async listByStep(stepId: string): Promise<{ questions: StepQuestionItem[]; canAnswer: boolean }> {
    return apiClient.get<{ questions: StepQuestionItem[]; canAnswer: boolean }>(
      `/api/v1/steps/${stepId}/questions`,
    );
  },

  async create(
    stepId: string,
    payload: { subject: string; body: string; isPrivate?: boolean },
  ): Promise<{ question: StepQuestionItem }> {
    return apiClient.post<{ question: StepQuestionItem }>(
      `/api/v1/steps/${stepId}/questions`,
      payload,
    );
  },

  async answer(questionId: string, answer: string): Promise<{ question: StepQuestionItem }> {
    return apiClient.patch<{ question: StepQuestionItem }>(
      `/api/v1/questions/${questionId}/answer`,
      { answer },
    );
  },

  async remove(questionId: string): Promise<void> {
    await apiClient.delete(`/api/v1/questions/${questionId}`);
  },

  async listMine(): Promise<MyQuestionsResponse> {
    return apiClient.get<MyQuestionsResponse>('/api/v1/questions/mine');
  },

  async listInbox(params?: {
    status?: 'all' | 'pending' | 'answered';
    search?: string;
    trainingId?: string | null;
  }): Promise<StepQuestionItem[]> {
    const qs = new URLSearchParams();
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.search?.trim()) qs.set('search', params.search.trim());
    if (params?.trainingId) qs.set('trainingId', params.trainingId);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await apiClient.get<{ items: StepQuestionItem[] }>(
      `/api/v1/questions/inbox${suffix}`,
    );
    return res.items;
  },
};
