import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../context/ThemeContext';
import { lmsService, type WebhookItem } from '../../services/lms.service';
import { translateApiError } from '../../i18n/errorMapper';
import { showAlert, showConfirm } from '../../utils/dialog';
import {
  CoreButton,
  CoreField,
  CoreInput,
  DataTable,
  PageHeader,
  SectionCard,
  StatusPill,
  type DataTableColumn,
} from '../ui/CoreUI';

const ALL_EVENTS = ['assignment.created', 'training.completed', 'certificate.issued', 'quiz.passed'];

export function WebhooksTab() {
  const { t } = useTranslation();
  const { theme } = useTheme();

  const [viewMode, setViewMode] = useState<'list' | 'form'>('list');
  const [hooks, setHooks] = useState<WebhookItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState<string[]>(['certificate.issued', 'assignment.created']);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await lmsService.listWebhooks();
      setHooks(list);
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleEvent = (ev: string) => {
    setEvents((prev) => (prev.includes(ev) ? prev.filter((x) => x !== ev) : [...prev, ev]));
  };

  const handleCreate = async () => {
    if (!name.trim() || !url.trim() || events.length === 0) {
      showAlert(t('common.error'), t('common.requiredField'));
      return;
    }
    if (!/^https?:\/\/.+/i.test(url.trim())) {
      showAlert(t('common.error'), t('training.editor.invalidExternalUrl'));
      return;
    }
    setSaving(true);
    try {
      await lmsService.createWebhook({ name: name.trim(), url: url.trim(), events });
      setViewMode('list');
      setName('');
      setUrl('');
      showAlert(t('common.success'), t('webhooks.title'));
      await load();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (h: WebhookItem) => {
    try {
      await lmsService.updateWebhook(h.id, { isActive: !h.isActive });
      await load();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    }
  };

  const handleTest = async (h: WebhookItem) => {
    setTestingId(h.id);
    try {
      const res = await lmsService.testWebhook(h.id);
      showAlert(res.ok ? t('common.success') : t('common.error'), res.message);
      await load();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setTestingId(null);
    }
  };

  const handleDelete = (h: WebhookItem) => {
    showConfirm(t('common.delete'), `"${h.name}"?`, async () => {
      try {
        await lmsService.deleteWebhook(h.id);
        await load();
      } catch (err) {
        showAlert(t('common.error'), translateApiError(err));
      }
    });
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
          title={t('webhooks.modalTitle')}
          actions={
            <>
              <CoreButton label={t('common.cancel')} variant="default" onPress={() => setViewMode('list')} />
              <CoreButton
                label={saving ? t('common.saving') : t('common.save')}
                icon="save-outline"
                variant="primary"
                disabled={saving}
                onPress={() => void handleCreate()}
              />
            </>
          }
        />
        <SectionCard title={t('webhooks.title')} icon="git-compare-outline" style={{ maxWidth: 680 }}>
          <CoreField label={t('groups.name')}>
            <CoreInput value={name} onChangeText={setName} placeholder="Ex.: Integração ERP" />
          </CoreField>
          <CoreField label={t('webhooks.urlLabel')}>
            <CoreInput value={url} onChangeText={setUrl} placeholder="https://api.empresa.com/webhook" />
          </CoreField>
          <CoreField label={t('webhooks.eventsLabel')}>
            <View style={styles.wrap}>
              {ALL_EVENTS.map((ev) => (
                <CoreButton
                  key={ev}
                  label={ev}
                  size="sm"
                  variant={events.includes(ev) ? 'primary' : 'default'}
                  onPress={() => toggleEvent(ev)}
                />
              ))}
            </View>
          </CoreField>
        </SectionCard>
      </View>
    );
  }

  const columns: DataTableColumn<WebhookItem>[] = [
    {
      key: 'name',
      header: t('groups.name'),
      flex: 1.4,
      render: (r) => (
        <View>
          <Text style={[styles.bold, { color: theme.textPrimary }]}>{r.name}</Text>
          <Text style={{ color: theme.textMuted, fontSize: 12 }} numberOfLines={1}>
            {r.url}
          </Text>
        </View>
      ),
    },
    {
      key: 'events',
      header: t('webhooks.eventsLabel'),
      flex: 1.6,
      render: (r) => (
        <View style={styles.wrap}>
          {r.events.map((e) => (
            <StatusPill key={e} label={e} tone="neutral" />
          ))}
        </View>
      ),
    },
    {
      key: 'status',
      header: t('learning.colStatus'),
      width: 100,
      render: (r) => (
        <StatusPill
          label={r.isActive ? t('common.active') : t('common.inactive')}
          tone={r.isActive ? 'ok' : 'danger'}
        />
      ),
    },
    {
      key: 'actions',
      header: t('learning.colActions'),
      width: 260,
      align: 'right',
      render: (r) => (
        <View style={{ flexDirection: 'row', gap: 6, justifyContent: 'flex-end' }}>
          <CoreButton
            label={testingId === r.id ? t('common.loading') : t('webhooks.testAction')}
            size="sm"
            variant="tonal"
            disabled={testingId === r.id}
            onPress={() => void handleTest(r)}
          />
          <CoreButton
            label={r.isActive ? t('common.inactive') : t('common.active')}
            size="sm"
            variant="default"
            onPress={() => void handleToggleActive(r)}
          />
          <CoreButton
            label={t('common.delete')}
            size="sm"
            variant="danger"
            onPress={() => handleDelete(r)}
          />
        </View>
      ),
    },
  ];

  return (
    <View>
      <PageHeader
        title={t('webhooks.title')}
        actions={
          <CoreButton
            label={t('webhooks.newWebhook')}
            icon="add"
            variant="primary"
            onPress={() => setViewMode('form')}
          />
        }
      />

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator size="small" color={theme.primary} />
        </View>
      ) : (
        <DataTable
          columns={columns}
          data={hooks}
          keyExtractor={(r) => r.id}
          emptyTitle={t('webhooks.emptyTitle')}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  backRow: { marginBottom: 4, alignItems: 'flex-start' },
  loading: { paddingVertical: 32, alignItems: 'center' },
  bold: { fontSize: 13.5, fontWeight: '600' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
});
