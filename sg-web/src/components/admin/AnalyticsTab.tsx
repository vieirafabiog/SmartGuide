import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../context/ThemeContext';
import {
  lmsService,
  type AnalyticsOverviewResponse,
  type EmployeeDossierResponse,
} from '../../services/lms.service';
import { translateApiError } from '../../i18n/errorMapper';
import { showAlert } from '../../utils/dialog';
import {
  AsyncCombobox,
  fetchGroupOptions,
  fetchUserOptions,
} from '../ui/AsyncCombobox';
import {
  CoreButton,
  DataTable,
  FilterBar,
  KpiCard,
  PageHeader,
  SectionCard,
  StatusPill,
  SurfaceCard,
  type DataTableColumn,
} from '../ui/CoreUI';

const PERIODS = [7, 30, 90, 365] as const;

export function AnalyticsTab() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const isWide = width >= 960;

  const [days, setDays] = useState<number>(30);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [data, setData] = useState<AnalyticsOverviewResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [dossierUserId, setDossierUserId] = useState<string | null>(null);
  const [dossier, setDossier] = useState<EmployeeDossierResponse | null>(null);
  const [dossierMode, setDossierMode] = useState(false);
  const [loadingDossier, setLoadingDossier] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const overviewRes = await lmsService.getAnalyticsOverview({ days, groupId });
      setData(overviewRes);
    } catch (err) {
      setLoadError(translateApiError(err));
    } finally {
      setLoading(false);
    }
  }, [days, groupId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDossier = async (userId: string) => {
    setDossierUserId(userId);
    setDossierMode(true);
    setLoadingDossier(true);
    setDossier(null);
    try {
      const res = await lmsService.getUserDossier(userId);
      setDossier(res);
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
      setDossierMode(false);
      setDossierUserId(null);
    } finally {
      setLoadingDossier(false);
    }
  };

  // Activity chart aggregation (up to 14 visible bars so it stays crisp at all widths)
  const chartBars = useMemo(() => {
    if (!data?.activitySeries || data.activitySeries.length === 0) return [];
    const series = data.activitySeries;
    const maxBars = 14;
    if (series.length <= maxBars) {
      return series.map((s) => ({
        label: s.date.slice(5),
        steps: s.stepsCompleted,
        certs: s.certificatesIssued,
        quizzes: s.quizAttempts,
        total: s.stepsCompleted + s.certificatesIssued + s.quizAttempts,
      }));
    }
    const bucketSize = Math.ceil(series.length / maxBars);
    const out = [];
    for (let i = 0; i < series.length; i += bucketSize) {
      const slice = series.slice(i, i + bucketSize);
      const steps = slice.reduce((a, b) => a + b.stepsCompleted, 0);
      const certs = slice.reduce((a, b) => a + b.certificatesIssued, 0);
      const quizzes = slice.reduce((a, b) => a + b.quizAttempts, 0);
      out.push({
        label: slice[0]!.date.slice(5),
        steps,
        certs,
        quizzes,
        total: steps + certs + quizzes,
      });
    }
    return out;
  }, [data?.activitySeries]);

  const maxBarValue = useMemo(
    () => Math.max(1, ...chartBars.map((b) => b.total)),
    [chartBars],
  );

  if (dossierMode) {
    return (
      <View style={{ gap: 14 }}>
        <View style={{ alignItems: 'flex-start' }}>
          <CoreButton
            label={t('common.back')}
            icon="arrow-back"
            size="sm"
            variant="ghost"
            onPress={() => setDossierMode(false)}
          />
        </View>
        {loadingDossier || !dossier ? (
          <View style={styles.loading}>
            <ActivityIndicator size="small" color={theme.primary} />
          </View>
        ) : (
          <>
            <PageHeader
              title={`${t('analytics.dossierAction')} — ${dossier.employee.name}`}
              subtitle={`${dossier.employee.email} · ${t(`roles.${dossier.employee.role}`)}`}
            />
            <View style={styles.kpiGrid}>
              <KpiCard
                label={t('analytics.completedSteps')}
                value={dossier.completedStepsCount}
                icon="checkmark-circle-outline"
                accentColor={theme.primary}
              />
              <KpiCard
                label={t('nav.certificates')}
                value={dossier.certificates.length}
                icon="ribbon-outline"
                accentColor={theme.success}
              />
              <KpiCard
                label={t('quiz.tabLabel')}
                value={dossier.quizAttempts.length}
                icon="help-circle-outline"
                accentColor={theme.info}
              />
              <KpiCard
                label={t('training.ackTitle')}
                value={dossier.acknowledgements.length}
                icon="document-text-outline"
                accentColor={theme.warning}
              />
            </View>
            <SectionCard
              title={`${t('nav.certificates')} (${dossier.certificates.length})`}
              icon="ribbon-outline"
            >
              {dossier.certificates.length === 0 ? (
                <Text style={{ color: theme.textMuted, fontSize: 13 }}>{t('common.noResults')}</Text>
              ) : (
                dossier.certificates.map((c) => (
                  <View key={c.id} style={[styles.dossierRow, { borderColor: theme.borderSubtle }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.bold, { color: theme.textPrimary }]}>{c.trainingTitle}</Text>
                      <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                        {new Date(c.issuedAt).toLocaleDateString()}
                      </Text>
                    </View>
                    <StatusPill label={c.code} tone="ok" />
                  </View>
                ))
              )}
            </SectionCard>
            <SectionCard
              title={`${t('quiz.tabLabel')} (${dossier.quizAttempts.length})`}
              icon="checkmark-done-outline"
            >
              {dossier.quizAttempts.length === 0 ? (
                <Text style={{ color: theme.textMuted, fontSize: 13 }}>{t('common.noResults')}</Text>
              ) : (
                dossier.quizAttempts.map((a) => (
                  <View key={a.id} style={[styles.dossierRow, { borderColor: theme.borderSubtle }]}>
                    <Text style={[styles.bold, { color: theme.textPrimary, flex: 1 }]}>
                      {a.trainingTitle} — {a.quizTitle}
                    </Text>
                    <StatusPill label={`${a.percentage}%`} tone={a.passed ? 'ok' : 'danger'} />
                  </View>
                ))
              )}
            </SectionCard>
          </>
        )}
      </View>
    );
  }

  if (loadError && !data) {
    return (
      <SurfaceCard style={{ alignItems: 'center', paddingVertical: 32, gap: 10 }}>
        <Text style={{ color: theme.dangerText, fontSize: 13.5 }}>{loadError}</Text>
        <CoreButton label={t('common.retry')} size="sm" variant="primary" onPress={() => void load()} />
      </SurfaceCard>
    );
  }

  if (loading || !data) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="small" color={theme.primary} />
      </View>
    );
  }

  const ov = data.overview;

  const groupCols: DataTableColumn<AnalyticsOverviewResponse['complianceByGroup'][number]>[] = [
    {
      key: 'group',
      header: t('analytics.colGroup'),
      flex: 1.8,
      render: (r) => <Text style={[styles.bold, { color: theme.textPrimary }]}>{r.groupName}</Text>,
    },
    {
      key: 'members',
      header: t('analytics.colMembers'),
      width: 90,
      render: (r) => <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{r.memberCount}</Text>,
    },
    {
      key: 'assigned',
      header: t('analytics.colAssigned'),
      width: 110,
      render: (r) => (
        <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
          {r.completedCount}/{r.expectedCount}
        </Text>
      ),
    },
    {
      key: 'overdue',
      header: t('analytics.overdueLabel'),
      width: 100,
      render: (r) =>
        r.overdueCount > 0 ? (
          <StatusPill label={`${r.overdueCount}`} tone="danger" />
        ) : (
          <Text style={{ color: theme.textMuted, fontSize: 13 }}>0</Text>
        ),
    },
    {
      key: 'rate',
      header: t('analytics.colRate'),
      flex: 1.3,
      render: (r) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={[styles.miniTrack, { backgroundColor: theme.borderSubtle }]}>
            <View
              style={[
                styles.miniFill,
                {
                  width: `${r.complianceRate}%`,
                  backgroundColor:
                    r.complianceRate >= 80
                      ? theme.success
                      : r.complianceRate >= 50
                        ? theme.warning
                        : theme.danger,
                },
              ]}
            />
          </View>
          <StatusPill
            label={`${r.complianceRate}%`}
            tone={r.complianceRate >= 80 ? 'ok' : r.complianceRate >= 50 ? 'warn' : 'danger'}
          />
        </View>
      ),
    },
  ];

  const perfCols: DataTableColumn<AnalyticsOverviewResponse['trainingPerformance'][number]>[] = [
    {
      key: 'title',
      header: t('learning.colTraining'),
      flex: 2,
      render: (r) => (
        <View>
          <Text style={[styles.bold, { color: theme.textPrimary }]} numberOfLines={1}>
            {r.title}
          </Text>
          <Text style={{ color: theme.textMuted, fontSize: 11.5 }}>
            {t(`training.levels.${r.level}`)} · {r.stepCount} etapa(s)
          </Text>
        </View>
      ),
    },
    {
      key: 'learners',
      header: t('analytics.learnersCol'),
      width: 110,
      render: (r) => (
        <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
          {r.learnersCompleted}/{r.learnersStarted}
        </Text>
      ),
    },
    {
      key: 'completion',
      header: t('analytics.completionCol'),
      width: 105,
      render: (r) => (
        <StatusPill
          label={`${r.completionRate}%`}
          tone={r.completionRate >= 75 ? 'ok' : r.completionRate >= 40 ? 'warn' : 'neutral'}
        />
      ),
    },
    {
      key: 'quiz',
      header: t('analytics.avgScoreCol'),
      width: 100,
      render: (r) => (
        <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>
          {r.avgQuizScore !== null ? `${r.avgQuizScore}%` : '—'}
        </Text>
      ),
    },
    {
      key: 'rating',
      header: t('analytics.ratingCol'),
      width: 90,
      render: (r) => (
        <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
          {r.ratingCount > 0 ? `★ ${r.ratingAverage}` : '—'}
        </Text>
      ),
    },
    {
      key: 'certs',
      header: t('nav.certificates'),
      width: 95,
      render: (r) => <StatusPill label={`${r.certificatesCount}`} tone="primary" />,
    },
  ];

  const overdueCols: DataTableColumn<AnalyticsOverviewResponse['overdueItems'][number]>[] = [
    {
      key: 'training',
      header: t('learning.colTraining'),
      flex: 1.8,
      render: (r) => (
        <Text style={[styles.bold, { color: theme.textPrimary }]} numberOfLines={1}>
          {r.trainingTitle}
        </Text>
      ),
    },
    {
      key: 'target',
      header: t('assignments.colTarget'),
      flex: 1.4,
      render: (r) => <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{r.targetName}</Text>,
    },
    {
      key: 'pending',
      header: t('analytics.pendingCol'),
      width: 95,
      render: (r) => <StatusPill label={`${r.pendingCount}`} tone="warn" />,
    },
    {
      key: 'delay',
      header: t('analytics.overdueLabel'),
      width: 115,
      render: (r) => <StatusPill label={`${r.daysOverdue}d`} tone="danger" />,
    },
  ];

  const learnerCols: DataTableColumn<AnalyticsOverviewResponse['topLearners'][number]>[] = [
    {
      key: 'name',
      header: t('auth.name'),
      flex: 1.8,
      render: (r) => (
        <View>
          <Text style={[styles.bold, { color: theme.textPrimary }]}>{r.name}</Text>
          <Text style={{ color: theme.textMuted, fontSize: 12 }}>{r.email}</Text>
        </View>
      ),
    },
    {
      key: 'steps',
      header: t('analytics.completedSteps'),
      width: 110,
      render: (r) => <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{r.completedSteps}</Text>,
    },
    {
      key: 'certs',
      header: t('nav.certificates'),
      width: 100,
      render: (r) => <StatusPill label={`${r.certificatesCount}`} tone="ok" />,
    },
    {
      key: 'score',
      header: t('analytics.avgScoreCol'),
      width: 95,
      render: (r) => (
        <Text style={{ color: theme.textPrimary, fontSize: 13 }}>
          {r.avgScore !== null ? `${r.avgScore}%` : '—'}
        </Text>
      ),
    },
    {
      key: 'actions',
      header: t('learning.colActions'),
      width: 100,
      align: 'right',
      render: (r) => (
        <CoreButton
          label={t('analytics.dossierAction')}
          size="sm"
          variant="tonal"
          onPress={() => void openDossier(r.userId)}
        />
      ),
    },
  ];

  return (
    <View style={{ gap: 16 }}>
      <PageHeader title={t('analytics.title')} />

      {/* Global Analytics Filters */}
      <FilterBar>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          {PERIODS.map((p) => (
            <CoreButton
              key={p}
              label={`${p}d`}
              size="sm"
              variant={days === p ? 'primary' : 'default'}
              onPress={() => setDays(p)}
            />
          ))}
        </View>
        <AsyncCombobox
          mode="single"
          value={groupId}
          onChange={(val) => setGroupId(val)}
          fetcher={fetchGroupOptions}
          placeholder={t('analytics.filterByGroup')}
          style={{ minWidth: 220 }}
        />
        <AsyncCombobox
          mode="single"
          value={dossierUserId}
          onChange={(val) => {
            if (val) void openDossier(val);
          }}
          fetcher={fetchUserOptions}
          placeholder={t('analytics.openDossierPlaceholder')}
          style={{ minWidth: 240 }}
        />
      </FilterBar>

      {/* Primary KPI Grid */}
      <View style={styles.kpiGrid}>
        <KpiCard
          label={t('analytics.overallCompliance')}
          value={`${ov.overallComplianceRate}%`}
          icon="shield-checkmark-outline"
          accentColor={ov.overallComplianceRate >= 80 ? theme.success : theme.warning}
        />
        <KpiCard
          label={t('analytics.activeUsers')}
          value={ov.activeUsers}
          hint={`/ ${ov.totalUsers}`}
          icon="people-outline"
          accentColor={theme.primary}
        />
        <KpiCard
          label={t('analytics.publishedTrainings')}
          value={ov.publishedTrainings}
          hint={ov.draftTrainings > 0 ? `+${ov.draftTrainings} rasc.` : undefined}
          icon="book-outline"
          accentColor={theme.info}
        />
        <KpiCard
          label={t('analytics.certificatesIssued')}
          value={ov.certificatesIssued}
          icon="ribbon-outline"
          accentColor={theme.success}
        />
        <KpiCard
          label={t('analytics.avgQuizScore')}
          value={`${ov.avgQuizScore}%`}
          hint={`${ov.quizPassRate}% aprov.`}
          icon="school-outline"
          accentColor={theme.primary}
        />
        <KpiCard
          label={t('analytics.overdueLabel')}
          value={ov.overdueAssignments}
          icon="alarm-outline"
          accentColor={ov.overdueAssignments > 0 ? theme.danger : theme.success}
        />
        <KpiCard
          label={t('analytics.pendingReviews')}
          value={ov.pendingQuizReviews}
          icon="checkmark-done-outline"
          accentColor={ov.pendingQuizReviews > 0 ? theme.warning : theme.success}
        />
        <KpiCard
          label={t('analytics.unansweredQuestions')}
          value={ov.unansweredQuestions}
          icon="chatbubbles-outline"
          accentColor={ov.unansweredQuestions > 0 ? theme.warning : theme.info}
        />
      </View>

      {/* Activity Trend Bar Chart */}
      <SectionCard title={t('analytics.activityChartTitle', { days })} icon="bar-chart-outline">
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: theme.primary }]} />
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
              {t('analytics.completedSteps')}
            </Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: theme.info }]} />
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>{t('quiz.tabLabel')}</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: theme.success }]} />
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
              {t('nav.certificates')}
            </Text>
          </View>
        </View>

        <View style={styles.chartWrap}>
          {chartBars.map((bar) => {
            const totalHeight = Math.round((bar.total / maxBarValue) * 140);
            const stepsH = bar.total > 0 ? Math.round((bar.steps / bar.total) * totalHeight) : 0;
            const quizH = bar.total > 0 ? Math.round((bar.quizzes / bar.total) * totalHeight) : 0;
            const certH = Math.max(0, totalHeight - stepsH - quizH);
            return (
              <View key={bar.label} style={styles.barCol}>
                <Text style={{ fontSize: 10.5, color: theme.textMuted, marginBottom: 4 }}>
                  {bar.total > 0 ? bar.total : ''}
                </Text>
                <View style={[styles.barTrack, { backgroundColor: theme.bgElevated }]}>
                  {certH > 0 ? (
                    <View style={{ height: certH, width: '100%', backgroundColor: theme.success }} />
                  ) : null}
                  {quizH > 0 ? (
                    <View style={{ height: quizH, width: '100%', backgroundColor: theme.info }} />
                  ) : null}
                  {stepsH > 0 ? (
                    <View style={{ height: stepsH, width: '100%', backgroundColor: theme.primary }} />
                  ) : null}
                </View>
                <Text style={{ fontSize: 10, color: theme.textMuted, marginTop: 4 }} numberOfLines={1}>
                  {bar.label}
                </Text>
              </View>
            );
          })}
        </View>
      </SectionCard>

      {/* Two-column analytics grid: Department Compliance + Overdue Alerts */}
      <View style={[styles.twoCol, !isWide && styles.twoColStack]}>
        <View style={{ flex: 1.2, width: '100%' }}>
          <SectionCard title={t('analytics.complianceTitle')} icon="business-outline">
            <DataTable
              columns={groupCols}
              data={data.complianceByGroup}
              keyExtractor={(g) => g.groupId}
            />
          </SectionCard>
        </View>
        <View style={{ flex: 1, width: '100%' }}>
          <SectionCard title={t('analytics.overdueSectionTitle')} icon="alert-circle-outline">
            <DataTable
              columns={overdueCols}
              data={data.overdueItems}
              keyExtractor={(o) => o.assignmentId}
              emptyTitle={t('analytics.noOverdue')}
            />
          </SectionCard>
        </View>
      </View>

      {/* Training Performance */}
      <SectionCard title={t('analytics.trainingPerformanceTitle')} icon="trending-up-outline">
        <DataTable
          columns={perfCols}
          data={data.trainingPerformance}
          keyExtractor={(tr) => tr.trainingId}
        />
      </SectionCard>

      {/* Top Learners Ranking */}
      <SectionCard title={t('analytics.topLearnersTitle')} icon="trophy-outline">
        <DataTable
          columns={learnerCols}
          data={data.topLearners}
          keyExtractor={(l) => l.userId}
        />
      </SectionCard>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { paddingVertical: 48, alignItems: 'center' },
  bold: { fontSize: 13.5, fontWeight: '600' },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  dossierRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  legendRow: { flexDirection: 'row', gap: 16, flexWrap: 'wrap', marginBottom: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 2 },
  chartWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    height: 185,
    paddingTop: 8,
  },
  barCol: { flex: 1, alignItems: 'center' },
  barTrack: {
    width: '100%',
    maxWidth: 32,
    height: 140,
    borderRadius: 4,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  miniTrack: { flex: 1, height: 7, borderRadius: 4, overflow: 'hidden' },
  miniFill: { height: '100%', borderRadius: 4 },
  twoCol: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  twoColStack: { flexDirection: 'column' },
});
