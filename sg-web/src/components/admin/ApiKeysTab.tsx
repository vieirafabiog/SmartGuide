import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../context/ThemeContext';
import { adminService } from '../../services/admin.service';
import { translateApiError } from '../../i18n/errorMapper';
import type { ApiKeyScope, ApiKeySummary } from '../../types/database';
import { showAlert, showConfirm } from '../../utils/dialog';
import {
  CoreButton,
  CoreField,
  CoreInput,
  CoreModal,
  DataTable,
  PageHeader,
  StatusPill,
  type DataTableColumn,
} from '../ui/CoreUI';

const ALL_SCOPES: ApiKeyScope[] = ['users:read', 'users:write', 'trainings:read'];

export function ApiKeysTab() {
  const { t } = useTranslation();
  const { theme } = useTheme();

  const [keys, setKeys] = useState<ApiKeySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<ApiKeyScope[]>(['users:read', 'trainings:read']);
  const [saving, setSaving] = useState(false);
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await adminService.listApiKeys();
      setKeys(list);
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleScope = (scope: ApiKeyScope) => {
    setScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope],
    );
  };

  const handleCreate = async () => {
    if (!name.trim() || scopes.length === 0) return;
    setSaving(true);
    try {
      const res = await adminService.createApiKey({ name: name.trim(), scopes });
      setModalOpen(false);
      setName('');
      setCreatedSecret(res.plaintextKey);
      await load();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (k: ApiKeySummary) => {
    showConfirm(t('common.delete'), `${k.name}?`, async () => {
      try {
        await adminService.deleteApiKey(k.id);
        await load();
      } catch (err) {
        showAlert(t('common.error'), translateApiError(err));
      }
    });
  };

  const columns: DataTableColumn<ApiKeySummary>[] = [
    {
      key: 'name',
      header: t('groups.name'),
      flex: 1.5,
      render: (row) => (
        <Text style={[styles.nameText, { color: theme.textPrimary }]}>{row.name}</Text>
      ),
    },
    {
      key: 'prefix',
      header: t('admin.apiKeys.prefix'),
      width: 140,
      render: (row) => (
        <Text style={[styles.mono, { color: theme.textSecondary }]}>{row.keyPrefix}...</Text>
      ),
    },
    {
      key: 'scopes',
      header: t('admin.apiKeys.scopes'),
      flex: 1.5,
      render: (row) => (
        <View style={styles.scopeWrap}>
          {row.scopes.map((s) => (
            <StatusPill key={s} label={s} tone="neutral" />
          ))}
        </View>
      ),
    },
    {
      key: 'status',
      header: t('learning.colStatus'),
      width: 100,
      render: (row) => (
        <StatusPill
          label={row.isActive ? t('common.active') : t('common.inactive')}
          tone={row.isActive ? 'ok' : 'danger'}
        />
      ),
    },
    {
      key: 'actions',
      header: t('learning.colActions'),
      width: 110,
      align: 'right',
      render: (row) => (
        <CoreButton
          label={t('common.delete')}
          size="sm"
          variant="danger"
          onPress={() => handleDelete(row)}
        />
      ),
    },
  ];

  return (
    <View>
      <PageHeader
        title={t('nav.apiKeys')}
        actions={
          <CoreButton
            label={t('admin.apiKeys.newKey')}
            icon="add"
            variant="primary"
            onPress={() => setModalOpen(true)}
          />
        }
      />

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator size="small" color={theme.primary} />
        </View>
      ) : (
        <DataTable columns={columns} data={keys} keyExtractor={(k) => k.id} />
      )}

      <CoreModal
        visible={modalOpen}
        title={t('admin.apiKeys.newKeyTitle')}
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <CoreButton label={t('common.cancel')} variant="default" onPress={() => setModalOpen(false)} />
            <CoreButton
              label={saving ? t('common.saving') : t('common.save')}
              variant="primary"
              disabled={saving}
              onPress={() => void handleCreate()}
            />
          </>
        }
      >
        <CoreField label={t('groups.name')}>
          <CoreInput value={name} onChangeText={setName} placeholder="Ex.: Integração RH" />
        </CoreField>
        <CoreField label={t('admin.apiKeys.scopes')}>
          <View style={styles.scopeWrap}>
            {ALL_SCOPES.map((s) => (
              <CoreButton
                key={s}
                label={s}
                size="sm"
                variant={scopes.includes(s) ? 'primary' : 'default'}
                onPress={() => toggleScope(s)}
              />
            ))}
          </View>
        </CoreField>
      </CoreModal>

      <CoreModal
        visible={Boolean(createdSecret)}
        title={t('admin.apiKeys.createdTitle')}
        onClose={() => setCreatedSecret(null)}
        footer={
          <CoreButton label={t('common.close')} variant="primary" onPress={() => setCreatedSecret(null)} />
        }
      >
        <Text style={[styles.secretHint, { color: theme.textSecondary }]}>
          {t('admin.apiKeys.createdHint')}
        </Text>
        <View
          style={[
            styles.secretBox,
            { backgroundColor: theme.bgInput, borderColor: theme.borderDefault },
          ]}
        >
          <Text selectable style={[styles.mono, { color: theme.textPrimary }]}>
            {createdSecret}
          </Text>
        </View>
      </CoreModal>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { paddingVertical: 32, alignItems: 'center' },
  nameText: { fontSize: 13.5, fontWeight: '600' },
  mono: {
    fontSize: 12.5,
    fontFamily: Platform.OS === 'web' ? 'Roboto Mono, monospace' : undefined,
  },
  scopeWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  secretHint: { fontSize: 13, marginBottom: 10 },
  secretBox: { padding: 12, borderRadius: 6, borderWidth: 1 },
});
