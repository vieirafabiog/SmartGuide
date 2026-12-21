import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { lmsService, type LearningPath } from '../../services/lms.service';
import { translateApiError } from '../../i18n/errorMapper';
import { showAlert, showConfirm } from '../../utils/dialog';
import {
  AsyncCombobox,
  fetchTrainingOptions,
} from '../../components/ui/AsyncCombobox';
import {
  CoreButton,
  CoreField,
  CoreInput,
  FilterBar,
  PageHeader,
  SectionCard,
  StatusPill,
  SurfaceCard,
} from '../../components/ui/CoreUI';

export default function LearningPathsScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { user } = useAuth();
  const router = useRouter();

  const canCreate = user?.role === 'admin' || user?.role === 'creator';

  const [viewMode, setViewMode] = useState<'list' | 'form'>('list');
  const [paths, setPaths] = useState<LearningPath[]>([]);
  const [search, setSearch] = useState('');
  const [progressFilter, setProgressFilter] = useState<'all' | 'in_progress' | 'completed'>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [editingPathId, setEditingPathId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [enforceOrder, setEnforceOrder] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [initialTrainingOpts, setInitialTrainingOpts] = useState<Array<{ value: string; label: string }>>([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const pList = await lmsService.listPaths();
      setPaths(pList);
    } catch {
      // ignore
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredPaths = useMemo(() => {
    const q = search.trim().toLowerCase();
    return paths.filter((p) => {
      if (progressFilter === 'completed' && p.progressPercent < 100) return false;
      if (progressFilter === 'in_progress' && p.progressPercent >= 100) return false;
      if (q && !p.title.toLowerCase().includes(q) && !p.description.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [paths, search, progressFilter]);

  const openCreateForm = () => {
    setEditingPathId(null);
    setTitle('');
    setDescription('');
    setEnforceOrder(true);
    setSelectedIds([]);
    setInitialTrainingOpts([]);
    setViewMode('form');
  };

  const openEditForm = (p: LearningPath) => {
    setEditingPathId(p.id);
    setTitle(p.title);
    setDescription(p.description || '');
    setEnforceOrder(p.enforceOrder);
    setSelectedIds(p.items.map((it) => it.trainingId));
    setInitialTrainingOpts(
      p.items.map((it) => ({ value: it.trainingId, label: it.trainingTitle })),
    );
    setViewMode('form');
  };

  const handleSave = async () => {
    if (!title.trim() || selectedIds.length === 0) {
      showAlert(t('common.error'), t('common.requiredField'));
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        enforceOrder,
        trainingIds: selectedIds,
      };
      if (editingPathId) {
        await lmsService.updatePath(editingPathId, payload);
      } else {
        await lmsService.createPath(payload);
      }
      setViewMode('list');
      setEditingPathId(null);
      setTitle('');
      setDescription('');
      setSelectedIds([]);
      setInitialTrainingOpts([]);
      showAlert(t('common.success'), t('paths.title'));
      await load();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (p: LearningPath) => {
    showConfirm(t('common.delete'), `"${p.title}"?`, async () => {
      try {
        await lmsService.deletePath(p.id);
        await load();
      } catch (err) {
        showAlert(t('common.error'), translateApiError(err));
      }
    });
  };

  if (viewMode === 'form') {
    return (
      <ScrollView
        style={[styles.page, { backgroundColor: theme.bgCanvas }]}
        contentContainerStyle={styles.pageContent}
      >
        <View style={styles.backRow}>
          <CoreButton
            label={t('common.back')}
            icon="arrow-back"
            size="sm"
            variant="ghost"
            onPress={() => setViewMode('list')}
          />
        </View>
        <PageHeader
          title={editingPathId ? t('paths.editTitle') : t('paths.modalTitle')}
          actions={
            <>
              <CoreButton
                label={t('common.cancel')}
                variant="default"
                onPress={() => setViewMode('list')}
              />
              <CoreButton
                label={saving ? t('common.saving') : t('common.save')}
                icon="save-outline"
                variant="primary"
                disabled={saving}
                onPress={() => void handleSave()}
              />
            </>
          }
        />
        <SectionCard title={t('paths.title')} icon="git-network-outline" style={{ maxWidth: 780 }}>
          <CoreField label={t('groups.name')}>
            <CoreInput
              value={title}
              onChangeText={setTitle}
              placeholder="Ex.: Onboarding Operacional"
            />
          </CoreField>
          <CoreField label={t('groups.description')}>
            <CoreInput
              value={description}
              onChangeText={setDescription}
              placeholder={t('groups.descriptionPlaceholder')}
              multiline
            />
          </CoreField>

          <View style={styles.switchRow}>
            <Switch value={enforceOrder} onValueChange={setEnforceOrder} />
            <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
              {t('paths.enforceOrder')}
            </Text>
          </View>

          <CoreField label={t('paths.selectTrainings')}>
            <AsyncCombobox
              mode="multi"
              value={selectedIds}
              onChange={(vals) => setSelectedIds(vals)}
              fetcher={fetchTrainingOptions}
              initialOptions={initialTrainingOpts}
              placeholder={t('paths.selectTrainings')}
            />
          </CoreField>
        </SectionCard>
      </ScrollView>
    );
  }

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
        title={t('paths.title')}
        actions={
          canCreate ? (
            <CoreButton
              label={t('paths.newPath')}
              icon="add"
              variant="primary"
              onPress={openCreateForm}
            />
          ) : null
        }
      />

      <FilterBar>
        <CoreInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('catalog.searchPlaceholder')}
          style={{ flex: 1, minWidth: 220 }}
        />
        {(
          [
            { key: 'all', label: t('common.all') },
            { key: 'in_progress', label: t('learning.inProgress') },
            { key: 'completed', label: t('paths.done') },
          ] as const
        ).map((item) => (
          <CoreButton
            key={item.key}
            label={item.label}
            size="sm"
            variant={progressFilter === item.key ? 'primary' : 'default'}
            onPress={() => setProgressFilter(item.key)}
          />
        ))}
      </FilterBar>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="small" color={theme.primary} />
        </View>
      ) : filteredPaths.length === 0 ? (
        <SurfaceCard style={styles.emptyCard}>
          <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
            {t('paths.emptyTitle')}
          </Text>
        </SurfaceCard>
      ) : (
        <View style={{ gap: 14 }}>
          {filteredPaths.map((p) => (
            <SectionCard
              key={p.id}
              title={p.title}
              icon="git-network-outline"
              actionLabel={canCreate ? t('common.edit') : undefined}
              onAction={canCreate ? () => openEditForm(p) : undefined}
            >
              {canCreate ? (
                <View style={{ alignItems: 'flex-end', marginBottom: 6 }}>
                  <CoreButton
                    label={t('common.delete')}
                    icon="trash-outline"
                    size="sm"
                    variant="ghost"
                    onPress={() => handleDelete(p)}
                  />
                </View>
              ) : null}
              {p.description ? (
                <Text style={[styles.desc, { color: theme.textSecondary }]}>{p.description}</Text>
              ) : null}

              <View style={styles.progressRow}>
                <View style={[styles.track, { backgroundColor: theme.borderSubtle }]}>
                  <View
                    style={[
                      styles.fill,
                      { width: `${p.progressPercent}%`, backgroundColor: theme.primary },
                    ]}
                  />
                </View>
                <Text style={[styles.progressMeta, { color: theme.textSecondary }]}>
                  {t('paths.completedOf', { done: p.completedItems, total: p.totalItems })} (
                  {p.progressPercent}%)
                </Text>
              </View>

              <View style={{ gap: 8, marginTop: 10 }}>
                {p.items.map((item, idx) => (
                  <Pressable
                    key={item.id}
                    disabled={!item.isUnlocked}
                    onPress={() => router.push(`/training/${item.trainingId}` as any)}
                    style={[
                      styles.stepItem,
                      {
                        borderColor: theme.borderSubtle,
                        backgroundColor: theme.bgInput,
                        opacity: item.isUnlocked ? 1 : 0.55,
                      },
                    ]}
                  >
                    <View style={[styles.stepNum, { backgroundColor: theme.primaryContainer }]}>
                      <Text style={{ color: theme.onPrimaryContainer, fontWeight: '700', fontSize: 12 }}>
                        {idx + 1}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.stepTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                        {item.trainingTitle}
                      </Text>
                      <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                        {item.progressPercent}% · {item.completedSteps}/{item.totalSteps}
                      </Text>
                    </View>
                    <StatusPill
                      label={
                        item.isCompleted
                          ? t('paths.done')
                          : item.isUnlocked
                            ? t('paths.unlocked')
                            : t('paths.locked')
                      }
                      tone={item.isCompleted ? 'ok' : item.isUnlocked ? 'primary' : 'neutral'}
                    />
                    {item.isUnlocked ? (
                      <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
                    ) : (
                      <Ionicons name="lock-closed-outline" size={15} color={theme.textMuted} />
                    )}
                  </Pressable>
                ))}
              </View>
            </SectionCard>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  pageContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 32 },
  backRow: { alignItems: 'flex-start', marginBottom: 6 },
  center: { paddingVertical: 48, alignItems: 'center' },
  emptyCard: { alignItems: 'center', paddingVertical: 40 },
  emptyTitle: { fontSize: 15, fontWeight: '600' },
  desc: { fontSize: 13.5, marginBottom: 10 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  track: { flex: 1, height: 7, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  progressMeta: { fontSize: 12.5, fontWeight: '600' },
  stepItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 6,
    borderWidth: 1,
  },
  stepNum: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepTitle: { fontSize: 13.5, fontWeight: '600' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  switchLabel: { fontSize: 13.5, flex: 1 },
});
