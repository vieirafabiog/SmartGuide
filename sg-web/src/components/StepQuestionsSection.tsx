import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../context/ThemeContext';
import { formatLocalizedDate, translateApiError } from '../i18n/errorMapper';
import { questionsService, type StepQuestionItem } from '../services/questions.service';
import { showAlert, showConfirm } from '../utils/dialog';
import { CoreButton, CoreInput, StatusPill, SurfaceCard } from './ui/CoreUI';

interface StepQuestionsSectionProps {
  stepId: string;
}

export const StepQuestionsSection: React.FC<StepQuestionsSectionProps> = ({ stepId }) => {
  const { theme } = useTheme();
  const { t } = useTranslation();

  const [questions, setQuestions] = useState<StepQuestionItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [composerOpen, setComposerOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [answeringId, setAnsweringId] = useState<string | null>(null);
  const [answerDraft, setAnswerDraft] = useState('');
  const [savingAnswer, setSavingAnswer] = useState(false);

  const loadQuestions = useCallback(async () => {
    if (!stepId) return;
    setLoading(true);
    try {
      const res = await questionsService.listByStep(stepId);
      setQuestions(res.questions);
    } catch (err) {
      setQuestions([]);
      showAlert(t('common.error'), translateApiError(err, 'errors.unknownError'));
    } finally {
      setLoading(false);
    }
  }, [stepId]);

  useEffect(() => {
    setComposerOpen(false);
    setAnsweringId(null);
    setAnswerDraft('');
    void loadQuestions();
  }, [loadQuestions]);

  const handleSubmitQuestion = async () => {
    const cleanSubject = subject.trim();
    const cleanBody = body.trim();
    if (cleanSubject.length < 2 || cleanBody.length < 2 || submitting) return;

    setSubmitting(true);
    try {
      await questionsService.create(stepId, {
        subject: cleanSubject,
        body: cleanBody,
        isPrivate,
      });
      setSubject('');
      setBody('');
      setIsPrivate(false);
      setComposerOpen(false);
      showAlert(t('common.success'), t('questions.createdSuccess'));
      await loadQuestions();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err, 'errors.unknownError'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveAnswer = async (questionId: string) => {
    const cleanAnswer = answerDraft.trim();
    if (!cleanAnswer || savingAnswer) return;

    setSavingAnswer(true);
    try {
      await questionsService.answer(questionId, cleanAnswer);
      setAnsweringId(null);
      setAnswerDraft('');
      showAlert(t('common.success'), t('questions.answeredSuccess'));
      await loadQuestions();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err, 'errors.unknownError'));
    } finally {
      setSavingAnswer(false);
    }
  };

  const handleDelete = (questionId: string) => {
    showConfirm(t('common.delete'), t('questions.deleteConfirm'), async () => {
      try {
        await questionsService.remove(questionId);
        await loadQuestions();
      } catch (err) {
        showAlert(t('common.error'), translateApiError(err, 'errors.unknownError'));
      }
    });
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Ionicons name="help-circle-outline" size={20} color={theme.primary} />
          <View>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              {t('questions.stepTitle')} ({questions.length})
            </Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              {t('questions.stepSubtitle')}
            </Text>
          </View>
        </View>

        <CoreButton
          label={composerOpen ? t('common.cancel') : t('questions.newQuestionBtn')}
          icon={composerOpen ? 'close-outline' : 'add'}
          size="sm"
          variant={composerOpen ? 'default' : 'primary'}
          onPress={() => setComposerOpen((prev) => !prev)}
        />
      </View>

      {composerOpen ? (
        <SurfaceCard style={styles.composerCard}>
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
              {t('questions.subjectLabel')}
            </Text>
            <CoreInput
              value={subject}
              onChangeText={setSubject}
              placeholder={t('questions.subjectPlaceholder')}
            />
          </View>
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
              {t('questions.bodyLabel')}
            </Text>
            <CoreInput
              value={body}
              onChangeText={setBody}
              placeholder={t('questions.bodyPlaceholder')}
              multiline
            />
          </View>
          <View style={styles.composerFooter}>
            <View style={styles.switchRow}>
              <Switch
                value={isPrivate}
                onValueChange={setIsPrivate}
                trackColor={{ false: theme.borderDefault, true: theme.primary }}
              />
              <Text style={[styles.switchLabel, { color: theme.textSecondary }]}>
                {isPrivate ? t('questions.privateLabel') : t('questions.publicLabel')}
              </Text>
            </View>
            <View style={styles.composerActions}>
              <CoreButton
                label={t('common.cancel')}
                size="sm"
                variant="default"
                onPress={() => setComposerOpen(false)}
              />
              <CoreButton
                label={submitting ? t('common.saving') : t('questions.submitBtn')}
                icon="send-outline"
                size="sm"
                variant="primary"
                disabled={submitting || subject.trim().length < 2 || body.trim().length < 2}
                onPress={() => void handleSubmitQuestion()}
              />
            </View>
          </View>
        </SurfaceCard>
      ) : null}

      {loading ? (
        <ActivityIndicator size="small" color={theme.primary} style={{ marginVertical: 14 }} />
      ) : questions.length === 0 ? (
        <SurfaceCard style={styles.emptyCard}>
          <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
            {t('questions.emptyTitle')}
          </Text>
          <Text style={[styles.emptyHint, { color: theme.textMuted }]}>
            {t('questions.emptyHint')}
          </Text>
        </SurfaceCard>
      ) : (
        <View style={styles.list}>
          {questions.map((q) => (
            <SurfaceCard key={q.id} style={styles.questionCard}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.subjectText, { color: theme.textPrimary }]}>
                    {q.subject}
                  </Text>
                  <Text style={[styles.metaText, { color: theme.textMuted }]}>
                    {q.authorName} · {formatLocalizedDate(q.createdAt)}
                  </Text>
                </View>
                <View style={styles.badgesRow}>
                  {q.isPrivate ? (
                    <StatusPill label={t('questions.privateBadge')} tone="neutral" />
                  ) : null}
                  <StatusPill
                    label={
                      q.status === 'answered'
                        ? t('questions.statusAnswered')
                        : t('questions.statusPending')
                    }
                    tone={q.status === 'answered' ? 'ok' : 'warn'}
                  />
                </View>
              </View>

              <Text style={[styles.bodyText, { color: theme.textSecondary }]}>{q.body}</Text>

              {q.answer ? (
                <View
                  style={[
                    styles.answerBox,
                    {
                      backgroundColor: theme.bgElevated,
                      borderLeftColor: theme.primary,
                      borderColor: theme.borderSubtle,
                    },
                  ]}
                >
                  <View style={styles.answerHeader}>
                    <Text style={[styles.answerLabel, { color: theme.primary }]}>
                      {t('questions.officialAnswer')}
                    </Text>
                    <Text style={[styles.metaText, { color: theme.textMuted }]}>
                      {q.answeredByName ?? ''}
                      {q.answeredAt ? ` · ${formatLocalizedDate(q.answeredAt)}` : ''}
                    </Text>
                  </View>
                  <Text style={[styles.bodyText, { color: theme.textPrimary }]}>{q.answer}</Text>
                </View>
              ) : null}

              {answeringId === q.id ? (
                <View style={{ gap: 8, marginTop: 4 }}>
                  <CoreInput
                    value={answerDraft}
                    onChangeText={setAnswerDraft}
                    placeholder={t('questions.answerPlaceholder')}
                    multiline
                  />
                  <View style={styles.composerActions}>
                    <CoreButton
                      label={t('common.cancel')}
                      size="sm"
                      variant="default"
                      onPress={() => {
                        setAnsweringId(null);
                        setAnswerDraft('');
                      }}
                    />
                    <CoreButton
                      label={savingAnswer ? t('common.saving') : t('questions.sendAnswerBtn')}
                      icon="send-outline"
                      size="sm"
                      variant="primary"
                      disabled={savingAnswer || !answerDraft.trim()}
                      onPress={() => void handleSaveAnswer(q.id)}
                    />
                  </View>
                </View>
              ) : (
                <View style={styles.cardFooter}>
                  {q.canAnswer ? (
                    <CoreButton
                      label={
                        q.status === 'answered'
                          ? t('questions.editAnswerAction')
                          : t('questions.answerAction')
                      }
                      icon="return-down-forward-outline"
                      size="sm"
                      variant="tonal"
                      onPress={() => {
                        setAnsweringId(q.id);
                        setAnswerDraft(q.answer ?? '');
                      }}
                    />
                  ) : (
                    <View />
                  )}

                  {q.canDelete ? (
                    <CoreButton
                      label={t('common.delete')}
                      icon="trash-outline"
                      size="sm"
                      variant="ghost"
                      onPress={() => handleDelete(q.id)}
                    />
                  ) : null}
                </View>
              )}
            </SurfaceCard>
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 200,
  },
  title: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12.5,
  },
  composerCard: {
    gap: 10,
  },
  fieldGroup: {
    gap: 4,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  composerFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  switchLabel: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  composerActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: 22,
    gap: 4,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  emptyHint: {
    fontSize: 12.5,
    textAlign: 'center',
  },
  list: {
    gap: 10,
  },
  questionCard: {
    gap: 10,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  subjectText: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  metaText: {
    fontSize: 12,
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bodyText: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  answerBox: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 6,
    padding: 10,
    gap: 4,
  },
  answerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  answerLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
});
