import { apiClient } from './apiClient';

export type QuizQuestionType = 'multiple_choice' | 'true_false' | 'open_ended';

export interface QuizOption {
  id?: string;
  label: string;
  isCorrect?: boolean;
  optionOrder?: number;
}

export interface QuizQuestion {
  id?: string;
  questionType: QuizQuestionType;
  prompt: string;
  points: number;
  questionOrder?: number;
  options: QuizOption[];
}

export interface QuizData {
  id: string;
  trainingId: string;
  afterStepId?: string | null;
  quizOrder?: number;
  title: string;
  description: string;
  passingScore: number;
  maxAttempts: number | null;
  randomizeQuestions: boolean;
  isRequired: boolean;
  questions: QuizQuestion[];
}

export interface QuizAttempt {
  id: string;
  quizId: string;
  userId: string;
  attemptNumber: number;
  score: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  status: 'graded' | 'pending_review';
  answersJson: Array<{
    questionId: string;
    questionType: string;
    prompt: string;
    maxPoints: number;
    selectedOptionId?: string | null;
    textAnswer?: string | null;
    awardedPoints: number;
    isCorrect: boolean | null;
    feedback?: string;
  }>;
  submittedAt: string;
  reviewedBy?: string | null;
  reviewerName?: string | null;
  reviewedAt?: string | null;
}

export interface HydratedQuiz extends QuizData {
  myAttempts: QuizAttempt[];
  bestScore: number;
  passed: boolean;
  attemptsRemaining: number | null;
}

export interface PendingQuizAttempt extends QuizAttempt {
  quizTitle: string;
  trainingId: string;
  trainingTitle: string;
  passingScore: number;
  userName: string;
  userEmail: string;
}

export interface QuizFetchResponse {
  quiz: QuizData | null;
  myAttempts?: QuizAttempt[];
  bestScore?: number;
  passed?: boolean;
  attemptsRemaining?: number | null;
}

export interface UpsertQuizPayload {
  title: string;
  description?: string;
  passingScore: number;
  maxAttempts?: number | null;
  randomizeQuestions?: boolean;
  isRequired?: boolean;
  afterStepId?: string | null;
  quizOrder?: number;
  questions: QuizQuestion[];
}

export const quizzesService = {
  async listForTraining(trainingId: string, editMode = false): Promise<HydratedQuiz[]> {
    const qs = editMode ? '?mode=edit' : '';
    const res = await apiClient.get<{ quizzes: HydratedQuiz[] }>(
      `/api/v1/trainings/${trainingId}/quizzes${qs}`,
    );
    return res.quizzes ?? [];
  },

  async createForTraining(trainingId: string, payload: UpsertQuizPayload): Promise<HydratedQuiz> {
    const res = await apiClient.post<{ quiz: HydratedQuiz }>(
      `/api/v1/trainings/${trainingId}/quizzes`,
      payload,
    );
    return res.quiz;
  },

  async updateQuiz(quizId: string, payload: UpsertQuizPayload): Promise<HydratedQuiz> {
    const res = await apiClient.put<{ quiz: HydratedQuiz }>(
      `/api/v1/quizzes/${quizId}`,
      payload,
    );
    return res.quiz;
  },

  async deleteQuiz(quizId: string): Promise<void> {
    await apiClient.delete(`/api/v1/quizzes/${quizId}`);
  },

  async submitQuizAttempt(
    quizId: string,
    answers: Array<{ questionId: string; selectedOptionId?: string | null; textAnswer?: string | null }>,
  ) {
    return apiClient.post<{ attempt: QuizAttempt; certificate: any }>(
      `/api/v1/quizzes/${quizId}/attempts`,
      { answers },
    );
  },

  // Legacy single-quiz methods kept for compatibility
  async getForTraining(trainingId: string, editMode = false): Promise<QuizFetchResponse> {
    const qs = editMode ? '?mode=edit' : '';
    return apiClient.get<QuizFetchResponse>(`/api/v1/trainings/${trainingId}/quiz${qs}`);
  },

  async saveForTraining(trainingId: string, payload: UpsertQuizPayload) {
    return apiClient.put(`/api/v1/trainings/${trainingId}/quiz`, payload);
  },

  async deleteForTraining(trainingId: string) {
    await apiClient.delete(`/api/v1/trainings/${trainingId}/quiz`);
  },

  async submitAttempt(
    trainingId: string,
    answers: Array<{ questionId: string; selectedOptionId?: string | null; textAnswer?: string | null }>,
  ) {
    return apiClient.post<{ attempt: QuizAttempt; certificate: any }>(
      `/api/v1/trainings/${trainingId}/quiz/attempts`,
      { answers },
    );
  },

  async listAttempts(params?: {
    status?: 'all' | 'pending_review' | 'graded';
    page?: number;
    pageSize?: number;
    search?: string;
  }): Promise<{
    attempts: PendingQuizAttempt[];
    pagination: { page: number; pageSize: number; total: number; totalPages: number };
  }> {
    const sp = new URLSearchParams();
    if (params?.status) sp.set('status', params.status);
    if (params?.page) sp.set('page', String(params.page));
    if (params?.pageSize) sp.set('pageSize', String(params.pageSize));
    if (params?.search) sp.set('search', params.search);
    const qs = sp.toString();
    return apiClient.get(`/api/v1/quiz-attempts${qs ? `?${qs}` : ''}`);
  },

  async listPendingReviews(): Promise<PendingQuizAttempt[]> {
    const res = await apiClient.get<{ attempts: PendingQuizAttempt[] }>('/api/v1/quiz-attempts/pending');
    return res.attempts;
  },

  async reviewAttempt(
    attemptId: string,
    grades: Array<{ questionId: string; awardedPoints: number; feedback?: string }>,
  ) {
    return apiClient.patch<{ attempt: PendingQuizAttempt; certificate: any }>(
      `/api/v1/quiz-attempts/${attemptId}/review`,
      { grades },
    );
  },
};
