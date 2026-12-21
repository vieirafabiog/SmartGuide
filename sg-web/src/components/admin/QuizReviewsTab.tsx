import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../context/ThemeContext';
import { translateApiError } from '../../i18n/errorMapper';
import { quizzesService, type PendingQuizAttempt } from '../../services/quizzes.service';
import { showAlert } from '../../utils/dialog';
import {
  CoreButton,
  CoreField,
  CoreInput,
  DataTable,
  FilterBar,
  PageHeader,
  SectionCard,
  StatusPill,
  type DataTableColumn,
} from '../ui/CoreUI';

type StatusFilter = 'all' | 'pending_review' | 'graded';

export function QuizReviewsTab() {
  const { t } = useTranslation();
  const { theme } = useTheme();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [attempts, setAttempts] = useState<PendingQuizAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<PendingQuizAttempt | null>(null);
  const [pointsMap, setPointsMap] = useState<Record<string, string>>({});
  const [feedbackMap, setFeedbackMap] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await quizzesService.listAttempts({
        status: statusFilter,
        search: search.trim() || undefined,
        pageSize: 50,
      });
      setAttempts(res.attempts);
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const openReview = (item: PendingQuizAttempt) => {
    setSelected(item);
    const pMap: Record<string, string> = {};
    const fMap: Record<string, string> = {};
    for (const ans of item.answersJson) {
      if (ans.questionType === 'open_ended') {
        pMap[ans.questionId] =
          item.status === 'graded' ? String(ans.awardedPoints) : String(ans.maxPoints);
        fMap[ans.questionId] = ans.feedback ?? '';
      }
    }
    setPointsMap(pMap);
    setFeedbackMap(fMap);
  };

  const handleSave = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      const grades = selected.answersJson
        .filter((a) => a.questionType === 'open_ended')
        .map((a) => ({
          questionId: a.questionId,
          awardedPoints: Number(pointsMap[a.questionId] ?? 0) || 0,
          feedback: feedbackMap[a.questionId] ?? '',
        }));
      await quizzesService.reviewAttempt(selected.id, grades);
      setSelected(null);
      showAlert(t('common.success'), t('quizReviews.saveReview'));
      await load();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSaving(false);
    }
  };

  // Dedicated Inspection & Grading Page
  if (selected) {
    const hasOpenEnded = selected.answersJson.some((a) => a.questionType === 'open_ended');
    return (
      <View style={{ gap: 14 }}>
        <View style={styles.backRow}>
          <CoreButton
            label={t('common.back')}
            icon="arrow-back"
            size="sm"
            variant="ghost"
            onPress={() => setSelected(null)}
          />
        </View>
        <PageHeader
          title={`${t('quizReviews.modalTitle')} — ${selected.userName}`}
          subtitle={`${selected.trainingTitle} · ${selected.quizTitle}`}
          actions={
            <>
              <CoreButton label={t('common.cancel')} variant="default" onPress={() => setSelected(null)} />
              {hasOpenEnded ? (
                <CoreButton
                  label={saving ? t('common.saving') : t('quizReviews.saveReview')}
                  icon="checkmark-done-outline"
                  variant="primary"
                  disabled={saving}
                  onPress={() => void handleSave()}
                />
              ) : null}
            </>
          }
        />

        {selected.reviewedAt ? (
          <View
            style={[
              styles.auditBanner,
              { backgroundColor: theme.bgSurface, borderColor: theme.borderSubtle },
            ]}
          >
            <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
              {t('quizReviews.reviewedByInfo', {
                name: selected.reviewerName || '—',
                date: new Date(selected.reviewedAt).toLocaleString(),
              })}
              {' · '}
              {selected.percentage}% ({selected.score}/{selected.maxScore})
            </Text>
          </View>
        ) : null}

        {selected.answersJson.map((ans) =>
          ans.questionType === 'open_ended' ? (
            <SectionCard key={ans.questionId} title={ans.prompt} style={{ maxWidth: 780 }}>
              <Text style={{ color: theme.textPrimary, fontSize: 13.5, marginBottom: 12 }}>
                {ans.textAnswer || '—'}
              </Text>
              <CoreField label={t('quizReviews.pointsLabel', { max: ans.maxPoints })}>
                <CoreInput
                  value={pointsMap[ans.questionId] ?? '0'}
                  onChangeText={(v) => {
                    const num = Number(v);
                    const safe = v === '' ? '' : String(Math.min(ans.maxPoints, Math.max(0, Number.isNaN(num) ? 0 : num)));
                    setPointsMap((prev) => ({ ...prev, [ans.questionId]: safe }));
                  }}
                  keyboardType="numeric"
                />
              </CoreField>
              <CoreField label={t('quizReviews.feedbackLabel')}>
                <CoreInput
                  value={feedbackMap[ans.questionId] ?? ''}
                  onChangeText={(v) => setFeedbackMap((prev) => ({ ...prev, [ans.questionId]: v }))}
                  multiline
                />
              </CoreField>
            </SectionCard>
          ) : (
            <SectionCard key={ans.questionId} title={ans.prompt} style={{ maxWidth: 780 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                  {t('quizReviews.objectiveLabel', {
                    awarded: ans.awardedPoints,
                    max: ans.maxPoints,
                  })}
                </Text>
                <StatusPill
                  label={ans.isCorrect ? t('quizReviews.statusPassed') : t('quizReviews.statusFailed')}
                  tone={ans.isCorrect ? 'ok' : 'danger'}
                />
              </View>
            </SectionCard>
          ),
        )}
      </View>
    );
  }

  const columns: DataTableColumn<PendingQuizAttempt>[] = [
    {
      key: 'student',
      header: t('quizReviews.colStudent'),
      flex: 1.4,
      render: (r) => (
        <View>
          <Text style={[styles.bold, { color: theme.textPrimary }]}>{r.userName}</Text>
          <Text style={{ color: theme.textMuted, fontSize: 12 }}>{r.userEmail}</Text>
        </View>
      ),
    },
    {
      key: 'training',
      header: t('quizReviews.colTraining'),
      flex: 1.6,
      render: (r) => (
        <View>
          <Text style={[styles.bold, { color: theme.textPrimary }]} numberOfLines={1}>
            {r.trainingTitle}
          </Text>
          <Text style={{ color: theme.textMuted, fontSize: 12 }} numberOfLines={1}>
            {r.quizTitle}
          </Text>
        </View>
      ),
    },
    {
      key: 'score',
      header: t('quizReviews.colScore'),
      width: 90,
      render: (r) => (
        <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>
          {r.status === 'pending_review' ? '—' : `${r.percentage}%`}
        </Text>
      ),
    },
    {
      key: 'status',
      header: t('quizReviews.colStatus'),
      width: 115,
      render: (r) => (
        <StatusPill
          label={
            r.status === 'pending_review'
              ? t('quizReviews.statusPending')
              : r.passed
                ? t('quizReviews.statusPassed')
                : t('quizReviews.statusFailed')
          }
          tone={r.status === 'pending_review' ? 'warn' : r.passed ? 'ok' : 'danger'}
        />
      ),
    },
    {
      key: 'reviewer',
      header: t('quizReviews.colReviewer'),
      flex: 1.1,
      render: (r) => (
        <Text style={{ color: theme.textSecondary, fontSize: 12.5 }} numberOfLines={1}>
          {r.reviewerName || '—'}
        </Text>
      ),
    },
    {
      key: 'submitted',
      header: t('quizReviews.colSubmitted'),
      width: 110,
      render: (r) => (
        <Text style={{ color: theme.textSecondary, fontSize: 12.5 }}>
          {new Date(r.reviewedAt || r.submittedAt).toLocaleDateString()}
        </Text>
      ),
    },
    {
      key: 'actions',
      header: t('learning.colActions'),
      width: 155,
      align: 'right',
      render: (r) => (
        <CoreButton
          label={
            r.status === 'pending_review'
              ? t('quizReviews.reviewAction')
              : t('quizReviews.inspectAction')
          }
          size="sm"
          variant={r.status === 'pending_review' ? 'primary' : 'default'}
          onPress={() => openReview(r)}
        />
      ),
    },
  ];

  return (
    <View>
      <PageHeader title={t('quizReviews.title')} />

      <FilterBar>
        <CoreInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('quizReviews.searchPlaceholder')}
          style={{ flex: 1, minWidth: 220 }}
        />
        {(
          [
            { key: 'all', label: t('quizReviews.filterAll') },
            { key: 'pending_review', label: t('quizReviews.filterPending') },
            { key: 'graded', label: t('quizReviews.filterGraded') },
          ] as Array<{ key: StatusFilter; label: string }>
        ).map((item) => (
          <CoreButton
            key={item.key}
            label={item.label}
            size="sm"
            variant={statusFilter === item.key ? 'primary' : 'default'}
            onPress={() => setStatusFilter(item.key)}
          />
        ))}
      </FilterBar>

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator size="small" color={theme.primary} />
        </View>
      ) : (
        <DataTable
          columns={columns}
          data={attempts}
          keyExtractor={(r) => r.id}
          emptyTitle={t('quizReviews.emptyTitle')}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  backRow: { alignItems: 'flex-start' },
  loading: { paddingVertical: 40, alignItems: 'center' },
  bold: { fontSize: 13.5, fontWeight: '600' },
  auditBanner: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 6,
    borderWidth: 1,
    maxWidth: 780,
  },
});
