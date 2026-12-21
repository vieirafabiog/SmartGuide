import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import {
  assignmentsService,
  type MyAssignmentItem,
  type MyAssignmentsSummary,
} from '../../services/assignments.service';
import { certificatesService, type CertificateItem } from '../../services/certificates.service';
import {
  questionsService,
  type MyQuestionsResponse,
  type StepQuestionItem,
} from '../../services/questions.service';
import { translateApiError } from '../../i18n/errorMapper';
import { showAlert } from '../../utils/dialog';
import {
  CoreButton,
  CoreInput,
  DataTable,
  FilterBar,
  KpiCard,
  PageHeader,
  SectionCard,
  StatusPill,
  type DataTableColumn,
} from '../../components/ui/CoreUI';

type StatusFilter = 'all' | 'mandatory' | 'overdue' | 'completed';
type QuestionsTab = 'pending' | 'answered' | 'toAnswer';

export default function MyLearningScreen() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { theme } = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();

  const [assignments, setAssignments] = useState<MyAssignmentItem[]>([]);
  const [summary, setSummary] = useState<MyAssignmentsSummary>({
    total: 0,
    pending: 0,
    inProgress: 0,
    overdue: 0,
    completed: 0,
  });
  const [recentCerts, setRecentCerts] = useState<CertificateItem[]>([]);
  const [myQuestions, setMyQuestions] = useState<MyQuestionsResponse>({
    pending: [],
    answered: [],
    toAnswer: [],
    counts: { pending: 0, answered: 0, toAnswer: 0 },
  });
  const [questionsTab, setQuestionsTab] = useState<QuestionsTab>('pending');
  const [answeringId, setAnsweringId] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState('');
  const [sendingAnswer, setSendingAnswer] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');

  const canCreate = user?.role === 'admin' || user?.role === 'creator';
  const showToAnswerTab =
    user?.role === 'admin' ||
    user?.role === 'manager' ||
    user?.role === 'creator' ||
    myQuestions.toAnswer.length > 0;
  const isWide = width >= 900;

  const loadData = useCallback(async () => {
    try {
      const [assignRes, certRes, qRes] = await Promise.all([
        assignmentsService.listMine(),
        certificatesService.listMine().catch(() => ({ certificates: [] })),
        questionsService.listMine().catch(() => ({
          pending: [],
          answered: [],
          toAnswer: [],
          counts: { pending: 0, answered: 0, toAnswer: 0 },
        })),
      ]);
      setAssignments(assignRes.assignments);
      setSummary(assignRes.summary);
      setRecentCerts(certRes.certificates);
      setMyQuestions(qRes);
    } catch {
      // Keep current state on transient failure
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleQuickAnswer = async (q: StepQuestionItem) => {
    const clean = answerText.trim();
    if (!clean || sendingAnswer) return;
    setSendingAnswer(true);
    try {
      await questionsService.answer(q.id, clean);
      setAnsweringId(null);
      setAnswerText('');
      showAlert(t('common.success'), t('questions.answeredSuccess'));
      await loadData();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err, 'errors.unknownError'));
    } finally {
      setSendingAnswer(false);
    }
  };

  const urgentItems = useMemo(
    () =>
      assignments
        .filter((a) => a.status === 'overdue' || (a.isMandatory && a.status !== 'completed'))
        .slice(0, 4),
    [assignments],
  );

  const activeQuestionsList = useMemo(() => {
    if (questionsTab === 'answered') return myQuestions.answered;
    if (questionsTab === 'toAnswer') return myQuestions.toAnswer;
    return myQuestions.pending;
  }, [questionsTab, myQuestions]);

  const filtered = useMemo(() => {
    return assignments.filter((item) => {
      if (filter === 'mandatory' && !item.isMandatory) return false;
      if (filter === 'overdue' && item.status !== 'overdue') return false;
      if (filter === 'completed' && item.status !== 'completed') return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (!item.title.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [assignments, filter, search]);

  const renderStatus = (item: MyAssignmentItem) => {
    if (item.status === 'completed') {
      return <StatusPill label={t('learning.statusCompleted')} tone="ok" />;
    }
    if (item.status === 'overdue') {
      return <StatusPill label={t('learning.statusOverdue')} tone="danger" />;
    }
    if (item.status === 'in_progress') {
      return <StatusPill label={t('learning.statusInProgress')} tone="warn" />;
    }
    return <StatusPill label={t('learning.statusPending')} tone="neutral" />;
  };

  const columns: DataTableColumn<MyAssignmentItem>[] = [
    {
      key: 'title',
      header: t('learning.colTraining'),
      flex: 2.2,
      render: (row) => (
        <View style={{ gap: 2 }}>
          <Text style={[styles.rowTitle, { color: theme.textPrimary }]} numberOfLines={1}>
            {row.title}
          </Text>
          {row.categoryName ? (
            <Text style={[styles.rowSub, { color: theme.textMuted }]} numberOfLines={1}>
              {row.categoryName}
            </Text>
          ) : null}
        </View>
      ),
    },
    {
      key: 'type',
      header: t('learning.colType'),
      width: 115,
      render: (row) => (
        <StatusPill
          label={row.isMandatory ? t('learning.mandatory') : t('learning.optional')}
          tone={row.isMandatory ? 'primary' : 'neutral'}
        />
      ),
    },
    {
      key: 'dueDate',
      header: t('learning.colDueDate'),
      width: 115,
      render: (row) => (
        <Text style={[styles.cellText, { color: theme.textSecondary }]}>
          {row.dueDate ? new Date(row.dueDate).toLocaleDateString() : '—'}
        </Text>
      ),
    },
    {
      key: 'progress',
      header: t('learning.colProgress'),
      width: 130,
      render: (row) => (
        <View style={styles.progressCell}>
          <View style={[styles.progressTrack, { backgroundColor: theme.bgElevated }]}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${row.progressPercent}%`,
                  backgroundColor: row.status === 'completed' ? theme.success : theme.primary,
                },
              ]}
            />
          </View>
          <Text style={[styles.progressText, { color: theme.textSecondary }]}>
            {row.progressPercent}%
          </Text>
        </View>
      ),
    },
    {
      key: 'status',
      header: t('learning.colStatus'),
      width: 120,
      render: renderStatus,
    },
    {
      key: 'actions',
      header: t('learning.colActions'),
      width: 150,
      align: 'right',
      render: (row) => (
        <View style={styles.rowActions}>
          <CoreButton
            label={
              row.status === 'completed'
                ? t('learning.actionReview')
                : row.progressPercent > 0
                  ? t('learning.actionContinue')
                  : t('learning.actionStart')
            }
            size="sm"
            variant={row.status === 'completed' ? 'ghost' : 'tonal'}
            onPress={() => router.push(`/training/${row.trainingId}` as any)}
          />
          {row.certificateCode ? (
            <CoreButton
              icon="ribbon-outline"
              size="sm"
              variant="ghost"
              onPress={() => router.push(`/verify/${row.certificateCode}` as any)}
            />
          ) : null}
        </View>
      ),
    },
  ];

  const questionTabs: Array<{ key: QuestionsTab; label: string; count: number }> = [
    { key: 'pending', label: t('learning.myQuestionsPending'), count: myQuestions.counts.pending },
    { key: 'answered', label: t('learning.myQuestionsAnswered'), count: myQuestions.counts.answered },
    ...(showToAnswerTab
      ? [
          {
            key: 'toAnswer' as const,
            label: t('learning.myQuestionsToAnswer'),
            count: myQuestions.counts.toAnswer,
          },
        ]
      : []),
  ];

  return (
    <ScrollView
      style={[styles.page, { backgroundColor: theme.bgCanvas }]}
      contentContainerStyle={styles.pageContent}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void loadData();
          }}
        />
      }
    >
      <PageHeader
        title={t('learning.title')}
        actions={
          <>
            <CoreButton
              label={t('learning.exploreCatalog')}
              variant="default"
              onPress={() => router.push('/catalog' as any)}
            />
            {canCreate ? (
              <CoreButton
                label={t('learning.newTraining')}
                icon="add"
                variant="primary"
                onPress={() => router.push('/training/create' as any)}
              />
            ) : null}
          </>
        }
      />

      <View style={styles.kpiGrid}>
        <KpiCard
          label={t('learning.pending')}
          value={summary.pending + summary.inProgress}
          hint={t('learning.pendingHint', { inProgress: summary.inProgress })}
          icon="time-outline"
          accentColor={theme.primary}
        />
        <KpiCard
          label={t('learning.overdue')}
          value={summary.overdue}
          hint={t('learning.overdueHint')}
          icon="alert-circle-outline"
          accentColor={theme.danger}
        />
        <KpiCard
          label={t('learning.completed')}
          value={summary.completed}
          hint={t('learning.completedHint')}
          icon="checkmark-circle-outline"
          accentColor={theme.success}
        />
        <KpiCard
          label={t('learning.certificates')}
          value={recentCerts.length}
          hint={t('learning.certsHint')}
          icon="ribbon-outline"
          accentColor={theme.info}
        />
      </View>

      <View style={[styles.twoCol, !isWide && styles.twoColStack]}>
        <SectionCard
          title={t('learning.alertsTitle')}
          subtitle={t('learning.alertsSubtitle')}
          icon="calendar-outline"
          actionLabel={t('learning.viewAll')}
          onAction={() => setFilter('overdue')}
          style={{ flex: 1 }}
        >
          {urgentItems.length === 0 ? (
            <Text style={[styles.emptySectionText, { color: theme.textMuted }]}>
              {t('learning.noAlerts')}
            </Text>
          ) : (
            <View style={styles.sectionList}>
              {urgentItems.map((item, idx) => (
                <Pressable
                  key={item.assignmentId}
                  onPress={() => router.push(`/training/${item.trainingId}` as any)}
                  style={[
                    styles.sectionListItem,
                    idx > 0 && { borderTopWidth: 1, borderTopColor: theme.borderSubtle, paddingTop: 10 },
                  ]}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.linkTitle, { color: theme.primary }]} numberOfLines={1}>
                      {item.title}
                    </Text>
                    <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                      {item.dueDate
                        ? `${t('learning.colDueDate')}: ${new Date(item.dueDate).toLocaleDateString()}`
                        : `${item.progressPercent}%`}
                    </Text>
                  </View>
                  {renderStatus(item)}
                </Pressable>
              ))}
            </View>
          )}
        </SectionCard>

        <SectionCard
          title={t('learning.recentCertsTitle')}
          subtitle={t('learning.recentCertsSubtitle')}
          icon="ribbon-outline"
          actionLabel={t('learning.viewAll')}
          onAction={() => router.push('/certificates' as any)}
          style={{ flex: 1 }}
        >
          {recentCerts.length === 0 ? (
            <Text style={[styles.emptySectionText, { color: theme.textMuted }]}>
              {t('learning.noCerts')}
            </Text>
          ) : (
            <View style={styles.sectionList}>
              {recentCerts.slice(0, 4).map((cert, idx) => (
                <Pressable
                  key={cert.id}
                  onPress={() => router.push(`/verify/${cert.code}` as any)}
                  style={[
                    styles.sectionListItem,
                    idx > 0 && { borderTopWidth: 1, borderTopColor: theme.borderSubtle, paddingTop: 10 },
                  ]}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.linkTitle, { color: theme.primary }]} numberOfLines={1}>
                      {cert.trainingTitle}
                    </Text>
                    <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                      {new Date(cert.issuedAt).toLocaleDateString()} · {cert.code}
                    </Text>
                  </View>
                  <StatusPill label={t('learning.statusCompleted')} tone="ok" />
                </Pressable>
              ))}
            </View>
          )}
        </SectionCard>
      </View>

      {/* Minhas dúvidas (Pendentes / Respondidas / Para responder) */}
      <View style={{ marginBottom: 16 }}>
        <SectionCard
          title={t('learning.myQuestionsTitle')}
          subtitle={t('learning.myQuestionsSubtitle')}
          icon="help-circle-outline"
          actionLabel={showToAnswerTab ? t('learning.viewAll') : undefined}
          onAction={showToAnswerTab ? () => router.push('/admin?tab=inbox' as any) : undefined}
        >
          <View style={styles.qTabsRow}>
            {questionTabs.map((tab) => {
              const active = questionsTab === tab.key;
              return (
                <CoreButton
                  key={tab.key}
                  label={`${tab.label} (${tab.count})`}
                  size="sm"
                  variant={active ? 'primary' : 'default'}
                  onPress={() => {
                    setQuestionsTab(tab.key);
                    setAnsweringId(null);
                  }}
                />
              );
            })}
          </View>

          {activeQuestionsList.length === 0 ? (
            <Text style={[styles.emptySectionText, { color: theme.textMuted }]}>
              {questionsTab === 'pending'
                ? t('learning.noQuestionsPending')
                : questionsTab === 'answered'
                  ? t('learning.noQuestionsAnswered')
                  : t('learning.noQuestionsToAnswer')}
            </Text>
          ) : (
            <View style={styles.sectionList}>
              {activeQuestionsList.slice(0, 6).map((q, idx) => (
                <View
                  key={q.id}
                  style={[
                    styles.qItem,
                    idx > 0 && { borderTopWidth: 1, borderTopColor: theme.borderSubtle, paddingTop: 10 },
                  ]}
                >
                  <View style={styles.qItemHeader}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.linkTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                        {q.subject}
                      </Text>
                      <Text style={[styles.rowSub, { color: theme.textMuted }]} numberOfLines={1}>
                        {q.trainingTitle} · {q.stepTitle}
                        {questionsTab === 'toAnswer' ? ` · ${q.authorName}` : ''}
                      </Text>
                    </View>
                    <View style={styles.rowActions}>
                      <StatusPill
                        label={
                          q.status === 'answered'
                            ? t('questions.statusAnswered')
                            : t('questions.statusPending')
                        }
                        tone={q.status === 'answered' ? 'ok' : 'warn'}
                      />
                      <CoreButton
                        label={t('inbox.openStep')}
                        size="sm"
                        variant="ghost"
                        onPress={() =>
                          router.push(
                            `/training/${q.trainingId}?mode=study&stepId=${q.stepId}` as any,
                          )
                        }
                      />
                      {questionsTab === 'toAnswer' && answeringId !== q.id ? (
                        <CoreButton
                          label={t('questions.answerAction')}
                          size="sm"
                          variant="tonal"
                          onPress={() => {
                            setAnsweringId(q.id);
                            setAnswerText('');
                          }}
                        />
                      ) : null}
                    </View>
                  </View>

                  <Text
                    style={{ color: theme.textSecondary, fontSize: 13, lineHeight: 18 }}
                    numberOfLines={2}
                  >
                    {q.body}
                  </Text>

                  {q.answer ? (
                    <View
                      style={[
                        styles.qAnswerSnippet,
                        { backgroundColor: theme.bgElevated, borderLeftColor: theme.primary },
                      ]}
                    >
                      <Text style={{ color: theme.primary, fontSize: 11.5, fontWeight: '700' }}>
                        {t('questions.officialAnswer')}
                        {q.answeredByName ? ` · ${q.answeredByName}` : ''}
                      </Text>
                      <Text style={{ color: theme.textPrimary, fontSize: 13 }} numberOfLines={3}>
                        {q.answer}
                      </Text>
                    </View>
                  ) : null}

                  {answeringId === q.id ? (
                    <View style={{ gap: 8, marginTop: 4 }}>
                      <CoreInput
                        value={answerText}
                        onChangeText={setAnswerText}
                        placeholder={t('questions.answerPlaceholder')}
                        multiline
                      />
                      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
                        <CoreButton
                          label={t('common.cancel')}
                          size="sm"
                          variant="default"
                          onPress={() => {
                            setAnsweringId(null);
                            setAnswerText('');
                          }}
                        />
                        <CoreButton
                          label={sendingAnswer ? t('common.saving') : t('questions.sendAnswerBtn')}
                          icon="send-outline"
                          size="sm"
                          variant="primary"
                          disabled={sendingAnswer || !answerText.trim()}
                          onPress={() => void handleQuickAnswer(q)}
                        />
                      </View>
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          )}
        </SectionCard>
      </View>

      <FilterBar>
        <CoreInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('learning.searchPlaceholder')}
          style={styles.searchInput}
        />
        {(
          [
            { key: 'all', label: t('learning.filterAll') },
            { key: 'mandatory', label: t('learning.filterMandatory') },
            { key: 'overdue', label: t('learning.filterOverdue') },
            { key: 'completed', label: t('learning.filterCompleted') },
          ] as Array<{ key: StatusFilter; label: string }>
        ).map((tab) => {
          const active = filter === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setFilter(tab.key)}
              style={[
                styles.filterChip,
                {
                  backgroundColor: active ? theme.primary : theme.bgSurface,
                  borderColor: active ? theme.primary : theme.borderDefault,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterChipText,
                  { color: active ? theme.onPrimary : theme.textSecondary },
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </FilterBar>

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="small" color={theme.primary} />
        </View>
      ) : (
        <DataTable
          columns={columns}
          data={filtered}
          keyExtractor={(row) => row.assignmentId}
          emptyTitle={t('learning.emptyTitle')}
          emptySubtitle={t('learning.emptySubtitle')}
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  pageContent: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 32,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 14,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  twoColStack: {
    flexDirection: 'column',
  },
  emptySectionText: {
    fontSize: 13,
    paddingVertical: 8,
  },
  sectionList: {
    gap: 10,
  },
  sectionListItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  qTabsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  qItem: {
    gap: 6,
  },
  qItemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  qAnswerSnippet: {
    borderLeftWidth: 3,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 2,
  },
  linkTitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  searchInput: {
    flex: 1,
    minWidth: 220,
    maxWidth: 360,
  },
  filterChip: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: '500',
  },
  rowTitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  rowSub: {
    fontSize: 12,
  },
  cellText: {
    fontSize: 13,
  },
  progressCell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  progressTrack: {
    flex: 1,
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  progressText: {
    fontSize: 12,
    width: 34,
    textAlign: 'right',
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  loadingBox: {
    paddingVertical: 40,
    alignItems: 'center',
  },
});
