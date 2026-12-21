import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../context/ThemeContext';
import {
  assignmentsService,
  type AdminAssignmentItem,
} from '../../services/assignments.service';
import { showAlert, showConfirm } from '../../utils/dialog';
import { translateApiError } from '../../i18n/errorMapper';
import {
  AsyncCombobox,
  fetchGroupOptions,
  fetchTrainingOptions,
  fetchUserOptions,
  type ComboboxFetcher,
} from '../ui/AsyncCombobox';
import { lmsService } from '../../services/lms.service';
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

export function AssignmentsTab() {
  const { t } = useTranslation();
  const { theme } = useTheme();

  const [viewMode, setViewMode] = useState<'list' | 'form'>('list');
  const [items, setItems] = useState<AdminAssignmentItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [filterTarget, setFilterTarget] = useState<'all' | 'group' | 'user'>('all');
  const [filterMandatory, setFilterMandatory] = useState<'all' | 'mandatory' | 'optional'>('all');

  // Form
  const [assignSource, setAssignSource] = useState<'training' | 'path'>('training');
  const [trainingId, setTrainingId] = useState<string | null>(null);
  const [pathId, setPathId] = useState<string | null>(null);
  const [targetType, setTargetType] = useState<'group' | 'user'>('group');
  const [targetGroupId, setTargetGroupId] = useState<string | null>(null);
  const [targetUserId, setTargetUserId] = useState<string | null>(null);
  const [isMandatory, setIsMandatory] = useState(true);
  const [dueDateStr, setDueDateStr] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const aList = await assignmentsService.listAll();
      setItems(aList);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (filterTarget !== 'all' && item.targetType !== filterTarget) return false;
      if (filterMandatory === 'mandatory' && !item.isMandatory) return false;
      if (filterMandatory === 'optional' && item.isMandatory) return false;
      if (q) {
        const hay = `${item.trainingTitle} ${item.targetName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, search, filterTarget, filterMandatory]);

  const fetchPathOptions: ComboboxFetcher = async ({ search }) => {
    const all = await lmsService.listPaths();
    const q = search.trim().toLowerCase();
    const filtered = q ? all.filter((p) => p.title.toLowerCase().includes(q)) : all;
    return {
      items: filtered.map((p) => ({
        value: p.id,
        label: p.title,
        subtitle: `${p.totalItems} treinamento(s)`,
      })),
      hasMore: false,
      total: filtered.length,
    };
  };

  const handleCreate = async () => {
    if (assignSource === 'training' && !trainingId) {
      showAlert(t('common.error'), t('common.requiredField'));
      return;
    }
    if (assignSource === 'path' && !pathId) {
      showAlert(t('common.error'), t('common.requiredField'));
      return;
    }
    if (targetType === 'group' && !targetGroupId) {
      showAlert(t('common.error'), t('common.requiredField'));
      return;
    }
    if (targetType === 'user' && !targetUserId) {
      showAlert(t('common.error'), t('common.requiredField'));
      return;
    }

    let dueDateIso: string | null = null;
    if (dueDateStr.trim()) {
      const parsed = new Date(`${dueDateStr.trim()}T23:59:59.000Z`);
      if (!Number.isNaN(parsed.getTime())) {
        dueDateIso = parsed.toISOString();
      }
    }

    setSaving(true);
    try {
      if (assignSource === 'path') {
        const res = await assignmentsService.createPathAssignment({
          pathId: pathId!,
          targetType,
          targetGroupId: targetType === 'group' ? targetGroupId! : undefined,
          targetUserId: targetType === 'user' ? targetUserId! : undefined,
          isMandatory,
          dueDate: dueDateIso,
        });
        showAlert(
          t('common.success'),
          t('assignments.pathAssignedSuccess', { count: res.assignedCount }),
        );
      } else {
        await assignmentsService.create({
          trainingId: trainingId!,
          targetType,
          targetGroupId: targetType === 'group' ? targetGroupId! : undefined,
          targetUserId: targetType === 'user' ? targetUserId! : undefined,
          isMandatory,
          dueDate: dueDateIso,
        });
        showAlert(t('common.success'), t('assignments.title'));
      }
      setViewMode('list');
      setTrainingId(null);
      setPathId(null);
      setTargetGroupId(null);
      setTargetUserId(null);
      setDueDateStr('');
      await load();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (row: AdminAssignmentItem) => {
    showConfirm(
      t('assignments.deleteTitle'),
      t('assignments.deleteConfirm', { title: row.trainingTitle }),
      async () => {
        try {
          await assignmentsService.remove(row.id);
          await load();
        } catch (err) {
          showAlert(t('common.error'), translateApiError(err));
        }
      },
    );
  };

  if (viewMode === 'form') {
    return (
      <View>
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
          title={t('assignments.modalTitle')}
          actions={
            <>
              <CoreButton label={t('common.cancel')} variant="default" onPress={() => setViewMode('list')} />
              <CoreButton
                label={saving ? t('common.saving') : t('assignments.assignAction')}
                icon="checkmark-outline"
                variant="primary"
                disabled={saving}
                onPress={() => void handleCreate()}
              />
            </>
          }
        />

        <SectionCard title={t('assignments.title')} icon="checkbox-outline" style={{ maxWidth: 780 }}>
          <CoreField label={t('assignments.assignType')}>
            <View style={styles.row}>
              <CoreButton
                label={t('assignments.typeTraining')}
                size="sm"
                variant={assignSource === 'training' ? 'primary' : 'default'}
                onPress={() => setAssignSource('training')}
              />
              <CoreButton
                label={t('assignments.typePath')}
                size="sm"
                variant={assignSource === 'path' ? 'primary' : 'default'}
                onPress={() => setAssignSource('path')}
              />
            </View>
          </CoreField>

          {assignSource === 'training' ? (
            <CoreField label={t('assignments.colTraining')}>
              <AsyncCombobox
                mode="single"
                value={trainingId}
                onChange={(val) => setTrainingId(val)}
                fetcher={fetchTrainingOptions}
                placeholder={t('assignments.colTraining')}
              />
            </CoreField>
          ) : (
            <CoreField label={t('assignments.selectPath')}>
              <AsyncCombobox
                mode="single"
                value={pathId}
                onChange={(val) => setPathId(val)}
                fetcher={fetchPathOptions}
                placeholder={t('assignments.selectPath')}
              />
            </CoreField>
          )}

          <CoreField label={t('assignments.colTarget')}>
            <View style={styles.row}>
              <CoreButton
                label={t('assignments.targetGroup')}
                size="sm"
                variant={targetType === 'group' ? 'primary' : 'default'}
                onPress={() => setTargetType('group')}
              />
              <CoreButton
                label={t('assignments.targetUser')}
                size="sm"
                variant={targetType === 'user' ? 'primary' : 'default'}
                onPress={() => setTargetType('user')}
              />
            </View>
          </CoreField>

          {targetType === 'group' ? (
            <CoreField label={t('assignments.targetGroup')}>
              <AsyncCombobox
                mode="single"
                value={targetGroupId}
                onChange={(val) => setTargetGroupId(val)}
                fetcher={fetchGroupOptions}
                placeholder={t('training.selectGroup')}
              />
            </CoreField>
          ) : (
            <CoreField label={t('assignments.targetUser')}>
              <AsyncCombobox
                mode="single"
                value={targetUserId}
                onChange={(val) => setTargetUserId(val)}
                fetcher={fetchUserOptions}
                placeholder={t('training.share.searchUser')}
              />
            </CoreField>
          )}

          <CoreField label={t('assignments.dueDateLabel')}>
            <CoreInput
              value={dueDateStr}
              onChangeText={setDueDateStr}
              placeholder="AAAA-MM-DD"
            />
          </CoreField>

          <View style={styles.switchRow}>
            <Switch value={isMandatory} onValueChange={setIsMandatory} />
            <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
              {t('assignments.mandatoryToggle')}
            </Text>
          </View>
        </SectionCard>
      </View>
    );
  }

  const columns: DataTableColumn<AdminAssignmentItem>[] = [
    {
      key: 'training',
      header: t('assignments.colTraining'),
      flex: 2,
      render: (r) => (
        <Text style={[styles.bold, { color: theme.textPrimary }]} numberOfLines={1}>
          {r.trainingTitle}
        </Text>
      ),
    },
    {
      key: 'target',
      header: t('assignments.colTarget'),
      flex: 1.5,
      render: (r) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <StatusPill
            label={r.targetType === 'group' ? t('assignments.targetGroup') : t('assignments.targetUser')}
            tone="neutral"
          />
          <Text style={{ color: theme.textSecondary, fontSize: 13 }} numberOfLines={1}>
            {r.targetName || '—'}
          </Text>
        </View>
      ),
    },
    {
      key: 'type',
      header: t('assignments.colType'),
      width: 120,
      render: (r) => (
        <StatusPill
          label={r.isMandatory ? t('learning.mandatory') : t('learning.optional')}
          tone={r.isMandatory ? 'warn' : 'neutral'}
        />
      ),
    },
    {
      key: 'due',
      header: t('assignments.colDueDate'),
      width: 115,
      render: (r) => (
        <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
          {r.dueDate ? new Date(r.dueDate).toLocaleDateString() : '—'}
        </Text>
      ),
    },
    {
      key: 'actions',
      header: t('learning.colActions'),
      width: 90,
      align: 'right',
      render: (r) => (
        <CoreButton icon="trash-outline" size="sm" variant="danger" onPress={() => handleDelete(r)} />
      ),
    },
  ];

  return (
    <View>
      <PageHeader
        title={t('assignments.title')}
        actions={
          <CoreButton
            label={t('assignments.newAssignment')}
            icon="add"
            variant="primary"
            onPress={() => setViewMode('form')}
          />
        }
      />

      <FilterBar>
        <CoreInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('catalog.searchPlaceholder')}
          style={{ flex: 1, minWidth: 200 }}
        />
        {(
          [
            { key: 'all', label: t('common.all') },
            { key: 'group', label: t('assignments.targetGroup') },
            { key: 'user', label: t('assignments.targetUser') },
          ] as const
        ).map((item) => (
          <CoreButton
            key={item.key}
            label={item.label}
            size="sm"
            variant={filterTarget === item.key ? 'primary' : 'default'}
            onPress={() => setFilterTarget(item.key)}
          />
        ))}
        {(
          [
            { key: 'all', label: t('assignments.colType') },
            { key: 'mandatory', label: t('learning.mandatory') },
            { key: 'optional', label: t('learning.optional') },
          ] as const
        ).map((item) => (
          <CoreButton
            key={item.key}
            label={item.label}
            size="sm"
            variant={filterMandatory === item.key ? 'tonal' : 'ghost'}
            onPress={() => setFilterMandatory(item.key)}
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
          data={filtered}
          keyExtractor={(r) => r.id}
          emptyTitle={t('assignments.emptyTitle')}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  backRow: { alignItems: 'flex-start', marginBottom: 4 },
  loading: { paddingVertical: 40, alignItems: 'center' },
  bold: { fontSize: 13.5, fontWeight: '600' },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  switchLabel: { fontSize: 13.5, flex: 1 },
});
