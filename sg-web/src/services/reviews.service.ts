import type { TrainingReview, TrainingReviewsSummary } from '@/types/database';
import { apiClient } from './apiClient';

interface ApiTrainingReview {
  id: string;
  trainingId: string;
  userId: string;
  rating: number;
  comment: string;
  isPublic: boolean;
  createdAt: string;
  updatedAt: string;
  author: {
    id: string;
    name: string;
    image?: string | null;
  };
}

interface ApiReviewsSummary {
  ratingAverage: number;
  ratingCount: number;
}

function mapReview(raw: ApiTrainingReview): TrainingReview {
  return {
    id: raw.id,
    training_id: raw.trainingId,
    user_id: raw.userId,
    rating: raw.rating,
    comment: raw.comment,
    is_public: raw.isPublic,
    created_at: raw.createdAt,
    updated_at: raw.updatedAt,
    author: {
      id: raw.author.id,
      name: raw.author.name,
      image: raw.author.image ?? null,
    },
  };
}

function mapSummary(raw?: ApiReviewsSummary): TrainingReviewsSummary {
  return {
    rating_average: raw?.ratingAverage ?? 0,
    rating_count: raw?.ratingCount ?? 0,
  };
}

export const reviewsService = {
  async getTrainingReviews(trainingId: string): Promise<{
    summary: TrainingReviewsSummary;
    myReview: TrainingReview | null;
    reviews: TrainingReview[];
  }> {
    const res = await apiClient.get<{
      summary: ApiReviewsSummary;
      myReview: ApiTrainingReview | null;
      reviews: ApiTrainingReview[];
    }>(`/api/v1/trainings/${trainingId}/reviews`);
    return {
      summary: mapSummary(res.summary),
      myReview: res.myReview ? mapReview(res.myReview) : null,
      reviews: (res.reviews ?? []).map(mapReview),
    };
  },

  async saveMyReview(
    trainingId: string,
    input: { rating: number; comment?: string; isPublic?: boolean },
  ): Promise<{
    review: TrainingReview;
    summary: TrainingReviewsSummary;
    reviews: TrainingReview[];
  }> {
    const res = await apiClient.put<{
      review: ApiTrainingReview;
      summary: ApiReviewsSummary;
      reviews: ApiTrainingReview[];
    }>(`/api/v1/trainings/${trainingId}/reviews/me`, {
      rating: input.rating,
      comment: input.comment?.trim() ?? '',
      isPublic: input.isPublic ?? true,
    });
    return {
      review: mapReview(res.review),
      summary: mapSummary(res.summary),
      reviews: (res.reviews ?? []).map(mapReview),
    };
  },

  async deleteMyReview(trainingId: string): Promise<{
    summary: TrainingReviewsSummary;
    reviews: TrainingReview[];
  }> {
    const res = await apiClient.delete<{
      deleted: boolean;
      summary: ApiReviewsSummary;
      reviews: ApiTrainingReview[];
    }>(`/api/v1/trainings/${trainingId}/reviews/me`);
    return {
      summary: mapSummary(res.summary),
      reviews: (res.reviews ?? []).map(mapReview),
    };
  },
};
