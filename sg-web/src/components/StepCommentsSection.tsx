import React, { useCallback, useEffect, useState , useMemo } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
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
import { commentsService } from '../services/comments.service';
import type { StepComment } from '../types/database';

interface StepCommentsSectionProps {
  trainingId: string;
  stepId: string;
  allowComments: boolean;
  currentUserId: string;
  canModerate: boolean;
}

export const StepCommentsSection: React.FC<StepCommentsSectionProps> = ({
  trainingId,
  stepId,
  allowComments,
  currentUserId,
  canModerate,
}) => {
  const { theme: colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { t } = useTranslation();

  const [comments, setComments] = useState<StepComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [newContent, setNewContent] = useState('');
  const [newIsPrivate, setNewIsPrivate] = useState(false);

  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyContent, setReplyContent] = useState('');
  const [replyIsPrivate, setReplyIsPrivate] = useState(false);

  const loadComments = useCallback(async () => {
    if (!trainingId || !stepId) return;
    try {
      setLoading(true);
      const res = await commentsService.getStepComments(trainingId, stepId);
      setComments(res.comments);
    } catch {
      setComments([]);
    } finally {
      setLoading(false);
    }
  }, [trainingId, stepId]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadComments();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadComments]);

  const handleSubmitComment = async () => {
    const trimmed = newContent.trim();
    if (!trimmed || submitting) return;
    try {
      setSubmitting(true);
      await commentsService.createStepComment(trainingId, stepId, {
        content: trimmed,
        isPrivate: newIsPrivate,
      });
      setNewContent('');
      setNewIsPrivate(false);
      await loadComments();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err, 'errors.unknownError'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitReply = async (parent: StepComment) => {
    const trimmed = replyContent.trim();
    if (!trimmed || submitting) return;
    try {
      setSubmitting(true);
      await commentsService.createStepComment(trainingId, stepId, {
        content: trimmed,
        parentId: parent.id,
        isPrivate: parent.is_private ? true : replyIsPrivate,
      });
      setReplyingToId(null);
      setReplyContent('');
      setReplyIsPrivate(false);
      await loadComments();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err, 'errors.unknownError'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteComment = (commentId: string) => {
    showConfirm(t('common.delete'), t('training.comments.deleteConfirm'), async () => {
      try {
        await commentsService.deleteComment(commentId);
        await loadComments();
      } catch (err) {
        showAlert(t('common.error'), translateApiError(err, 'errors.unknownError'));
      }
    });
  };

  const totalCount = comments.reduce((acc, c) => acc + 1 + (c.replies?.length || 0), 0);

  return (
    <View style={styles.sectionCard}>
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Ionicons name="chatbubbles-outline" size={20} color={colors.primaryHover} />
          <Text style={styles.sectionTitle}>
            {t('training.comments.title')} ({totalCount})
          </Text>
        </View>
      </View>

      {!allowComments ? (
        <View style={styles.disabledBanner}>
          <Ionicons name="lock-closed-outline" size={16} color={colors.textSecondary} />
          <Text style={styles.disabledText}>{t('training.comments.disabledNotice')}</Text>
        </View>
      ) : (
        <View style={styles.composerBox}>
          <TextInput
            style={styles.composerInput}
            multiline
            placeholder={t('training.comments.placeholder')}
            placeholderTextColor={colors.textMuted}
            value={newContent}
            onChangeText={setNewContent}
          />
          <View style={styles.composerFooter}>
            <View style={styles.visibilitySwitchWrap}>
              <Switch
                value={newIsPrivate}
                onValueChange={setNewIsPrivate}
                trackColor={{ false: colors.border, true: colors.primary }}
              />
              <Text style={styles.visibilityLabel}>
                {newIsPrivate
                  ? t('training.comments.visibilityPrivate')
                  : t('training.comments.visibilityPublic')}
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.sendBtn, (!newContent.trim() || submitting) && styles.sendBtnDisabled]}
              onPress={() => void handleSubmitComment()}
              disabled={!newContent.trim() || submitting}
            >
              {submitting ? (
                <ActivityIndicator size="small" color={colors.textInverse} />
              ) : (
                <Text style={styles.sendBtnText}>{t('training.comments.send')}</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      )}

      {loading ? (
        <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: 12 }} />
      ) : comments.length === 0 ? (
        <Text style={styles.emptyText}>{t('training.comments.empty')}</Text>
      ) : (
        <View style={styles.threadList}>
          {comments.map((comment) => {
            const canDeleteRoot = canModerate || comment.user_id === currentUserId;
            return (
              <View key={comment.id} style={styles.commentCard}>
                <View style={styles.commentTopRow}>
                  <View style={styles.authorBlock}>
                    <Text style={styles.authorName}>{comment.author.name}</Text>
                    <Text style={styles.dateText}>{formatLocalizedDate(comment.created_at)}</Text>
                  </View>

                  <View style={styles.commentActionsRow}>
                    {comment.is_private && (
                      <View style={styles.privateBadge}>
                        <Ionicons name="eye-off-outline" size={12} color={colors.warnText} />
                        <Text style={styles.privateBadgeText}>
                          {t('training.comments.privateBadge')}
                        </Text>
                      </View>
                    )}
                    {allowComments && (
                      <TouchableOpacity
                        style={styles.replyLinkBtn}
                        onPress={() => {
                          setReplyingToId((prev) => (prev === comment.id ? null : comment.id));
                          setReplyContent('');
                          setReplyIsPrivate(comment.is_private);
                        }}
                      >
                        <Text style={styles.replyLinkText}>{t('training.comments.reply')}</Text>
                      </TouchableOpacity>
                    )}
                    {canDeleteRoot && (
                      <TouchableOpacity onPress={() => handleDeleteComment(comment.id)}>
                        <Ionicons name="trash-outline" size={15} color={colors.danger} />
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                <Text style={styles.commentBody}>{comment.content}</Text>

                {/* Respostas */}
                {(comment.replies || []).length > 0 && (
                  <View style={styles.repliesWrap}>
                    {(comment.replies || []).map((reply) => {
                      const canDeleteReply = canModerate || reply.user_id === currentUserId;
                      return (
                        <View key={reply.id} style={styles.replyCard}>
                          <View style={styles.commentTopRow}>
                            <View style={styles.authorBlock}>
                              <Text style={styles.authorName}>{reply.author.name}</Text>
                              <Text style={styles.dateText}>
                                {formatLocalizedDate(reply.created_at)}
                              </Text>
                            </View>
                            <View style={styles.commentActionsRow}>
                              {reply.is_private && (
                                <View style={styles.privateBadge}>
                                  <Ionicons name="eye-off-outline" size={11} color={colors.warnText} />
                                  <Text style={styles.privateBadgeText}>
                                    {t('training.comments.privateBadge')}
                                  </Text>
                                </View>
                              )}
                              {canDeleteReply && (
                                <TouchableOpacity onPress={() => handleDeleteComment(reply.id)}>
                                  <Ionicons name="trash-outline" size={14} color={colors.danger} />
                                </TouchableOpacity>
                              )}
                            </View>
                          </View>
                          <Text style={styles.commentBody}>{reply.content}</Text>
                        </View>
                      );
                    })}
                  </View>
                )}

                {/* Formulário de Resposta */}
                {replyingToId === comment.id && allowComments && (
                  <View style={styles.replyComposer}>
                    <TextInput
                      style={styles.composerInput}
                      multiline
                      placeholder={t('training.comments.replyPlaceholder')}
                      placeholderTextColor={colors.textMuted}
                      value={replyContent}
                      onChangeText={setReplyContent}
                    />
                    <View style={styles.composerFooter}>
                      {!comment.is_private ? (
                        <View style={styles.visibilitySwitchWrap}>
                          <Switch
                            value={replyIsPrivate}
                            onValueChange={setReplyIsPrivate}
                            trackColor={{ false: colors.border, true: colors.primary }}
                          />
                          <Text style={styles.visibilityLabel}>
                            {replyIsPrivate
                              ? t('training.comments.visibilityPrivate')
                              : t('training.comments.visibilityPublic')}
                          </Text>
                        </View>
                      ) : (
                        <Text style={styles.visibilityLabel}>
                          {t('training.comments.privateReplyHint')}
                        </Text>
                      )}
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TouchableOpacity
                          style={styles.cancelReplyBtn}
                          onPress={() => setReplyingToId(null)}
                        >
                          <Text style={styles.cancelReplyText}>{t('common.cancel')}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[
                            styles.sendBtn,
                            (!replyContent.trim() || submitting) && styles.sendBtnDisabled,
                          ]}
                          onPress={() => void handleSubmitReply(comment)}
                          disabled={!replyContent.trim() || submitting}
                        >
                          <Text style={styles.sendBtnText}>{t('training.comments.sendReply')}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
};

const createStyles = (colors: AppTheme) => StyleSheet.create({
  sectionCard: {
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
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  disabledBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 6,
    padding: 12,
  },
  disabledText: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  composerBox: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 8,
    padding: 12,
    gap: 10,
  },
  composerInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    padding: 10,
    minHeight: 72,
    fontSize: 14,
    color: colors.text,
    textAlignVertical: 'top',
  },
  composerFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  visibilitySwitchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  visibilityLabel: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  sendBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 5,
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
  sendBtnText: {
    color: colors.textInverse,
    fontSize: 13,
    fontWeight: '700',
  },
  emptyText: {
    fontSize: 13,
    color: colors.textSecondary,
    fontStyle: 'italic',
  },
  threadList: {
    gap: 12,
  },
  commentCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 8,
    padding: 12,
    gap: 8,
  },
  commentTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  authorBlock: {
    flexDirection: 'row',
    alignItems: 'center',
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
  commentActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
  replyLinkBtn: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  replyLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryHover,
  },
  commentBody: {
    fontSize: 14,
    color: colors.text,
    lineHeight: 20,
  },
  repliesWrap: {
    marginTop: 6,
    paddingLeft: 12,
    borderLeftWidth: 2,
    borderLeftColor: colors.borderLight,
    gap: 8,
  },
  replyCard: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: 6,
    padding: 10,
    gap: 6,
  },
  replyComposer: {
    marginTop: 8,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: 6,
    padding: 10,
    gap: 8,
  },
  cancelReplyBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  cancelReplyText: {
    fontSize: 13,
    color: colors.textSecondary,
    fontWeight: '600',
  },
});
