import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { trainingsService } from '../../services/trainings.service';
import { lmsService } from '../../services/lms.service';
import { translateApiError } from '../../i18n/errorMapper';
import type { Training, TrainingLevel, TrainingStatus } from '../../types/database';
import {
  canCreateTraining,
  canEditTraining,
  canManageTrainingOwnership,
} from '../../utils/permissions';
import { showAlert, showConfirm } from '../../utils/dialog';
import {
  AsyncCombobox,
  fetchCategoryOptions,
} from '../../components/ui/AsyncCombobox';
import {
  CoreButton,
  CoreInput,
  CoreModal,
  DataTable,
  FilterBar,
  PageHeader,
  StatusPill,
  type DataTableColumn,
} from '../../components/ui/CoreUI';

export default function MyTrainingsScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { user } = useAuth();
  const router = useRouter();

  const [trainings, setTrainings] = useState<Training[]>([]);
  const [statusFilter, setStatusFilter] = useState<TrainingStatus | 'all'>('all');
  const [levelFilter, setLevelFilter] = useState<TrainingLevel | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [selectedSgFile, setSelectedSgFile] = useState<
    File | { uri: string; name: string; size?: number; type?: string } | null
  >(null);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handlePickSgFile = async () => {
    if (Platform.OS === 'web') {
      fileInputRef.current?.click();
      return;
    }
    const res = await DocumentPicker.getDocumentAsync({
      type: '*/*',
      copyToCacheDirectory: true,
    });
    if (!res.canceled && res.assets?.[0]) {
      const a = res.assets[0];
      setSelectedSgFile({ uri: a.uri, name: a.name, size: a.size, type: a.mimeType });
    }
  };

  const handleImportSg = async () => {
    if (!selectedSgFile) return;
    setImporting(true);
    try {
      const res = await lmsService.importSgFile(selectedSgFile);
      setImportOpen(false);
      setSelectedSgFile(null);
      showAlert(t('common.success'), t('sgPackage.importSuccess'));
      router.push(`/training/${res.training.id}/edit` as any);
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setImporting(false);
    }
  };

  const canCreate = canCreateTraining(user);

  const load = useCallback(async () => {
    try {
      const list = await trainingsService.getTrainings({
        pageSize: 100,
      });
      setTrainings(list.filter((item) => canEditTraining(user, item)));
    } catch {
      // ignore
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const filtered = useMemo(() => {
    return trainings.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (levelFilter !== 'all' && (item.level ?? 'beginner') !== levelFilter) return false;
      if (categoryFilter && !(item.categories || []).some((c) => c.id === categoryFilter)) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (!item.title.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [trainings, statusFilter, levelFilter, categoryFilter, search]);

  const handleDelete = (item: Training) => {
    showConfirm(t('common.delete'), `"${item.title}"?`, async () => {
      try {
        await trainingsService.deleteTraining(item.id);
        await load();
      } catch (err) {
        showAlert(t('common.error'), translateApiError(err));
      }
    });
  };

  const renderStatus = (status: TrainingStatus) => {
    if (status === 'published') return <StatusPill label={t('training.status.published')} tone="ok" />;
    if (status === 'draft') return <StatusPill label={t('training.status.draft')} tone="warn" />;
    return <StatusPill label={t('training.status.archived')} tone="neutral" />;
  };

  const columns: DataTableColumn<Training>[] = [
    {
      key: 'title',
      header: t('learning.colTraining'),
      flex: 2.2,
      render: (row) => (
        <View style={{ gap: 2 }}>
          <Text style={[styles.rowTitle, { color: theme.textPrimary }]} numberOfLines={1}>
            {row.title}
          </Text>
          {row.categories && row.categories.length > 0 ? (
            <Text style={[styles.rowSub, { color: theme.textMuted }]} numberOfLines={1}>
              {row.categories.map((c) => c.name).join(' · ')}
            </Text>
          ) : null}
        </View>
      ),
    },
    {
      key: 'status',
      header: t('learning.colStatus'),
      width: 115,
      render: (row) => renderStatus(row.status),
    },
    {
      key: 'visibility',
      header: t('training.create.visibilityLabel'),
      width: 110,
      render: (row) => (
        <StatusPill
          label={row.is_public ? t('training.visibility.public') : t('training.visibility.private')}
          tone="neutral"
        />
      ),
    },
    {
      key: 'steps',
      header: t('training.edit.stepsTab'),
      width: 85,
      render: (row) => (
        <Text style={[styles.cellText, { color: theme.textSecondary }]}>
          {row.total_steps ?? 0}
        </Text>
      ),
    },
    {
      key: 'actions',
      header: t('learning.colActions'),
      width: 280,
      align: 'right',
      render: (row) => {
        const isOwner = canManageTrainingOwnership(user, row);
        return (
          <View style={styles.actions}>
            <CoreButton
              icon="eye-outline"
              size="sm"
              variant="ghost"
              onPress={() => router.push(`/training/${row.id}` as any)}
            />
            <CoreButton
              label={t('common.edit')}
              icon="create-outline"
              size="sm"
              variant="ghost"
              onPress={() => router.push(`/training/${row.id}/edit` as any)}
            />
            {isOwner ? (
              <>
                <CoreButton
                  icon="bar-chart-outline"
                  size="sm"
                  variant="ghost"
                  onPress={() => router.push(`/training/${row.id}/progress` as any)}
                />
                <CoreButton
                  icon="share-social-outline"
                  size="sm"
                  variant="ghost"
                  onPress={() => router.push(`/training/${row.id}/share` as any)}
                />
                <CoreButton
                  label={t('common.delete')}
                  size="sm"
                  variant="danger"
                  onPress={() => handleDelete(row)}
                />
              </>
            ) : null}
          </View>
        );
      },
    },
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
            void load();
          }}
        />
      }
    >
      <PageHeader
        title={t('nav.myCourses')}
        actions={
          canCreate ? (
            <>
              <CoreButton
                label={t('sgPackage.importBtn')}
                icon="cloud-upload-outline"
                variant="default"
                onPress={() => setImportOpen(true)}
              />
              <CoreButton
                label={t('learning.newTraining')}
                icon="add"
                variant="primary"
                onPress={() => router.push('/training/create' as any)}
              />
            </>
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
          value={categoryFilter}
          onChange={(val) => setCategoryFilter(val)}
          fetcher={fetchCategoryOptions}
          placeholder={t('catalog.allCategories')}
          style={{ minWidth: 200 }}
        />
        {(
          [
            { key: 'all', label: t('common.all') },
            { key: 'published', label: t('training.status.published') },
            { key: 'draft', label: t('training.status.draft') },
            { key: 'archived', label: t('training.status.archived') },
          ] as Array<{ key: TrainingStatus | 'all'; label: string }>
        ).map((chip) => {
          const active = statusFilter === chip.key;
          return (
            <Pressable
              key={chip.key}
              onPress={() => setStatusFilter(chip.key)}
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
          ['all', 'beginner', 'intermediate', 'advanced'] as Array<TrainingLevel | 'all'>
        ).map((lv) => (
          <CoreButton
            key={lv}
            label={lv === 'all' ? t('training.levelLabel') : t(`training.levels.${lv}`)}
            size="sm"
            variant={levelFilter === lv ? 'tonal' : 'ghost'}
            onPress={() => setLevelFilter(lv)}
          />
        ))}
      </FilterBar>

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator size="small" color={theme.primary} />
        </View>
      ) : (
        <DataTable columns={columns} data={filtered} keyExtractor={(r) => r.id} />
      )}

      <CoreModal
        visible={importOpen}
        title={t('sgPackage.importTitle')}
        onClose={() => {
          setImportOpen(false);
          setSelectedSgFile(null);
        }}
        footer={
          <>
            <CoreButton
              label={t('common.cancel')}
              variant="default"
              onPress={() => {
                setImportOpen(false);
                setSelectedSgFile(null);
              }}
            />
            <CoreButton
              label={importing ? t('common.saving') : t('sgPackage.importBtn')}
              icon="cloud-upload-outline"
              variant="primary"
              disabled={importing || !selectedSgFile}
              onPress={() => void handleImportSg()}
            />
          </>
        }
      >
        <View style={{ gap: 12 }}>
          <Text style={{ color: theme.textSecondary, fontSize: 13.5 }}>
            {t('sgPackage.importFileHint')}
          </Text>

          {Platform.OS === 'web' ? (
            <input
              ref={fileInputRef}
              type="file"
              accept=".sg,application/octet-stream,application/zip"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                setSelectedSgFile(file);
                e.target.value = '';
              }}
            />
          ) : null}

          <Pressable
            onPress={() => void handlePickSgFile()}
            style={{
              borderWidth: 1.5,
              borderStyle: 'dashed',
              borderColor: selectedSgFile ? theme.primary : theme.borderStrong,
              backgroundColor: selectedSgFile ? theme.primaryContainer : theme.bgInput,
              borderRadius: 8,
              padding: 24,
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Ionicons
              name={selectedSgFile ? 'document-attach' : 'cloud-upload-outline'}
              size={30}
              color={selectedSgFile ? theme.primary : theme.textMuted}
            />
            <Text style={{ color: theme.textPrimary, fontSize: 14, fontWeight: '600' }}>
              {selectedSgFile ? selectedSgFile.name : t('sgPackage.selectFileBtn')}
            </Text>
            {selectedSgFile && 'size' in selectedSgFile && selectedSgFile.size ? (
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                {(selectedSgFile.size / 1024).toFixed(1)} KB
              </Text>
            ) : (
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>.sg</Text>
            )}
          </Pressable>
        </View>
      </CoreModal>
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
  searchInput: { flex: 1, minWidth: 220, maxWidth: 360 },
  chip: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
  },
  chipText: { fontSize: 13, fontWeight: '500' },
  loading: { paddingVertical: 40, alignItems: 'center' },
  rowTitle: { fontSize: 13.5, fontWeight: '600' },
  rowSub: { fontSize: 12 },
  cellText: { fontSize: 13 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
