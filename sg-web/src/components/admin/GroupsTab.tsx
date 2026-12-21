import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { groupsService, type GroupItem, type GroupMember } from '../../services/groups.service';
import { showAlert, showConfirm } from '../../utils/dialog';
import { translateApiError } from '../../i18n/errorMapper';
import {
  AsyncCombobox,
  fetchUserOptions,
  type ComboboxOption,
} from '../ui/AsyncCombobox';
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

export function GroupsTab() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { theme } = useTheme();
  const isAdmin = user?.role === 'admin';

  const [viewMode, setViewMode] = useState<'list' | 'form' | 'members'>('list');
  const [groups, setGroups] = useState<GroupItem[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [editing, setEditing] = useState<GroupItem | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [managerId, setManagerId] = useState<string | null>(null);
  const [initialManagerOpt, setInitialManagerOpt] = useState<ComboboxOption[]>([]);
  const [saving, setSaving] = useState(false);

  const [membersGroup, setMembersGroup] = useState<GroupItem | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedToBind, setSelectedToBind] = useState<string[]>([]);
  const [bindingBatch, setBindingBatch] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const gList = await groupsService.list();
      setGroups(gList);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q) ||
        (g.managerName || '').toLowerCase().includes(q),
    );
  }, [groups, search]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setManagerId(null);
    setInitialManagerOpt([]);
    setViewMode('form');
  };

  const openEdit = (g: GroupItem) => {
    setEditing(g);
    setName(g.name);
    setDescription(g.description);
    setManagerId(g.managerId ?? null);
    setInitialManagerOpt(
      g.managerId && g.managerName ? [{ value: g.managerId, label: g.managerName }] : [],
    );
    setViewMode('form');
  };

  const handleSave = async () => {
    if (!name.trim()) {
      showAlert(t('common.error'), t('common.requiredField'));
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await groupsService.update(editing.id, {
          name: name.trim(),
          description: description.trim(),
          managerId,
        });
      } else {
        await groupsService.create({
          name: name.trim(),
          description: description.trim(),
          managerId,
        });
      }
      setViewMode('list');
      showAlert(t('common.success'), t('common.save'));
      await load();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (g: GroupItem) => {
    showConfirm(t('groups.deleteTitle'), t('groups.deleteConfirm', { name: g.name }), async () => {
      try {
        await groupsService.remove(g.id);
        await load();
      } catch (err) {
        showAlert(t('common.error'), translateApiError(err));
      }
    });
  };

  const openMembers = async (g: GroupItem) => {
    setMembersGroup(g);
    setMemberSearch('');
    setSelectedToBind([]);
    setViewMode('members');
    setLoadingMembers(true);
    try {
      const list = await groupsService.listMembers(g.id);
      setMembers(list);
    } finally {
      setLoadingMembers(false);
    }
  };

  const handleBindSelected = async () => {
    if (!membersGroup || selectedToBind.length === 0) return;
    setBindingBatch(true);
    try {
      await groupsService.addMembers(membersGroup.id, selectedToBind);
      const list = await groupsService.listMembers(membersGroup.id);
      setMembers(list);
      setSelectedToBind([]);
      showAlert(t('common.success'), t('common.save'));
      await load();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setBindingBatch(false);
    }
  };

  const handleRemoveMember = (m: GroupMember) => {
    if (!membersGroup) return;
    showConfirm(t('common.delete'), m.name, async () => {
      try {
        await groupsService.removeMember(membersGroup.id, m.userId);
        const list = await groupsService.listMembers(membersGroup.id);
        setMembers(list);
        await load();
      } catch (err) {
        showAlert(t('common.error'), translateApiError(err));
      }
    });
  };

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) => m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q),
    );
  }, [members, memberSearch]);

  // Dedicated FormPage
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
          title={editing ? t('groups.editTitle') : t('groups.createTitle')}
          actions={
            <>
              <CoreButton label={t('common.cancel')} variant="default" onPress={() => setViewMode('list')} />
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

        <SectionCard title={t('groups.title')} icon="people-outline" style={{ maxWidth: 780 }}>
          <CoreField label={t('groups.name')}>
            <CoreInput value={name} onChangeText={setName} placeholder={t('groups.namePlaceholder')} />
          </CoreField>

          <CoreField label={t('groups.description')}>
            <CoreInput
              value={description}
              onChangeText={setDescription}
              placeholder={t('groups.descriptionPlaceholder')}
              multiline
            />
          </CoreField>

          <CoreField label={t('groups.managerLabel')}>
            <AsyncCombobox
              mode="single"
              value={managerId}
              onChange={(val) => setManagerId(val)}
              fetcher={fetchUserOptions}
              initialOptions={initialManagerOpt}
              placeholder={t('groups.noManager')}
            />
          </CoreField>
        </SectionCard>
      </View>
    );
  }

  // Dedicated Members Manager with Server-Paginated Combobox
  if (viewMode === 'members' && membersGroup) {
    const memberCols: DataTableColumn<GroupMember>[] = [
      {
        key: 'name',
        header: t('auth.name'),
        flex: 2,
        render: (m) => (
          <View>
            <Text style={[styles.bold, { color: theme.textPrimary }]}>{m.name}</Text>
            <Text style={{ color: theme.textMuted, fontSize: 12 }}>{m.email}</Text>
          </View>
        ),
      },
      {
        key: 'role',
        header: t('admin.users.roleLabel'),
        width: 120,
        render: (m) => <StatusPill label={t(`roles.${m.role}`)} tone="neutral" />,
      },
      ...(isAdmin
        ? [
            {
              key: 'actions',
              header: t('learning.colActions'),
              width: 100,
              align: 'right' as const,
              render: (m: GroupMember) => (
                <CoreButton
                  icon="person-remove-outline"
                  size="sm"
                  variant="danger"
                  onPress={() => handleRemoveMember(m)}
                />
              ),
            },
          ]
        : []),
    ];

    return (
      <View style={{ gap: 14 }}>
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
          title={`${t('groups.membersAction')} — ${membersGroup.name}`}
          subtitle={`${members.length} ${t('groups.membersCountLabel')}`}
        />

        {isAdmin ? (
          <SectionCard title={t('groups.addMember')} icon="person-add-outline">
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <AsyncCombobox
                mode="multi"
                value={selectedToBind}
                onChange={(vals) => setSelectedToBind(vals)}
                fetcher={fetchUserOptions}
                placeholder={t('admin.users.searchPlaceholder')}
                style={{ flex: 1, minWidth: 260 }}
              />
              <CoreButton
                label={
                  bindingBatch
                    ? t('common.saving')
                    : `${t('groups.bindSelected', { count: selectedToBind.length })}`
                }
                icon="checkmark-outline"
                variant="primary"
                disabled={bindingBatch || selectedToBind.length === 0}
                onPress={() => void handleBindSelected()}
              />
            </View>
          </SectionCard>
        ) : null}

        <FilterBar>
          <CoreInput
            value={memberSearch}
            onChangeText={setMemberSearch}
            placeholder={t('admin.users.searchPlaceholder')}
            style={{ flex: 1, minWidth: 220 }}
          />
        </FilterBar>

        {loadingMembers ? (
          <View style={styles.loading}>
            <ActivityIndicator size="small" color={theme.primary} />
          </View>
        ) : (
          <DataTable
            columns={memberCols}
            data={filteredMembers}
            keyExtractor={(m) => m.userId}
            emptyTitle={t('groups.noMembers')}
          />
        )}
      </View>
    );
  }

  const columns: DataTableColumn<GroupItem>[] = [
    {
      key: 'name',
      header: t('groups.name'),
      flex: 2,
      render: (g) => (
        <View>
          <Text style={[styles.bold, { color: theme.textPrimary }]}>{g.name}</Text>
          {g.description ? (
            <Text style={{ color: theme.textMuted, fontSize: 12 }} numberOfLines={1}>
              {g.description}
            </Text>
          ) : null}
        </View>
      ),
    },
    {
      key: 'manager',
      header: t('groups.managerLabel'),
      flex: 1.2,
      render: (g) => (
        <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{g.managerName || '—'}</Text>
      ),
    },
    {
      key: 'members',
      header: t('groups.colMembers'),
      width: 110,
      render: (g) => <StatusPill label={`${g.memberCount}`} tone="primary" />,
    },
    {
      key: 'actions',
      header: t('learning.colActions'),
      width: 240,
      align: 'right',
      render: (g) => (
        <View style={styles.actions}>
          <CoreButton
            label={t('groups.membersAction')}
            icon="people-outline"
            size="sm"
            variant="tonal"
            onPress={() => void openMembers(g)}
          />
          {isAdmin ? (
            <>
              <CoreButton
                icon="create-outline"
                size="sm"
                variant="default"
                onPress={() => openEdit(g)}
              />
              <CoreButton
                icon="trash-outline"
                size="sm"
                variant="danger"
                onPress={() => handleDelete(g)}
              />
            </>
          ) : null}
        </View>
      ),
    },
  ];

  return (
    <View>
      <PageHeader
        title={t('groups.title')}
        actions={
          isAdmin ? (
            <CoreButton
              label={t('groups.newGroup')}
              icon="add"
              variant="primary"
              onPress={openCreate}
            />
          ) : null
        }
      />

      <FilterBar>
        <CoreInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('catalog.searchPlaceholder')}
          style={{ flex: 1, minWidth: 220, maxWidth: 380 }}
        />
      </FilterBar>

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator size="small" color={theme.primary} />
        </View>
      ) : (
        <DataTable
          columns={columns}
          data={filteredGroups}
          keyExtractor={(g) => g.id}
          emptyTitle={t('groups.emptyTitle')}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  backRow: { alignItems: 'flex-start', marginBottom: 4 },
  loading: { paddingVertical: 40, alignItems: 'center' },
  bold: { fontSize: 13.5, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: 6, justifyContent: 'flex-end' },
});
