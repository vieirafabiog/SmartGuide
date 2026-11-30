// ==============================================================================
// Tela: Relatório de Progresso por Usuário (TrainingProgressScreen)
// Exclusiva para proprietários do treinamento (admin, criador ou owner)
// ==============================================================================

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { AccessDeniedView } from '../../../components/AccessDeniedView';
import { Footer } from '../../../components/Footer';
import { Header } from '../../../components/Header';
import { colors } from '../../../constants/colors';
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

type StatusFilter = 'all' | UserProgressStatus;

const PAGE_SIZE = 20;

export default function TrainingProgressScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, isLoading: authLoading } = useAuth();

  const [training, setTraining] = useState<Training | null>(null);
  const [report, setReport] = useState<TrainingUsersProgressReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshingList, setRefreshingList] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<UserProgressSortBy>('percentage');
  const [page, setPage] = useState(1);

  const [exportingCsv, setExportingCsv] = useState(false);

  // Modal de detalhamento etapa por etapa
  const [selectedUserItem, setSelectedUserItem] = useState<TrainingUserProgressItem | null>(null);
  const [userDetail, setUserDetail] = useState<TrainingUserProgressDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const hasLoadedOnceRef = useRef(false);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/(auth)/login' as never);
    }
  }, [authLoading, user, router]);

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
      else setRefreshingList(true);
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
      setRefreshingList(false);
    }
  }, [id, authLoading, user, accessDenied, page, debouncedSearch, statusFilter, sortBy]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadTrainingHeader();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadTrainingHeader]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadReport();
      }
    });
    return () => {
      cancelled = true;
    };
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
    if (!id || exportingCsv) return;
    try {
      setExportingCsv(true);
      const csvText = await progressService.downloadProgressCsv(id);
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `smart-guide-progress-${id}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      setErrorMessage(translateApiError(err, 'training.progressReport.exportError'));
    } finally {
      setExportingCsv(false);
    }
  };

  const getStatusMeta = (status: UserProgressStatus) => {
    switch (status) {
      case 'completed':
        return {
          label: t('training.progressReport.statusCompleted'),
          bg: '#DCFCE7',
          fg: '#15803D',
        };
      case 'in_progress':
        return {
          label: t('training.progressReport.statusInProgress'),
          bg: colors.primaryLight,
          fg: colors.primaryHover,
        };
      default:
        return {
          label: t('training.progressReport.statusNotStarted'),
          bg: '#F1F5F9',
          fg: colors.textSecondary,
        };
    }
  };

  const bottomPadding = Platform.OS !== 'web' ? insets.bottom + 24 : 32;

  if (authLoading || !user) {
    return (
      <View style={styles.screen}>
        <Header />
        <View style={styles.centeredBox}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
        <Footer />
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

  return (
    <View style={styles.screen}>
      <Header />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}
      >
        <View style={styles.topRow}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={18} color={colors.text} />
            <Text style={styles.backBtnText}>{t('training.progressReport.backToTraining')}</Text>
          </TouchableOpacity>

          {Platform.OS === 'web' && report && (
            <TouchableOpacity
              style={styles.exportBtn}
              onPress={() => void handleExportCsv()}
              disabled={exportingCsv}
            >
              {exportingCsv ? (
                <ActivityIndicator size="small" color={colors.primaryHover} />
              ) : (
                <Ionicons name="download-outline" size={16} color={colors.primaryHover} />
              )}
              <Text style={styles.exportBtnText}>
                {t('training.progressReport.exportCsv')}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.headerBlock}>
          <Text style={styles.pageTitle}>{t('training.progressReport.title')}</Text>
          {training?.title && <Text style={styles.pageSubtitle}>{training.title}</Text>}
        </View>

        {errorMessage && (
          <View style={styles.errorBanner}>
            <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        )}

        {loading && !report ? (
          <View style={styles.centeredBox}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.mutedText}>{t('training.progressReport.loading')}</Text>
          </View>
        ) : report ? (
          <>
            {/* KPIs Resumo da Turma */}
            <View style={styles.kpiGrid}>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabel}>{t('training.progressReport.kpiTotalUsers')}</Text>
                <Text style={styles.kpiValue}>{report.summary.totalUsers}</Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabel}>{t('training.progressReport.kpiCompleted')}</Text>
                <Text style={[styles.kpiValue, { color: '#15803D' }]}>
                  {report.summary.completedUsers}
                </Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabel}>{t('training.progressReport.kpiInProgress')}</Text>
                <Text style={[styles.kpiValue, { color: colors.primaryHover }]}>
                  {report.summary.inProgressUsers}
                </Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabel}>{t('training.progressReport.kpiNotStarted')}</Text>
                <Text style={[styles.kpiValue, { color: colors.textSecondary }]}>
                  {report.summary.notStartedUsers}
                </Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabel}>{t('training.progressReport.kpiAverage')}</Text>
                <Text style={[styles.kpiValue, { color: colors.primary }]}>
                  {report.summary.averagePercentage}%
                </Text>
              </View>
            </View>

            {/* Busca e Filtros */}
            <View style={styles.controlsCard}>
              <View style={styles.searchBox}>
                <Ionicons name="search-outline" size={18} color={colors.textSecondary} />
                <TextInput
                  style={styles.searchInput}
                  placeholder={t('training.progressReport.searchPlaceholder')}
                  placeholderTextColor={colors.textMuted}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity onPress={() => setSearchQuery('')}>
                    <Ionicons name="close-circle" size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.filterRow}>
                {(
                  [
                    { key: 'all', label: t('training.progressReport.filterAll') },
                    { key: 'completed', label: t('training.progressReport.statusCompleted') },
                    { key: 'in_progress', label: t('training.progressReport.statusInProgress') },
                    { key: 'not_started', label: t('training.progressReport.statusNotStarted') },
                  ] as const
                ).map((chip) => {
                  const active = statusFilter === chip.key;
                  return (
                    <TouchableOpacity
                      key={chip.key}
                      style={[styles.chip, active ? styles.chipActive : null]}
                      onPress={() => {
                        setStatusFilter(chip.key);
                        setPage(1);
                      }}
                    >
                      <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>
                        {chip.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.sortRow}>
                <Text style={styles.sortLabel}>{t('training.progressReport.sortLabel')}:</Text>
                {(
                  [
                    { key: 'percentage', label: t('training.progressReport.sortPercentage') },
                    { key: 'lastActivity', label: t('training.progressReport.sortRecent') },
                    { key: 'name', label: t('training.progressReport.sortName') },
                  ] as const
                ).map((opt) => {
                  const active = sortBy === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      style={[styles.sortChip, active ? styles.sortChipActive : null]}
                      onPress={() => {
                        setSortBy(opt.key);
                        setPage(1);
                      }}
                    >
                      <Text
                        style={[styles.sortChipText, active ? styles.sortChipTextActive : null]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Lista de Usuários */}
            {refreshingList ? (
              <View style={styles.centeredBox}>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
            ) : report.users.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="people-outline" size={40} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>{t('training.progressReport.emptyTitle')}</Text>
                <Text style={styles.emptyDesc}>{t('training.progressReport.emptyDesc')}</Text>
              </View>
            ) : (
              <View style={styles.userList}>
                {report.users.map((item) => {
                  const badge = getStatusMeta(item.status);
                  const initials = item.name
                    .split(' ')
                    .slice(0, 2)
                    .map((p) => p[0]?.toUpperCase() || '')
                    .join('');

                  return (
                    <TouchableOpacity
                      key={item.userId}
                      style={styles.userCard}
                      activeOpacity={0.75}
                      onPress={() => void handleOpenUserDetail(item)}
                    >
                      <View style={styles.userTopRow}>
                        <View style={styles.userIdentity}>
                          <View style={styles.avatar}>
                            <Text style={styles.avatarText}>{initials || 'U'}</Text>
                          </View>
                          <View style={styles.userNameBlock}>
                            <Text style={styles.userName} numberOfLines={1}>
                              {item.name}
                            </Text>
                            <Text style={styles.userEmail} numberOfLines={1}>
                              {item.email}
                            </Text>
                          </View>
                        </View>

                        <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                          <Text style={[styles.statusBadgeText, { color: badge.fg }]}>
                            {badge.label}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.progressSection}>
                        <View style={styles.progressBarTrack}>
                          <View
                            style={[
                              styles.progressBarFill,
                              {
                                width: `${item.percentage}%`,
                                backgroundColor:
                                  item.status === 'completed' ? '#16A34A' : colors.primary,
                              },
                            ]}
                          />
                        </View>
                        <Text style={styles.progressPct}>{item.percentage}%</Text>
                      </View>

                      <View style={styles.userMetaRow}>
                        <Text style={styles.metaText}>
                          {t('training.progressReport.stepsRatio', {
                            completed: item.completedSteps,
                            total: item.totalSteps,
                          })}
                        </Text>
                        <Text style={styles.metaText}>
                          {item.lastActivityAt
                            ? t('training.progressReport.lastActivity', {
                                date: formatLocalizedDate(item.lastActivityAt),
                              })
                            : t('training.progressReport.noActivity')}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {/* Paginação */}
            {report.pagination.totalPages > 1 && (
              <View style={styles.paginationRow}>
                <TouchableOpacity
                  style={[styles.pageBtn, page <= 1 ? styles.pageBtnDisabled : null]}
                  disabled={page <= 1}
                  onPress={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <Ionicons name="chevron-back" size={16} color={colors.text} />
                  <Text style={styles.pageBtnText}>{t('common.previous')}</Text>
                </TouchableOpacity>

                <Text style={styles.pageIndicator}>
                  {page} / {report.pagination.totalPages}
                </Text>

                <TouchableOpacity
                  style={[
                    styles.pageBtn,
                    page >= report.pagination.totalPages ? styles.pageBtnDisabled : null,
                  ]}
                  disabled={page >= report.pagination.totalPages}
                  onPress={() => setPage((p) => p + 1)}
                >
                  <Text style={styles.pageBtnText}>{t('common.next')}</Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.text} />
                </TouchableOpacity>
              </View>
            )}
          </>
        ) : null}
      </ScrollView>

      {/* Modal de Detalhamento por Etapa */}
      <Modal
        visible={selectedUserItem !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedUserItem(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleBlock}>
                <Text style={styles.modalTitle} numberOfLines={1}>
                  {selectedUserItem?.name}
                </Text>
                <Text style={styles.modalSubtitle} numberOfLines={1}>
                  {selectedUserItem?.email}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setSelectedUserItem(null)}
              >
                <Ionicons name="close" size={20} color={colors.text} />
              </TouchableOpacity>
            </View>

            {loadingDetail ? (
              <View style={styles.centeredBox}>
                <ActivityIndicator size="large" color={colors.primary} />
              </View>
            ) : userDetail ? (
              <ScrollView style={styles.modalList}>
                <Text style={styles.modalSummaryLine}>
                  {t('training.progressReport.detailSummary', {
                    completed: userDetail.summary.completedSteps,
                    total: userDetail.summary.totalSteps,
                    percent: userDetail.summary.percentage,
                  })}
                </Text>
                {userDetail.summary.steps.map((step, idx) => (
                  <View key={step.stepId} style={styles.stepRow}>
                    <Ionicons
                      name={step.completed ? 'checkmark-circle' : 'ellipse-outline'}
                      size={20}
                      color={step.completed ? '#16A34A' : colors.textMuted}
                    />
                    <View style={styles.stepInfo}>
                      <Text style={styles.stepTitle}>
                        {idx + 1}. {step.title}
                      </Text>
                      <Text style={styles.stepDate}>
                        {step.completed && step.completedAt
                          ? t('training.progressReport.completedOn', {
                              date: formatLocalizedDate(step.completedAt),
                            })
                          : t('training.progressReport.pendingStep')}
                      </Text>
                    </View>
                  </View>
                ))}
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>

      <Footer />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: 16,
    maxWidth: 980,
    width: '100%',
    alignSelf: 'center',
    gap: 14,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 6,
  },
  exportBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primaryHover,
  },
  headerBlock: {
    gap: 4,
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.text,
  },
  pageSubtitle: {
    fontSize: 14,
    color: colors.textSecondary,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: 8,
    padding: 12,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: colors.danger,
    fontWeight: '500',
  },
  centeredBox: {
    padding: 36,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  mutedText: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  kpiCard: {
    flexGrow: 1,
    minWidth: 135,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 10,
    padding: 14,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
    textTransform: 'uppercase',
  },
  kpiValue: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.text,
    marginTop: 4,
  },
  controlsCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 10,
    padding: 14,
    gap: 12,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.background,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: colors.text,
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: colors.surface,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
  sortRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  sortLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  sortChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: colors.background,
  },
  sortChipActive: {
    backgroundColor: colors.primaryLight,
  },
  sortChipText: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  sortChipTextActive: {
    color: colors.primaryHover,
    fontWeight: '700',
  },
  emptyCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 10,
    padding: 36,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  emptyDesc: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  userList: {
    gap: 10,
  },
  userCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 10,
    padding: 14,
    gap: 10,
  },
  userTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  userIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.primaryHover,
  },
  userNameBlock: {
    flex: 1,
    minWidth: 0,
  },
  userName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  userEmail: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  statusBadge: {
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  progressSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  progressBarTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 4,
  },
  progressPct: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
    minWidth: 38,
    textAlign: 'right',
  },
  userMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  metaText: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  paginationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingVertical: 8,
  },
  pageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: colors.surface,
  },
  pageBtnDisabled: {
    opacity: 0.45,
  },
  pageBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  pageIndicator: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '80%',
    backgroundColor: colors.surface,
    borderRadius: 12,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
    gap: 10,
  },
  modalTitleBlock: {
    flex: 1,
    minWidth: 0,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  modalSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  modalCloseBtn: {
    padding: 4,
  },
  modalList: {
    padding: 16,
  },
  modalSummaryLine: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primaryHover,
    marginBottom: 12,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  stepInfo: {
    flex: 1,
    gap: 2,
  },
  stepTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  stepDate: {
    fontSize: 12,
    color: colors.textSecondary,
  },
});
