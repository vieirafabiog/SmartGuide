import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../context/ThemeContext';
import { adminService } from '../../services/admin.service';
import { translateApiError } from '../../i18n/errorMapper';
import type { Profile, SupportedLocale, UserRole } from '../../types/database';
import { showAlert, showConfirm } from '../../utils/dialog';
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
  type StatusTone,
} from '../ui/CoreUI';

interface UsersTabProps {
  currentUserId?: string;
}

const ROLES: UserRole[] = ['admin', 'manager', 'creator', 'user'];
const LOCALES: SupportedLocale[] = ['pt-BR', 'en', 'es'];

const ROLE_TONE: Record<UserRole, StatusTone> = {
  admin: 'primary',
  manager: 'warn',
  creator: 'neutral',
  user: 'neutral',
};

type UsersViewMode = 'list' | 'form' | 'csv';

export function UsersTab({ currentUserId }: UsersTabProps) {
  const { t } = useTranslation();
  const { theme } = useTheme();

  const [viewMode, setViewMode] = useState<UsersViewMode>('list');
  const [users, setUsers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | 'all'>('all');

  // Dedicated form state
  const [editing, setEditing] = useState<Profile | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('user');
  const [allowOauth, setAllowOauth] = useState(true);
  const [preferredLocale, setPreferredLocale] = useState<SupportedLocale>('pt-BR');
  const [saving, setSaving] = useState(false);

  // Dedicated CSV import state
  const [csvText, setCsvText] = useState('name,email,role,groups\n');
  const [csvDefaultPassword, setCsvDefaultPassword] = useState('Mudar@123');
  const [importingCsv, setImportingCsv] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminService.listUsers({
        page: 1,
        pageSize: 100,
        search: search.trim() || undefined,
        role: roleFilter === 'all' ? undefined : roleFilter,
      });
      setUsers(res.users);
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, t]);

  useEffect(() => {
    const timer = setTimeout(() => void loadUsers(), 200);
    return () => clearTimeout(timer);
  }, [loadUsers]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setEmail('');
    setPassword('');
    setRole('user');
    setAllowOauth(true);
    setPreferredLocale('pt-BR');
    setViewMode('form');
  };

  const openEdit = (u: Profile) => {
    setEditing(u);
    setName(u.name);
    setEmail(u.email);
    setPassword('');
    setRole(u.role);
    setAllowOauth(u.allow_oauth ?? true);
    setPreferredLocale(u.preferred_locale ?? 'pt-BR');
    setViewMode('form');
  };

  const handleSave = async () => {
    if (!name.trim()) {
      showAlert(t('common.error'), t('auth.nameRequired'));
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await adminService.updateUser(editing.id, {
          name: name.trim(),
          role,
          allowOauth,
          preferredLocale,
        });
      } else {
        if (!email.trim() || password.length < 8) {
          showAlert(t('common.error'), t('auth.passwordMinLength'));
          setSaving(false);
          return;
        }
        await adminService.createUser({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
          role,
          allowOauth,
          preferredLocale,
        });
      }
      setViewMode('list');
      showAlert(t('common.success'), t('common.save'));
      await loadUsers();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (u: Profile) => {
    if (u.id === currentUserId) return;
    try {
      await adminService.updateUser(u.id, { isActive: !u.is_active });
      await loadUsers();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    }
  };

  const handleDelete = (u: Profile) => {
    if (u.id === currentUserId) return;
    showConfirm(t('common.delete'), `${u.name} (${u.email})?`, async () => {
      try {
        await adminService.deleteUser(u.id);
        await loadUsers();
      } catch (err) {
        showAlert(t('common.error'), translateApiError(err));
      }
    });
  };

  const handleImportCsv = async () => {
    if (!csvText.trim()) return;
    setImportingCsv(true);
    try {
      const res = await adminService.importUsersCsv(csvText, csvDefaultPassword || undefined);
      setViewMode('list');
      showAlert(
        t('common.success'),
        t('admin.users.importSummary', {
          created: res.created,
          skipped: res.skipped,
          errors: res.errors.length,
        }),
      );
      await loadUsers();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setImportingCsv(false);
    }
  };

  // Dedicated User Create / Edit FormPage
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
          title={editing ? t('admin.users.editUser') : t('admin.users.newUser')}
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

        <SectionCard title={t('nav.users')} icon="person-outline" style={{ maxWidth: 720 }}>
          <CoreField label={t('auth.name')}>
            <CoreInput value={name} onChangeText={setName} placeholder={t('auth.namePlaceholder')} />
          </CoreField>

          {!editing ? (
            <>
              <CoreField label={t('auth.email')}>
                <CoreInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder={t('auth.emailPlaceholder')}
                  autoCapitalize="none"
                  keyboardType="email-address"
                />
              </CoreField>
              <CoreField label={t('auth.password')}>
                <CoreInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder={t('auth.passwordPlaceholder')}
                  secureTextEntry
                />
              </CoreField>
            </>
          ) : null}

          <CoreField label={t('admin.users.roleLabel')}>
            <View style={styles.chipRow}>
              {ROLES.map((r) => (
                <CoreButton
                  key={r}
                  label={t(`roles.${r}`)}
                  size="sm"
                  variant={role === r ? 'primary' : 'default'}
                  onPress={() => setRole(r)}
                />
              ))}
            </View>
          </CoreField>

          <CoreField label={t('admin.instance.defaultLocale')}>
            <View style={styles.chipRow}>
              {LOCALES.map((loc) => (
                <CoreButton
                  key={loc}
                  label={t(`locales.${loc}`)}
                  size="sm"
                  variant={preferredLocale === loc ? 'primary' : 'default'}
                  onPress={() => setPreferredLocale(loc)}
                />
              ))}
            </View>
          </CoreField>

          <View style={styles.switchRow}>
            <Switch value={allowOauth} onValueChange={setAllowOauth} />
            <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
              {t('admin.users.allowOauthLabel')}
            </Text>
          </View>
        </SectionCard>
      </View>
    );
  }

  // Dedicated CSV Import FormPage
  if (viewMode === 'csv') {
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
          title={t('admin.users.importCsvTitle')}
          actions={
            <>
              <CoreButton
                label={t('common.cancel')}
                variant="default"
                onPress={() => setViewMode('list')}
              />
              <CoreButton
                label={importingCsv ? t('common.saving') : t('admin.users.importCsvAction')}
                icon="cloud-upload-outline"
                variant="primary"
                disabled={importingCsv}
                onPress={() => void handleImportCsv()}
              />
            </>
          }
        />
        <SectionCard title={t('admin.users.importCsv')} icon="document-text-outline" style={{ maxWidth: 780 }}>
          <CoreField label={t('admin.users.defaultPasswordLabel')}>
            <CoreInput
              value={csvDefaultPassword}
              onChangeText={setCsvDefaultPassword}
              placeholder="Mudar@123"
            />
          </CoreField>
          <CoreField label={t('admin.users.csvContentLabel')}>
            <CoreInput
              value={csvText}
              onChangeText={setCsvText}
              multiline
              style={{ minHeight: 200 }}
              placeholder={'name,email,role,groups\nMaria Silva,maria@empresa.com,user,Operações'}
            />
          </CoreField>
        </SectionCard>
      </View>
    );
  }

  const columns: DataTableColumn<Profile>[] = [
    {
      key: 'user',
      header: t('auth.name'),
      flex: 2,
      render: (row) => (
        <View>
          <Text style={[styles.nameText, { color: theme.textPrimary }]} numberOfLines={1}>
            {row.name}
          </Text>
          <Text style={[styles.subText, { color: theme.textMuted }]} numberOfLines={1}>
            {row.email}
          </Text>
        </View>
      ),
    },
    {
      key: 'role',
      header: t('admin.users.roleLabel'),
      width: 120,
      render: (row) => (
        <StatusPill label={t(`roles.${row.role}`)} tone={ROLE_TONE[row.role] ?? 'neutral'} />
      ),
    },
    {
      key: 'oauth',
      header: t('admin.users.oauthCol'),
      width: 105,
      render: (row) => (
        <StatusPill
          label={(row.allow_oauth ?? true) ? t('admin.users.oauthAllowed') : t('admin.users.oauthBlocked')}
          tone={(row.allow_oauth ?? true) ? 'ok' : 'neutral'}
        />
      ),
    },
    {
      key: 'status',
      header: t('learning.colStatus'),
      width: 100,
      render: (row) => (
        <StatusPill
          label={row.is_active ? t('common.active') : t('common.inactive')}
          tone={row.is_active ? 'ok' : 'danger'}
        />
      ),
    },
    {
      key: 'actions',
      header: t('learning.colActions'),
      width: 240,
      align: 'right',
      render: (row) => {
        const isSelf = row.id === currentUserId;
        return (
          <View style={styles.actions}>
            <CoreButton label={t('common.edit')} size="sm" variant="ghost" onPress={() => openEdit(row)} />
            {!isSelf ? (
              <>
                <CoreButton
                  label={row.is_active ? t('admin.users.deactivate') : t('admin.users.activate')}
                  size="sm"
                  variant="ghost"
                  onPress={() => void handleToggleActive(row)}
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
    <View>
      <PageHeader
        title={t('nav.users')}
        actions={
          <>
            <CoreButton
              label={t('admin.users.importCsv')}
              icon="cloud-upload-outline"
              variant="default"
              onPress={() => setViewMode('csv')}
            />
            <CoreButton
              label={t('admin.users.newUser')}
              icon="add"
              variant="primary"
              onPress={openCreate}
            />
          </>
        }
      />

      <FilterBar>
        <CoreInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('admin.users.searchPlaceholder')}
          style={styles.searchInput}
        />
        {(['all', ...ROLES] as Array<UserRole | 'all'>).map((r) => {
          const active = roleFilter === r;
          return (
            <Pressable
              key={r}
              onPress={() => setRoleFilter(r)}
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
                {r === 'all' ? t('common.all') : t(`roles.${r}`)}
              </Text>
            </Pressable>
          );
        })}
      </FilterBar>

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator size="small" color={theme.primary} />
        </View>
      ) : (
        <DataTable columns={columns} data={users} keyExtractor={(u) => u.id} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  backRow: { marginBottom: 4, alignItems: 'flex-start' },
  searchInput: { flex: 1, minWidth: 220, maxWidth: 360 },
  chip: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
  },
  chipText: { fontSize: 13, fontWeight: '500' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  switchLabel: { fontSize: 13.5, flex: 1 },
  loading: { paddingVertical: 32, alignItems: 'center' },
  nameText: { fontSize: 13.5, fontWeight: '600' },
  subText: { fontSize: 12 },
  actions: { flexDirection: 'row', gap: 4 },
});
