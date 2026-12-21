import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../context/ThemeContext';
import { translateApiError } from '../i18n/errorMapper';
import {
  quizzesService,
  type HydratedQuiz,
  type QuizQuestion,
  type QuizQuestionType,
} from '../services/quizzes.service';
import { showAlert, showConfirm } from '../utils/dialog';
import {
  CoreButton,
  CoreField,
  CoreInput,
  SectionCard,
  StatusPill,
  SurfaceCard,
} from './ui/CoreUI';

interface QuizBuilderProps {
  trainingId: string;
  steps?: Array<{ id: string; title: string }>;
}

export function QuizBuilder({ trainingId, steps = [] }: QuizBuilderProps) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const isWide = width >= 960;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [quizzes, setQuizzes] = useState<HydratedQuiz[]>([]);
  const [editingQuizId, setEditingQuizId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [passingScore, setPassingScore] = useState('70');
  const [maxAttempts, setMaxAttempts] = useState('');
  const [afterStepId, setAfterStepId] = useState<string | null>(null);
  const [randomizeQuestions, setRandomizeQuestions] = useState(false);
  const [isRequired, setIsRequired] = useState(true);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);

  const populateForm = useCallback(
    (quiz: HydratedQuiz | null) => {
      if (!quiz) {
        setEditingQuizId(null);
        setTitle(t('quiz.defaultTitle'));
        setDescription('');
        setPassingScore('70');
        setMaxAttempts('');
        setAfterStepId(null);
        setRandomizeQuestions(false);
        setIsRequired(true);
        setQuestions([]);
        return;
      }
      setEditingQuizId(quiz.id);
      setTitle(quiz.title);
      setDescription(quiz.description ?? '');
      setPassingScore(String(quiz.passingScore));
      setMaxAttempts(quiz.maxAttempts ? String(quiz.maxAttempts) : '');
      setAfterStepId(quiz.afterStepId ?? null);
      setRandomizeQuestions(quiz.randomizeQuestions);
      setIsRequired(quiz.isRequired);
      setQuestions(quiz.questions ?? []);
    },
    [t],
  );

  const loadQuizzes = useCallback(
    async (selectId?: string | null) => {
      setLoading(true);
      try {
        const list = await quizzesService.listForTraining(trainingId, true);
        setQuizzes(list);
        if (selectId === null) {
          populateForm(null);
        } else if (selectId) {
          const found = list.find((q) => q.id === selectId) ?? list[0] ?? null;
          populateForm(found);
        } else if (list.length > 0) {
          populateForm(list[0]!);
        } else {
          populateForm(null);
        }
      } catch (err) {
        showAlert(t('common.error'), translateApiError(err));
      } finally {
        setLoading(false);
      }
    },
    [trainingId, populateForm, t],
  );

  useEffect(() => {
    void loadQuizzes();
  }, [loadQuizzes]);

  const addQuestion = (type: QuizQuestionType) => {
    const defaultOptions =
      type === 'true_false'
        ? [
            { label: t('quiz.optionTrue'), isCorrect: true },
            { label: t('quiz.optionFalse'), isCorrect: false },
          ]
        : type === 'multiple_choice'
          ? [
              { label: t('quiz.optionDefaultA'), isCorrect: true },
              { label: t('quiz.optionDefaultB'), isCorrect: false },
            ]
          : [];
    setQuestions((prev) => [
      ...prev,
      { questionType: type, prompt: '', points: 1, options: defaultOptions },
    ]);
  };

  const handleSave = async () => {
    if (questions.length === 0) {
      showAlert(t('common.error'), t('quiz.minOneQuestion'));
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: title.trim() || t('quiz.defaultTitle'),
        description: description.trim(),
        passingScore: Math.min(100, Math.max(1, Number(passingScore) || 70)),
        maxAttempts: maxAttempts.trim() ? Math.max(1, Number(maxAttempts) || 1) : null,
        afterStepId,
        randomizeQuestions,
        isRequired,
        questions,
      };
      const saved = editingQuizId
        ? await quizzesService.updateQuiz(editingQuizId, payload)
        : await quizzesService.createForTraining(trainingId, payload);

      showAlert(t('common.success'), t('quiz.savedSuccess'));
      await loadQuizzes(saved.id);
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (quizId: string) => {
    showConfirm(t('quiz.removeQuiz'), t('quiz.removeQuizConfirm'), async () => {
      try {
        await quizzesService.deleteQuiz(quizId);
        await loadQuizzes(editingQuizId === quizId ? undefined : editingQuizId);
      } catch (err) {
        showAlert(t('common.error'), translateApiError(err));
      }
    });
  };

  if (loading) {
    return (
      <SurfaceCard style={styles.centerBox}>
        <ActivityIndicator size="small" color={theme.primary} />
      </SurfaceCard>
    );
  }

  return (
    <View style={[styles.dualGrid, !isWide && styles.dualGridStack]}>
      {/* Left column: assessments list */}
      <View style={{ flex: 1, width: '100%' }}>
        <SectionCard
          title={`${t('quiz.listTitle')} (${quizzes.length})`}
          icon="help-circle-outline"
          actionLabel={t('quiz.newQuiz')}
          onAction={() => populateForm(null)}
        >
          {quizzes.length === 0 ? (
            <Text style={[styles.mutedText, { color: theme.textMuted }]}>
              {t('quiz.noQuizzes')}
            </Text>
          ) : (
            <View style={{ gap: 8 }}>
              {quizzes.map((qz, idx) => {
                const isSelected = editingQuizId === qz.id;
                const linkedStepIdx = qz.afterStepId
                  ? steps.findIndex((s) => s.id === qz.afterStepId)
                  : -1;
                const linkedStep = linkedStepIdx >= 0 ? steps[linkedStepIdx] : null;
                return (
                  <View
                    key={qz.id}
                    style={[
                      styles.quizRow,
                      {
                        borderColor: isSelected ? theme.primary : theme.borderSubtle,
                        backgroundColor: isSelected ? theme.primaryContainer : theme.bgInput,
                      },
                    ]}
                  >
                    <Pressable onPress={() => populateForm(qz)} style={{ flex: 1, gap: 4 }}>
                      <Text
                        style={[
                          styles.boldText,
                          { color: isSelected ? theme.onPrimaryContainer : theme.textPrimary },
                        ]}
                        numberOfLines={1}
                      >
                        {idx + 1}. {qz.title}
                      </Text>
                      <Text style={{ fontSize: 12, color: theme.textMuted }} numberOfLines={1}>
                        {linkedStep
                          ? t('quiz.positionAfterStep', { title: linkedStep.title })
                          : t('quiz.positionEnd')}
                        {' · '}
                        {qz.passingScore}%
                      </Text>
                    </Pressable>
                    <CoreButton
                      icon="trash-outline"
                      size="sm"
                      variant="danger"
                      onPress={() => handleDelete(qz.id)}
                    />
                  </View>
                );
              })}
            </View>
          )}
        </SectionCard>
      </View>

      {/* Right column: selected/new assessment form */}
      <View style={{ flex: 2, width: '100%', gap: 12 }}>
        <SurfaceCard>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              {editingQuizId ? t('quiz.configTitle') : t('quiz.newQuiz')}
            </Text>
            {editingQuizId ? (
              <CoreButton
                label={t('quiz.removeQuiz')}
                size="sm"
                variant="danger"
                onPress={() => handleDelete(editingQuizId)}
              />
            ) : null}
          </View>

          <View style={styles.row}>
            <CoreField label={t('quiz.titleLabel')} style={{ flex: 2 }}>
              <CoreInput
                value={title}
                onChangeText={setTitle}
                placeholder={t('quiz.defaultTitle')}
              />
            </CoreField>
            <CoreField label={t('quiz.passingScore')} style={{ flex: 1 }}>
              <CoreInput
                value={passingScore}
                onChangeText={setPassingScore}
                keyboardType="numeric"
                placeholder="70"
              />
            </CoreField>
            <CoreField label={t('quiz.maxAttempts')} style={{ flex: 1 }}>
              <CoreInput
                value={maxAttempts}
                onChangeText={setMaxAttempts}
                keyboardType="numeric"
                placeholder={t('quiz.unlimited')}
              />
            </CoreField>
          </View>

          <CoreField label={t('quiz.descriptionLabel')}>
            <CoreInput
              value={description}
              onChangeText={setDescription}
              placeholder={t('quiz.descriptionLabel')}
            />
          </CoreField>

          <CoreField label={t('quiz.positionLabel')}>
            <View style={styles.chipRow}>
              <CoreButton
                label={t('quiz.positionEnd')}
                size="sm"
                variant={afterStepId === null ? 'primary' : 'default'}
                onPress={() => setAfterStepId(null)}
              />
              {steps.map((st, idx) => (
                <CoreButton
                  key={st.id}
                  label={`${idx + 1}. ${st.title}`}
                  size="sm"
                  variant={afterStepId === st.id ? 'primary' : 'default'}
                  onPress={() => setAfterStepId(st.id)}
                />
              ))}
            </View>
          </CoreField>

          <View style={styles.switchRow}>
            <View style={styles.switchItem}>
              <Switch value={isRequired} onValueChange={setIsRequired} />
              <Text style={[styles.switchLabel, { color: theme.textSecondary }]}>
                {t('quiz.requiredToggle')}
              </Text>
            </View>
            <View style={styles.switchItem}>
              <Switch value={randomizeQuestions} onValueChange={setRandomizeQuestions} />
              <Text style={[styles.switchLabel, { color: theme.textSecondary }]}>
                {t('quiz.randomizeToggle')}
              </Text>
            </View>
          </View>
        </SurfaceCard>

        {questions.map((q, qIdx) => (
          <SurfaceCard key={qIdx}>
            <View style={styles.qHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text style={[styles.qNum, { color: theme.textPrimary }]}>
                  {t('quiz.questionLabel', { num: qIdx + 1 })}
                </Text>
                <StatusPill
                  label={
                    q.questionType === 'multiple_choice'
                      ? t('quiz.typeMultipleChoice')
                      : q.questionType === 'true_false'
                        ? t('quiz.typeTrueFalse')
                        : t('quiz.typeOpenEnded')
                  }
                  tone="neutral"
                />
              </View>
              <CoreButton
                icon="trash-outline"
                size="sm"
                variant="danger"
                onPress={() => setQuestions((prev) => prev.filter((_, idx) => idx !== qIdx))}
              />
            </View>

            <View style={styles.row}>
              <CoreField label={t('quiz.promptLabel')} style={{ flex: 3 }}>
                <CoreInput
                  value={q.prompt}
                  onChangeText={(val) =>
                    setQuestions((prev) =>
                      prev.map((item, idx) => (idx === qIdx ? { ...item, prompt: val } : item)),
                    )
                  }
                  placeholder={t('quiz.promptPlaceholder')}
                />
              </CoreField>
              <CoreField label={t('quiz.pointsLabel')} style={{ width: 92 }}>
                <CoreInput
                  value={String(q.points ?? 1)}
                  onChangeText={(val) =>
                    setQuestions((prev) =>
                      prev.map((item, idx) =>
                        idx === qIdx
                          ? { ...item, points: Math.max(1, Number(val) || 1) }
                          : item,
                      ),
                    )
                  }
                  keyboardType="numeric"
                />
              </CoreField>
            </View>

            {q.questionType !== 'open_ended' ? (
              <View style={styles.optionsList}>
                {q.options.map((opt, oIdx) => (
                  <View key={oIdx} style={styles.optionRow}>
                    <Pressable
                      onPress={() =>
                        setQuestions((prev) =>
                          prev.map((item, idx) =>
                            idx === qIdx
                              ? {
                                  ...item,
                                  options: item.options.map((o, j) => ({
                                    ...o,
                                    isCorrect: j === oIdx,
                                  })),
                                }
                              : item,
                          ),
                        )
                      }
                      style={styles.radioBtn}
                    >
                      <Ionicons
                        name={opt.isCorrect ? 'radio-button-on' : 'radio-button-off'}
                        size={18}
                        color={opt.isCorrect ? theme.success : theme.textMuted}
                      />
                    </Pressable>
                    <CoreInput
                      value={opt.label}
                      onChangeText={(val) =>
                        setQuestions((prev) =>
                          prev.map((item, idx) =>
                            idx === qIdx
                              ? {
                                  ...item,
                                  options: item.options.map((o, j) =>
                                    j === oIdx ? { ...o, label: val } : o,
                                  ),
                                }
                              : item,
                          ),
                        )
                      }
                      style={{ flex: 1 }}
                    />
                    {q.questionType === 'multiple_choice' && q.options.length > 2 ? (
                      <CoreButton
                        icon="close"
                        size="sm"
                        variant="ghost"
                        onPress={() =>
                          setQuestions((prev) =>
                            prev.map((item, idx) =>
                              idx === qIdx
                                ? {
                                    ...item,
                                    options: item.options.filter((_, j) => j !== oIdx),
                                  }
                                : item,
                            ),
                          )
                        }
                      />
                    ) : null}
                  </View>
                ))}
                {q.questionType === 'multiple_choice' ? (
                  <CoreButton
                    label={t('quiz.addOption')}
                    icon="add"
                    size="sm"
                    variant="ghost"
                    onPress={() =>
                      setQuestions((prev) =>
                        prev.map((item, idx) =>
                          idx === qIdx
                            ? {
                                ...item,
                                options: [...item.options, { label: '', isCorrect: false }],
                              }
                            : item,
                        ),
                      )
                    }
                  />
                ) : null}
              </View>
            ) : null}
          </SurfaceCard>
        ))}

        <View style={styles.footerActions}>
          <View style={styles.addBtns}>
            <CoreButton
              label={t('quiz.typeMultipleChoice')}
              icon="add"
              size="sm"
              variant="default"
              onPress={() => addQuestion('multiple_choice')}
            />
            <CoreButton
              label={t('quiz.typeTrueFalse')}
              icon="add"
              size="sm"
              variant="default"
              onPress={() => addQuestion('true_false')}
            />
            <CoreButton
              label={t('quiz.typeOpenEnded')}
              icon="add"
              size="sm"
              variant="default"
              onPress={() => addQuestion('open_ended')}
            />
          </View>
          <CoreButton
            label={saving ? t('common.saving') : t('quiz.saveQuiz')}
            icon="save-outline"
            variant="primary"
            disabled={saving}
            onPress={() => void handleSave()}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dualGrid: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  dualGridStack: { flexDirection: 'column' },
  centerBox: { alignItems: 'center', paddingVertical: 24 },
  mutedText: { fontSize: 13 },
  boldText: { fontSize: 13.5, fontWeight: '600' },
  quizRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  switchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 20, marginTop: 4 },
  switchItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  switchLabel: { fontSize: 13 },
  qHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  qNum: { fontSize: 14, fontWeight: '700' },
  optionsList: { gap: 8, marginTop: 4 },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  radioBtn: { padding: 4 },
  footerActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  addBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
