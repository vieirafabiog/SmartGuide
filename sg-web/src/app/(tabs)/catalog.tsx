import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
import { trainingsService } from '../../services/trainings.service';
import type { Training, TrainingLevel } from '../../types/database';
import { TrainingCard } from '../../components/TrainingCard';
import {
  AsyncCombobox,
  fetchCategoryOptions,
} from '../../components/ui/AsyncCombobox';
import {
  CoreButton,
  CoreInput,
  FilterBar,
  PageHeader,
  SurfaceCard,
} from '../../components/ui/CoreUI';

const LEVELS: Array<TrainingLevel | 'all'> = ['all', 'beginner', 'intermediate', 'advanced'];

export default function CatalogScreen() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { theme } = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();

  const [trainings, setTrainings] = useState<Training[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedLevel, setSelectedLevel] = useState<TrainingLevel | 'all'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const canCreate = user?.role === 'admin' || user?.role === 'creator';
  const columnsCount = width >= 1400 ? 4 : width >= 1040 ? 3 : width >= 680 ? 2 : 1;

  const loadTrainings = useCallback(
    async (pageNum = 1, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const res = await trainingsService.listTrainingsPaginated({
          status: 'published',
          search: search.trim() || undefined,
          categoryId: selectedCategory || undefined,
          level: selectedLevel === 'all' ? undefined : selectedLevel,
          page: pageNum,
          pageSize: 12,
        });
        setTrainings((prev) => (append ? [...prev, ...res.trainings] : res.trainings));
        setHasMore(res.pagination.page < res.pagination.totalPages);
        setPage(pageNum);
      } catch {
        // ignore
      } finally {
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    },
    [search, selectedCategory, selectedLevel],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadTrainings(1, false);
    }, 200);
    return () => clearTimeout(timer);
  }, [loadTrainings]);

  return (
    <ScrollView
      style={[styles.page, { backgroundColor: theme.bgCanvas }]}
      contentContainerStyle={styles.pageContent}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void loadTrainings(1, false);
          }}
        />
      }
    >
      <PageHeader
        title={t('catalog.title')}
        actions={
          canCreate ? (
            <CoreButton
              label={t('learning.newTraining')}
              icon="add"
              variant="primary"
              onPress={() => router.push('/training/create' as any)}
            />
          ) : null
        }
      />

      <FilterBar>
        <CoreInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('catalog.searchPlaceholder')}
          style={styles.searchInput}
        />
        <AsyncCombobox
          mode="single"
          value={selectedCategory}
          onChange={(val) => setSelectedCategory(val)}
          fetcher={fetchCategoryOptions}
          placeholder={t('catalog.allCategories')}
          style={styles.comboBox}
        />
        <View style={styles.levelRow}>
          {LEVELS.map((lv) => (
            <CoreButton
              key={lv}
              label={lv === 'all' ? t('common.all') : t(`training.levels.${lv}`)}
              size="sm"
              variant={selectedLevel === lv ? 'primary' : 'default'}
              onPress={() => setSelectedLevel(lv)}
            />
          ))}
        </View>
      </FilterBar>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="small" color={theme.primary} />
        </View>
      ) : trainings.length === 0 ? (
        <SurfaceCard style={styles.emptyCard}>
          <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
            {t('catalog.emptyTitle')}
          </Text>
          <Text style={[styles.emptySub, { color: theme.textMuted }]}>
            {t('catalog.emptySubtitle')}
          </Text>
        </SurfaceCard>
      ) : (
        <>
          <View style={styles.grid}>
            {trainings.map((item) => (
              <View
                key={item.id}
                style={{
                  width:
                    columnsCount === 1
                      ? '100%'
                      : (`${100 / columnsCount - 1.2}%` as `${number}%`),
                }}
              >
                <TrainingCard
                  training={item}
                  onPress={() => router.push(`/training/${item.id}` as any)}
                />
              </View>
            ))}
          </View>

          {hasMore ? (
            <View style={styles.loadMoreRow}>
              <CoreButton
                label={loadingMore ? t('common.loading') : t('catalog.loadMore')}
                variant="default"
                disabled={loadingMore}
                onPress={() => void loadTrainings(page + 1, true)}
              />
            </View>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  pageContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 32 },
  searchInput: { flex: 1, minWidth: 220 },
  comboBox: { minWidth: 220 },
  levelRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  center: { paddingVertical: 48, alignItems: 'center' },
  emptyCard: { alignItems: 'center', paddingVertical: 40, gap: 6 },
  emptyTitle: { fontSize: 15, fontWeight: '600' },
  emptySub: { fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  loadMoreRow: { alignItems: 'center', marginTop: 20 },
});
