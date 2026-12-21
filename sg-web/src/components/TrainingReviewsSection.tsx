import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../context/ThemeContext';
import type { AppTheme } from '../constants/theme';
import { showAlert, showConfirm } from '../utils/dialog';
import { formatLocalizedDate, translateApiError } from '../i18n/errorMapper';
import { reviewsService } from '../services/reviews.service';
import type { TrainingReview, TrainingReviewsSummary } from '../types/database';

interface TrainingReviewsSectionProps {
  trainingId: string;
  currentUserId: string;
  onSummaryUpdated?: (summary: TrainingReviewsSummary) => void;
}

function StarRow({
  rating,
  size = 18,
  onSelect,
}: {
  rating: number;
  size?: number;
  onSelect?: (value: number) => void;
}) {
  const { theme: colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = star <= Math.round(rating);
        if (onSelect) {
          return (
            <TouchableOpacity key={star} onPress={() => onSelect(star)} activeOpacity={0.7}>
              <Ionicons
                name={star <= rating ? 'star' : 'star-outline'}
                size={size}
                color={star <= rating ? '#F59E0B' : colors.textMuted}
              />
            </TouchableOpacity>
          );
        }
        return (
          <Ionicons
            key={star}
            name={filled ? 'star' : 'star-outline'}
            size={size}
            color={filled ? '#F59E0B' : colors.textMuted}
          />
        );
      })}
    </View>
  );
}

export const TrainingReviewsSection: React.FC<TrainingReviewsSectionProps> = ({
  trainingId,
  currentUserId,
  onSummaryUpdated,
}) => {
  const { t } = useTranslation();
  const { theme: colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [summary, setSummary] = useState<TrainingReviewsSummary>({
    rating_average: 0,
    rating_count: 0,
  });
  const [reviews, setReviews] = useState<TrainingReview[]>([]);
  const [myReview, setMyReview] = useState<TrainingReview | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [ratingInput, setRatingInput] = useState<number>(5);
  const [commentInput, setCommentInput] = useState('');
  const [isPublicInput, setIsPublicInput] = useState(true);

  const onSummaryUpdatedRef = useRef(onSummaryUpdated);
  useEffect(() => {
    onSummaryUpdatedRef.current = onSummaryUpdated;
  }, [onSummaryUpdated]);

  const loadReviews = useCallback(async () => {
    if (!trainingId) return;
    try {
      setLoading(true);
      const data = await reviewsService.getTrainingReviews(trainingId);
      setSummary(data.summary);
      setMyReview(data.myReview);
      setReviews(data.reviews);
      if (data.myReview) {
        setRatingInput(data.myReview.rating);
        setCommentInput(data.myReview.comment);
        setIsPublicInput(data.myReview.is_public);
      }
      onSummaryUpdatedRef.current?.(data.summary);
    } catch {
      // Non-fatal in offline/preview scenarios
    } finally {
      setLoading(false);
    }
  }, [trainingId]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadReviews();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadReviews]);

  const handleSaveReview = async () => {
    if (saving || ratingInput < 1 || ratingInput > 5) return;
    try {
      setSaving(true);
      const res = await reviewsService.saveMyReview(trainingId, {
        rating: ratingInput,
        comment: commentInput,
        isPublic: isPublicInput,
      });
      setSummary(res.summary);
      setMyReview(res.review);
      setReviews(res.reviews);
      onSummaryUpdated?.(res.summary);
      showAlert(t('common.success'), t('training.reviews.savedSuccess'));
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err, 'errors.unknownError'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMyReview = () => {
    if (saving) return;
    showConfirm(t('common.delete'), t('training.reviews.deleteConfirm'), async () => {
      try {
        setSaving(true);
        const res = await reviewsService.deleteMyReview(trainingId);
        setSummary(res.summary);
        setMyReview(null);
        setReviews(res.reviews);
        setRatingInput(5);
        setCommentInput('');
        setIsPublicInput(true);
        onSummaryUpdated?.(res.summary);
      } catch (err) {
        showAlert(t('common.error'), translateApiError(err, 'errors.unknownError'));
      } finally {
        setSaving(false);
      }
    });
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.sectionHeading}>{t('training.reviews.title')}</Text>
        <View style={styles.summaryPill}>
          <Ionicons name="star" size={16} color="#F59E0B" />
          <Text style={styles.summaryScore}>
            {summary.rating_count > 0 ? summary.rating_average.toFixed(1) : '—'}
          </Text>
          <Text style={styles.summaryCount}>
            ({t('training.reviews.countLabel', { count: summary.rating_count })})
          </Text>
        </View>
      </View>

      {/* Formulário da Minha Avaliação */}
      <View style={styles.formCard}>
        <Text style={styles.formTitle}>
          {myReview ? t('training.reviews.editMyReview') : t('training.reviews.rateTitle')}
        </Text>

        <View style={styles.starsPickerRow}>
          <StarRow rating={ratingInput} size={26} onSelect={setRatingInput} />
          <Text style={styles.starsValueText}>{ratingInput} / 5</Text>
        </View>

        <TextInput
          style={styles.commentInput}
          multiline
          placeholder={t('training.reviews.commentPlaceholder')}
          placeholderTextColor={colors.textMuted}
          value={commentInput}
          onChangeText={setCommentInput}
        />

        <View style={styles.formFooter}>
          <View style={styles.visibilityWrap}>
            <Switch
              value={!isPublicInput}
              onValueChange={(onlyOwners) => setIsPublicInput(!onlyOwners)}
              trackColor={{ false: colors.border, true: colors.primary }}
            />
            <Text style={styles.visibilityText}>
              {!isPublicInput
                ? t('training.reviews.visibilityPrivate')
                : t('training.reviews.visibilityPublic')}
            </Text>
          </View>

          <View style={styles.formButtons}>
            {myReview && (
              <TouchableOpacity
                style={styles.deleteBtn}
                onPress={() => void handleDeleteMyReview()}
                disabled={saving}
              >
                <Text style={styles.deleteBtnText}>{t('common.delete')}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.saveBtn}
              onPress={() => void handleSaveReview()}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator size="small" color={colors.textInverse} />
              ) : (
                <Text style={styles.saveBtnText}>
                  {myReview ? t('common.save') : t('training.reviews.submit')}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Lista de Avaliações Visíveis */}
      {loading ? (
        <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: 10 }} />
      ) : reviews.length === 0 ? (
        <Text style={styles.emptyText}>{t('training.reviews.empty')}</Text>
      ) : (
        <View style={styles.reviewList}>
          {reviews.map((rev) => (
            <View key={rev.id} style={styles.reviewCard}>
              <View style={styles.reviewTopRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.authorName}>
                    {rev.author.name}
                    {rev.user_id === currentUserId ? ` (${t('training.reviews.you')})` : ''}
                  </Text>
                  <Text style={styles.dateText}>{formatLocalizedDate(rev.updated_at)}</Text>
                </View>

                <View style={styles.reviewRightMeta}>
                  {!rev.is_public && (
                    <View style={styles.privateBadge}>
                      <Ionicons name="eye-off-outline" size={12} color={colors.warnText} />
                      <Text style={styles.privateBadgeText}>
                        {t('training.comments.privateBadge')}
                      </Text>
                    </View>
                  )}
                  <StarRow rating={rev.rating} size={14} />
                </View>
              </View>

              {Boolean(rev.comment) && <Text style={styles.reviewComment}>{rev.comment}</Text>}
            </View>
          ))}
        </View>
      )}
    </View>
  );
};

const createStyles = (colors: AppTheme) => StyleSheet.create({
  container: {
    marginTop: 22,
    paddingTop: 18,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  sectionHeading: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.text,
  },
  summaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.warnBg,
    borderWidth: 1,
    borderColor: colors.warnBorder,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 16,
  },
  summaryScore: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.warnText,
  },
  summaryCount: {
    fontSize: 12,
    color: colors.warnText,
    fontWeight: '600',
  },
  formCard: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 8,
    padding: 14,
    gap: 10,
  },
  formTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  starsPickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  starsValueText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  commentInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    padding: 10,
    minHeight: 74,
    fontSize: 14,
    color: colors.text,
    textAlignVertical: 'top',
  },
  formFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  visibilityWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  visibilityText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  formButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  deleteBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    backgroundColor: colors.dangerBg,
  },
  deleteBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.danger,
  },
  saveBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 5,
  },
  saveBtnText: {
    color: colors.textInverse,
    fontSize: 13,
    fontWeight: '700',
  },
  emptyText: {
    fontSize: 13,
    color: colors.textSecondary,
    fontStyle: 'italic',
  },
  reviewList: {
    gap: 10,
  },
  reviewCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 8,
    padding: 12,
    gap: 6,
  },
  reviewTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  authorName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  dateText: {
    fontSize: 11,
    color: colors.textMuted,
  },
  reviewRightMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  privateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.warnBg,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  privateBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.warnText,
  },
  reviewComment: {
    fontSize: 14,
    color: colors.text,
    lineHeight: 20,
  },
});
