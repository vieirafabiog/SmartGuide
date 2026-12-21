import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { AccessDeniedView } from '../../../components/AccessDeniedView';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { formatLocalizedDate, translateApiError } from '../../../i18n/errorMapper';
import { ApiError } from '../../../services/apiClient';
import {
  progressService,
  type TrainingUserProgressDetail,
  type TrainingUserProgressItem,
  type TrainingUsersProgressReport,
  type UserProgressSortBy,
  type UserProgressStatus,
} from '../../../services/progress.service';
import { trainingsService } from '../../../services/trainings.service';
import type { Training } from '../../../types/database';
import { canManageTrainingOwnership } from '../../../utils/permissions';
import {
  CoreButton,
  CoreInput,
  CoreModal,
  DataTable,
  FilterBar,
  KpiCard,
  PageHeader,
  StatusPill,
  type DataTableColumn,
} from '../../../components/ui/CoreUI';

type StatusFilter = 'all' | UserProgressStatus;
const PAGE_SIZE = 20;

export default function TrainingProgressScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const { theme } = useTheme();

  const [training, setTraining] = useState<Training | null>(null);
  const [report, setReport] = useState<TrainingUsersProgressReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<UserProgressSortBy>('percentage');
  const [page, setPage] = useState(1);
  const [exportingCsv, setExportingCsv] = useState(false);

  const [selectedUserItem, setSelectedUserItem] = useState<TrainingUserProgressItem | null>(null);
  const [userDetail, setUserDetail] = useState<TrainingUserProgressDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const hasLoadedOnceRef = useRef(false);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/(auth)/login' as never);
    }
  }, [authLoading, user, router]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadTrainingHeader = useCallback(async () => {
    if (!id || authLoading || !user) return;
    try {
      const data = await trainingsService.getTrainingById(id);
      setTraining(data);
      if (!canManageTrainingOwnership(user, data)) {
        setAccessDenied(true);
        setLoading(false);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setAccessDenied(true);
        setLoading(false);
      }
    }
  }, [id, authLoading, user]);

  const loadReport = useCallback(async () => {
    if (!id || authLoading || !user || accessDenied) return;
    try {
      if (!hasLoadedOnceRef.current) setLoading(true);
      setErrorMessage(null);
      const data = await progressService.getTrainingUsersProgress(id, {
        page,
        pageSize: PAGE_SIZE,
        search: debouncedSearch,
        status: statusFilter,
        sortBy,
      });
      hasLoadedOnceRef.current = true;
      setReport(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setAccessDenied(true);
        setReport(null);
      } else {
        setErrorMessage(translateApiError(err, 'training.progressReport.loadError'));
      }
    } finally {
      setLoading(false);
    }
  }, [id, authLoading, user, accessDenied, page, debouncedSearch, statusFilter, sortBy]);

  useEffect(() => {
    void loadTrainingHeader();
  }, [loadTrainingHeader]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handleOpenUserDetail = async (item: TrainingUserProgressItem) => {
    if (!id) return;
    setSelectedUserItem(item);
    setUserDetail(null);
    setLoadingDetail(true);
    try {
      const detail = await progressService.getUserProgressDetail(id, item.userId);
      setUserDetail(detail);
    } catch (err) {
      setErrorMessage(translateApiError(err, 'training.progressReport.loadError'));
      setSelectedUserItem(null);
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleExportCsv = async () => {
    if (!id || Platform.OS !== 'web') return;
    setExportingCsv(true);
    try {
      const csv = await progressService.downloadProgressCsv(id);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `progresso-${id}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMessage(translateApiError(err, 'training.progressReport.exportError'));
    } finally {
      setExportingCsv(false);
    }
  };

  if (authLoading || !user) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bgCanvas }]}>
        <ActivityIndicator size="small" color={theme.primary} />
      </View>
    );
  }

  if (accessDenied) {
    return (
      <AccessDeniedView
        backHref={id ? `/training/${id}` : '/'}
        backLabel={t('training.progressReport.backToTraining')}
      />
    );
  }

  const renderStatus = (status: UserProgressStatus) => {
    if (status === 'completed') {
      return <StatusPill label={t('training.progressReport.statusCompleted')} tone="ok" />;
    }
    if (status === 'in_progress') {
      return <StatusPill label={t('training.progressReport.statusInProgress')} tone="warn" />;
    }
    return <StatusPill label={t('training.progressReport.statusNotStarted')} tone="neutral" />;
  };

  const columns: DataTableColumn<TrainingUserProgressItem>[] = [
    {
      key: 'user',
      header: t('auth.name'),
      flex: 2,
      render: (row) => (
        <View>
          <Text style={[styles.rowTitle, { color: theme.textPrimary }]} numberOfLines={1}>
            {row.name}
          </Text>
          <Text style={[styles.rowSub, { color: theme.textMuted }]} numberOfLines={1}>
            {row.email}
          </Text>
        </View>
      ),
    },
    {
      key: 'progress',
      header: t('learning.colProgress'),
      flex: 1.4,
      render: (row) => (
        <View style={styles.progressCell}>
          <View style={[styles.progressTrack, { backgroundColor: theme.bgElevated }]}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${row.percentage}%`,
                  backgroundColor: row.status === 'completed' ? theme.success : theme.primary,
                },
              ]}
            />
          </View>
          <Text style={[styles.progressText, { color: theme.textSecondary }]}>
            {row.percentage}% ({row.completedSteps}/{row.totalSteps})
          </Text>
        </View>
      ),
    },
    {
      key: 'status',
      header: t('learning.colStatus'),
      width: 125,
      render: (row) => renderStatus(row.status),
    },
    {
      key: 'activity',
      header: t('common.updatedAt'),
      width: 140,
      render: (row) => (
        <Text style={[styles.cellText, { color: theme.textSecondary }]}>
          {row.lastActivityAt ? formatLocalizedDate(row.lastActivityAt) : '—'}
        </Text>
      ),
    },
    {
      key: 'actions',
      header: t('learning.colActions'),
      width: 110,
      align: 'right',
      render: (row) => (
        <CoreButton
          icon="eye-outline"
          size="sm"
          variant="ghost"
          onPress={() => void handleOpenUserDetail(row)}
        />
      ),
    },
  ];

  const summary = report?.summary;

  return (
    <ScrollView
      style={[styles.page, { backgroundColor: theme.bgCanvas }]}
      contentContainerStyle={styles.pageContent}
    >
      <View style={styles.backRow}>
        <CoreButton
          label={t('training.progressReport.backToTraining')}
          icon="arrow-back"
          size="sm"
          variant="ghost"
          onPress={() => router.back()}
        />
      </View>

      <PageHeader
        title={t('training.progressReport.title')}
        subtitle={training?.title}
        actions={
          Platform.OS === 'web' && report ? (
            <CoreButton
              label={t('training.progressReport.exportCsv')}
              icon="download-outline"
              variant="default"
              disabled={exportingCsv}
              onPress={() => void handleExportCsv()}
            />
          ) : null
        }
      />

      {errorMessage ? (
        <View
          style={[
            styles.errorBox,
            { backgroundColor: theme.dangerBg, borderColor: theme.dangerBorder },
          ]}
        >
          <Text style={{ color: theme.dangerText, fontSize: 13 }}>{errorMessage}</Text>
        </View>
      ) : null}

      {summary ? (
        <View style={styles.kpiGrid}>
          <KpiCard
            label={t('training.progressReport.totalUsers')}
            value={summary.totalUsers}
            icon="people-outline"
            accentColor={theme.info}
          />
          <KpiCard
            label={t('training.progressReport.completedUsers')}
            value={summary.completedUsers}
            icon="checkmark-circle-outline"
            accentColor={theme.success}
          />
          <KpiCard
            label={t('training.progressReport.inProgressUsers')}
            value={summary.inProgressUsers}
            icon="time-outline"
            accentColor={theme.warning}
          />
          <KpiCard
            label={t('training.progressReport.notStartedUsers')}
            value={summary.notStartedUsers}
            icon="ellipse-outline"
            accentColor={theme.textMuted}
          />
          <KpiCard
            label={t('training.progressReport.averageProgress')}
            value={`${summary.averagePercentage}%`}
            icon="stats-chart-outline"
            accentColor={theme.primary}
          />
        </View>
      ) : null}

      <FilterBar>
        <CoreInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={t('training.progressReport.searchPlaceholder')}
          style={styles.searchInput}
        />
        {(
          [
            { key: 'all', label: t('common.all') },
            { key: 'completed', label: t('training.progressReport.statusCompleted') },
            { key: 'in_progress', label: t('training.progressReport.statusInProgress') },
            { key: 'not_started', label: t('training.progressReport.statusNotStarted') },
          ] as Array<{ key: StatusFilter; label: string }>
        ).map((chip) => {
          const active = statusFilter === chip.key;
          return (
            <Pressable
              key={chip.key}
              onPress={() => {
                setStatusFilter(chip.key);
                setPage(1);
              }}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? theme.primary : theme.bgSurface,
                  borderColor: active ? theme.primary : theme.borderDefault,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: active ? theme.onPrimary : theme.textSecondary },
                ]}
              >
                {chip.label}
              </Text>
            </Pressable>
          );
        })}

        {(
          [
            { key: 'percentage', label: t('training.progressReport.sortPercentage') },
            { key: 'lastActivity', label: t('training.progressReport.sortLastActivity') },
            { key: 'name', label: t('training.progressReport.sortName') },
          ] as Array<{ key: UserProgressSortBy; label: string }>
        ).map((s) => {
          const active = sortBy === s.key;
          return (
            <Pressable
              key={s.key}
              onPress={() => setSortBy(s.key)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? theme.primaryContainer : theme.bgSurface,
                  borderColor: active ? theme.primaryBorder : theme.borderSubtle,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: active ? theme.onPrimaryContainer : theme.textMuted },
                ]}
              >
                {s.label}
              </Text>
            </Pressable>
          );
        })}
      </FilterBar>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="small" color={theme.primary} />
        </View>
      ) : (
        <DataTable
          columns={columns}
          data={report?.users ?? []}
          keyExtractor={(r) => r.userId}
        />
      )}

      <CoreModal
        visible={Boolean(selectedUserItem)}
        title={selectedUserItem?.name ?? ''}
        onClose={() => setSelectedUserItem(null)}
        footer={
          <CoreButton
            label={t('common.close')}
            variant="default"
            onPress={() => setSelectedUserItem(null)}
          />
        }
      >
        {loadingDetail ? (
          <ActivityIndicator size="small" color={theme.primary} />
        ) : userDetail ? (
          <View style={{ gap: 10 }}>
            {userDetail.summary.steps.map((step, idx) => (
              <View
                key={step.stepId}
                style={[
                  styles.stepRow,
                  { borderBottomColor: theme.borderSubtle },
                ]}
              >
                <Ionicons
                  name={step.completed ? 'checkmark-circle' : 'ellipse-outline'}
                  size={18}
                  color={step.completed ? theme.success : theme.textMuted}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowTitle, { color: theme.textPrimary }]}>
                    {idx + 1}. {step.title}
                  </Text>
                  <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                    {step.completed && step.completedAt
                      ? formatLocalizedDate(step.completedAt)
                      : t('training.progressReport.pendingStep')}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </CoreModal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  pageContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 32 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 40 },
  backRow: { marginBottom: 4, alignItems: 'flex-start' },
  errorBox: { padding: 10, borderRadius: 6, borderWidth: 1, marginBottom: 12 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 14 },
  searchInput: { flex: 1, minWidth: 220, maxWidth: 340 },
  chip: {
    minHeight: 34,
    paddingHorizontal: 11,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
  },
  chipText: { fontSize: 12.5, fontWeight: '500' },
  rowTitle: { fontSize: 13.5, fontWeight: '600' },
  rowSub: { fontSize: 12 },
  cellText: { fontSize: 13 },
  progressCell: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  progressTrack: { flex: 1, height: 6, borderRadius: 999, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 999 },
  progressText: { fontSize: 12, minWidth: 72 },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
  },
});
