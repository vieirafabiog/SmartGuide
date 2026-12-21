import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../context/ThemeContext';
import { translateApiError } from '../i18n/errorMapper';
import { quizzesService, type HydratedQuiz } from '../services/quizzes.service';
import { showAlert } from '../utils/dialog';
import { CoreButton, CoreInput, StatusPill, SurfaceCard } from './ui/CoreUI';

interface QuizPlayerProps {
  trainingId: string;
  quiz?: HydratedQuiz;
  onAttemptCompleted?: () => void;
}

export function QuizPlayer({ trainingId, quiz: propQuiz, onAttemptCompleted }: QuizPlayerProps) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();

  const [loading, setLoading] = useState(!propQuiz);
  const [submitting, setSubmitting] = useState(false);
  const [quizzes, setQuizzes] = useState<HydratedQuiz[]>(propQuiz ? [propQuiz] : []);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [textAnswers, setTextAnswers] = useState<Record<string, string>>({});
  const [certificateCode, setCertificateCode] = useState<string | null>(null);

  useEffect(() => {
    if (propQuiz) {
      setQuizzes([propQuiz]);
      setLoading(false);
    }
  }, [propQuiz]);

  const loadQuizzes = useCallback(async () => {
    setLoading(true);
    try {
      const list = await quizzesService.listForTraining(trainingId, false);
      setQuizzes(propQuiz ? list.filter((q) => q.id === propQuiz.id) : list);
    } catch {
      if (!propQuiz) setQuizzes([]);
    } finally {
      setLoading(false);
    }
  }, [trainingId, propQuiz]);

  useEffect(() => {
    if (!propQuiz) {
      void loadQuizzes();
    }
  }, [propQuiz, loadQuizzes]);

  if (loading) {
    return (
      <SurfaceCard style={styles.centerBox}>
        <ActivityIndicator size="small" color={theme.primary} />
      </SurfaceCard>
    );
  }

  if (quizzes.length === 0) return null;

  const handleSubmitQuiz = async (quiz: HydratedQuiz) => {
    setSubmitting(true);
    try {
      const answers = quiz.questions.map((q) => ({
        questionId: q.id!,
        selectedOptionId: q.questionType !== 'open_ended' ? (selectedOptions[q.id!] ?? null) : null,
        textAnswer: q.questionType === 'open_ended' ? (textAnswers[q.id!] ?? '') : null,
      }));
      const res = await quizzesService.submitQuizAttempt(quiz.id, answers);
      if (res.certificate?.code) {
        setCertificateCode(res.certificate.code);
      }
      if (res.attempt.status === 'pending_review') {
        showAlert(t('quiz.pendingReview'), t('quiz.submittedPendingMsg'));
      } else if (res.attempt.passed) {
        showAlert(t('quiz.passed'), t('quiz.submittedPassedMsg', { score: res.attempt.percentage }));
      } else {
        showAlert(
          t('quiz.failed'),
          t('quiz.submittedFailedMsg', {
            score: res.attempt.percentage,
            min: quiz.passingScore,
          }),
        );
      }
      await loadQuizzes();
      onAttemptCompleted?.();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={{ gap: 14 }}>
      {quizzes.map((quiz) => {
        const myAttempts = quiz.myAttempts ?? [];
        const passed = quiz.passed;
        const attemptsRemaining = quiz.attemptsRemaining;
        const canSubmit = attemptsRemaining === null || attemptsRemaining > 0;
        const latestAttempt = myAttempts[0];

        return (
          <SurfaceCard key={quiz.id} style={styles.card}>
            <View style={styles.header}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.title, { color: theme.textPrimary }]}>{quiz.title}</Text>
                {quiz.description ? (
                  <Text style={[styles.meta, { color: theme.textSecondary }]}>
                    {quiz.description}
                  </Text>
                ) : null}
                <Text style={[styles.meta, { color: theme.textSecondary }]}>
                  {t('quiz.minScore', { score: quiz.passingScore })}
                  {quiz.maxAttempts !== null
                    ? ` · ${t('quiz.attemptsRemaining', { count: attemptsRemaining ?? 0 })}`
                    : ''}
                </Text>
                {latestAttempt ? (
                  <Text style={[styles.meta, { color: theme.textMuted }]}>
                    {t('quiz.lastAttemptResult', {
                      score: latestAttempt.percentage,
                      date: new Date(latestAttempt.submittedAt).toLocaleDateString(),
                    })}
                  </Text>
                ) : null}
              </View>
              {passed ? (
                <StatusPill label={t('quiz.passed')} tone="ok" />
              ) : latestAttempt?.status === 'pending_review' ? (
                <StatusPill label={t('quiz.pendingReview')} tone="warn" />
              ) : latestAttempt && !latestAttempt.passed ? (
                <StatusPill label={t('quiz.failed')} tone="danger" />
              ) : null}
            </View>

            {certificateCode ? (
              <View
                style={[
                  styles.certBanner,
                  { backgroundColor: theme.okBg, borderColor: theme.okBorder },
                ]}
              >
                <Text style={[styles.certText, { color: theme.okText }]}>
                  {t('quiz.viewCertificate')} ({certificateCode})
                </Text>
                <CoreButton
                  label={t('quiz.viewCertificate')}
                  size="sm"
                  variant="default"
                  onPress={() => router.push(`/verify/${certificateCode}` as any)}
                />
              </View>
            ) : null}

            {canSubmit ? (
              <View style={styles.questionsList}>
                {quiz.questions.map((q, idx) => (
                  <View
                    key={q.id || idx}
                    style={[styles.questionBox, { borderColor: theme.borderSubtle }]}
                  >
                    <Text style={[styles.questionPrompt, { color: theme.textPrimary }]}>
                      {idx + 1}. {q.prompt}
                    </Text>
                    {q.questionType === 'open_ended' ? (
                      <CoreInput
                        multiline
                        value={textAnswers[q.id!] ?? ''}
                        onChangeText={(v) => setTextAnswers((prev) => ({ ...prev, [q.id!]: v }))}
                        placeholder={t('quiz.answerPlaceholder')}
                      />
                    ) : (
                      <View style={styles.optionsList}>
                        {q.options.map((opt) => {
                          const selected = selectedOptions[q.id!] === opt.id;
                          return (
                            <Pressable
                              key={opt.id}
                              onPress={() =>
                                setSelectedOptions((prev) => ({ ...prev, [q.id!]: opt.id! }))
                              }
                              style={[
                                styles.optionItem,
                                {
                                  borderColor: selected ? theme.primary : theme.borderSubtle,
                                  backgroundColor: selected
                                    ? theme.primaryContainer
                                    : theme.bgInput,
                                },
                              ]}
                            >
                              <Ionicons
                                name={selected ? 'radio-button-on' : 'radio-button-off'}
                                size={17}
                                color={selected ? theme.primary : theme.textMuted}
                              />
                              <Text style={[styles.optionLabel, { color: theme.textPrimary }]}>
                                {opt.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    )}
                  </View>
                ))}

                <View style={styles.submitRow}>
                  <CoreButton
                    label={submitting ? t('quiz.submitting') : t('quiz.submitAnswers')}
                    variant="primary"
                    disabled={submitting}
                    onPress={() => void handleSubmitQuiz(quiz)}
                  />
                </View>
              </View>
            ) : (
              <Text style={[styles.meta, { color: theme.textMuted }]}>
                {t('quiz.limitReached')}
              </Text>
            )}
          </SurfaceCard>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 12, gap: 14 },
  centerBox: { marginTop: 12, alignItems: 'center', paddingVertical: 20 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  title: { fontSize: 16, fontWeight: '700' },
  meta: { fontSize: 13, marginTop: 2 },
  certBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 10,
    borderRadius: 6,
    borderWidth: 1,
  },
  certText: { fontSize: 13, fontWeight: '600' },
  questionsList: { gap: 12 },
  questionBox: { borderWidth: 1, borderRadius: 8, padding: 12, gap: 10 },
  questionPrompt: { fontSize: 14, fontWeight: '600' },
  optionsList: { gap: 6 },
  optionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
  },
  optionLabel: { fontSize: 13.5, flex: 1 },
  submitRow: { alignItems: 'flex-end' },
});
