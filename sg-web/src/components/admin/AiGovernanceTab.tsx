import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../context/ThemeContext';
import {
  aiService,
  type AiAuditLogItem,
  type AiManagerScope,
  type AiOverrideMode,
  type AiProviderItem,
  type AiProviderType,
  type AiSettingsItem,
  type AiUserOverrideItem,
} from '../../services/ai.service';
import { translateApiError } from '../../i18n/errorMapper';
import { showAlert, showConfirm } from '../../utils/dialog';
import {
  AsyncCombobox,
  fetchGroupOptions,
  fetchUserOptions,
} from '../ui/AsyncCombobox';
import {
  CoreButton,
  CoreField,
  CoreInput,
  DataTable,
  FilterBar,
  KpiCard,
  PageHeader,
  SectionCard,
  StatusPill,
  SurfaceCard,
  type DataTableColumn,
} from '../ui/CoreUI';

type SubTab = 'providers' | 'access' | 'audit';

const PROVIDER_TYPES: Array<{ value: AiProviderType; label: string; defaultModel: string }> = [
  { value: 'anthropic', label: 'Anthropic (Claude)', defaultModel: 'claude-3-5-sonnet-latest' },
  { value: 'openai', label: 'OpenAI (ChatGPT)', defaultModel: 'gpt-4o-mini' },
  { value: 'gemini', label: 'Google Gemini', defaultModel: 'gemini-2.0-flash' },
  { value: 'openai_compatible', label: 'OpenAI-Compatible (Ollama / vLLM / Azure)', defaultModel: 'llama3.1' },
];

const ALL_ROLES = ['admin', 'manager', 'creator', 'user'] as const;

export function AiGovernanceTab() {
  const { t } = useTranslation();
  const { theme } = useTheme();

  const [subTab, setSubTab] = useState<SubTab>('providers');
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<AiSettingsItem | null>(null);
  const [providers, setProviders] = useState<AiProviderItem[]>([]);
  const [overrides, setOverrides] = useState<AiUserOverrideItem[]>([]);
  const [knowledge, setKnowledge] = useState<{ indexedSteps: number; lastIndexedAt: string | null }>({
    indexedSteps: 0,
    lastIndexedAt: null,
  });

  // Provider form state
  const [formOpen, setFormOpen] = useState(false);
  const [editingProviderId, setEditingProviderId] = useState<string | null>(null);
  const [pName, setPName] = useState('');
  const [pType, setPType] = useState<AiProviderType>('openai');
  const [pModel, setPModel] = useState('gpt-4o-mini');
  const [pBaseUrl, setPBaseUrl] = useState('');
  const [pApiKey, setPApiKey] = useState('');
  const [pMaxTokens, setPMaxTokens] = useState('1024');
  const [pTemp, setPTemp] = useState('0.2');
  const [pActive, setPActive] = useState(true);
  const [savingProvider, setSavingProvider] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);

  // Access & Policy state
  const [savingSettings, setSavingSettings] = useState(false);
  const [overrideUserId, setOverrideUserId] = useState<string | null>(null);
  const [overrideMode, setOverrideMode] = useState<AiOverrideMode>('deny');
  const [overrideLimit, setOverrideLimit] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [savingOverride, setSavingOverride] = useState(false);

  // Audit & Knowledge state
  const [reindexing, setReindexing] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AiAuditLogItem[]>([]);
  const [auditSummary, setAuditSummary] = useState({ totalRequests: 0, totalTokens: 0 });
  const [auditPage, setAuditPage] = useState(1);
  const [auditTotalPages, setAuditTotalPages] = useState(1);
  const [auditUserId, setAuditUserId] = useState<string | null>(null);
  const [auditStatus, setAuditStatus] = useState<string>('all');
  const [auditDays, setAuditDays] = useState<number>(30);
  const [loadingAudit, setLoadingAudit] = useState(false);

  const loadCore = useCallback(async () => {
    setLoading(true);
    try {
      const [st, provs, ovs, kb] = await Promise.all([
        aiService.getSettings(),
        aiService.listProviders(),
        aiService.listOverrides(),
        aiService.getKnowledgeStatus(),
      ]);
      setSettings(st);
      setProviders(provs);
      setOverrides(ovs);
      setKnowledge(kb);
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setLoading(false);
    }
  }, [t]);

  const loadAudit = useCallback(async () => {
    setLoadingAudit(true);
    try {
      const res = await aiService.listAuditLogs({
        userId: auditUserId,
        status: auditStatus,
        days: auditDays,
        page: auditPage,
        pageSize: 20,
      });
      setAuditLogs(res.logs);
      setAuditSummary(res.summary);
      setAuditTotalPages(Math.max(1, res.pagination.totalPages));
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setLoadingAudit(false);
    }
  }, [auditDays, auditPage, auditStatus, auditUserId, t]);

  useEffect(() => {
    void loadCore();
  }, [loadCore]);

  useEffect(() => {
    if (subTab === 'audit') {
      void loadAudit();
    }
  }, [subTab, loadAudit]);

  const openNewProvider = () => {
    setEditingProviderId(null);
    setPName('');
    setPType('openai');
    setPModel('gpt-4o-mini');
    setPBaseUrl('');
    setPApiKey('');
    setPMaxTokens('1024');
    setPTemp('0.2');
    setPActive(providers.length === 0);
    setFormOpen(true);
  };

  const openEditProvider = (p: AiProviderItem) => {
    setEditingProviderId(p.id);
    setPName(p.name);
    setPType(p.providerType);
    setPModel(p.model);
    setPBaseUrl(p.baseUrl || '');
    setPApiKey('');
    setPMaxTokens(String(p.maxTokens));
    setPTemp(String(p.temperature));
    setPActive(p.isActive);
    setFormOpen(true);
  };

  const handleSaveProvider = async () => {
    if (!pName.trim() || !pModel.trim()) {
      showAlert(t('common.error'), t('common.requiredField'));
      return;
    }
    setSavingProvider(true);
    try {
      const payload = {
        name: pName.trim(),
        providerType: pType,
        model: pModel.trim(),
        baseUrl: pBaseUrl.trim() || null,
        ...(pApiKey.trim() ? { apiKey: pApiKey.trim() } : {}),
        maxTokens: Math.max(64, Number(pMaxTokens) || 1024),
        temperature: Math.min(2, Math.max(0, Number(pTemp) || 0.2)),
      };
      if (editingProviderId) {
        await aiService.updateProvider(editingProviderId, payload);
      } else {
        await aiService.createProvider({ ...payload, isActive: pActive });
      }
      setFormOpen(false);
      showAlert(t('common.success'), t('aiAdmin.providerSaved'));
      await loadCore();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSavingProvider(false);
    }
  };

  const handleTestProvider = async (providerId?: string) => {
    setTestingId(providerId ?? 'draft');
    try {
      const res = await aiService.testProvider(
        providerId
          ? { providerId }
          : {
              providerType: pType,
              model: pModel.trim(),
              baseUrl: pBaseUrl.trim() || null,
              apiKey: pApiKey.trim() || null,
            },
      );
      showAlert(
        res.ok ? t('common.success') : t('common.error'),
        `${res.message} (${res.latencyMs}ms)`,
      );
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setTestingId(null);
    }
  };

  const handleActivateProvider = async (id: string) => {
    try {
      await aiService.activateProvider(id);
      showAlert(t('common.success'), t('aiAdmin.providerActivated'));
      await loadCore();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    }
  };

  const handleDeleteProvider = (p: AiProviderItem) => {
    showConfirm(t('common.delete'), `"${p.name}"?`, async () => {
      try {
        await aiService.deleteProvider(p.id);
        await loadCore();
      } catch (err) {
        showAlert(t('common.error'), translateApiError(err));
      }
    });
  };

  const handleSaveSettings = async (patch?: Partial<AiSettingsItem>) => {
    if (!settings) return;
    setSavingSettings(true);
    try {
      const updated = await aiService.updateSettings(patch ?? settings);
      setSettings(updated);
      showAlert(t('common.success'), t('aiAdmin.settingsSaved'));
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAddOverride = async () => {
    if (!overrideUserId) return;
    setSavingOverride(true);
    try {
      await aiService.upsertOverride(overrideUserId, {
        mode: overrideMode,
        dailyMessageLimitOverride: overrideLimit.trim() ? Number(overrideLimit) : null,
        reason: overrideReason.trim(),
      });
      setOverrideUserId(null);
      setOverrideLimit('');
      setOverrideReason('');
      showAlert(t('common.success'), t('aiAdmin.overrideSaved'));
      await loadCore();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSavingOverride(false);
    }
  };

  const handleDeleteOverride = (ov: AiUserOverrideItem) => {
    showConfirm(t('common.delete'), `${ov.userName}?`, async () => {
      try {
        await aiService.deleteOverride(ov.userId);
        await loadCore();
      } catch (err) {
        showAlert(t('common.error'), translateApiError(err));
      }
    });
  };

  const handleReindex = async () => {
    setReindexing(true);
    try {
      const res = await aiService.reindexKnowledge();
      setKnowledge({ indexedSteps: res.indexedSteps, lastIndexedAt: res.indexedAt });
      showAlert(
        t('common.success'),
        t('aiAdmin.reindexSuccess', { count: res.indexedSteps }),
      );
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setReindexing(false);
    }
  };

  if (loading || !settings) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="small" color={theme.primary} />
      </View>
    );
  }

  const providerCols: DataTableColumn<AiProviderItem>[] = [
    {
      key: 'name',
      header: t('groups.name'),
      flex: 1.5,
      render: (p) => (
        <View>
          <Text style={[styles.bold, { color: theme.textPrimary }]}>{p.name}</Text>
          <Text style={{ color: theme.textMuted, fontSize: 12 }}>
            {p.providerType} · {p.model}
          </Text>
        </View>
      ),
    },
    {
      key: 'key',
      header: t('aiAdmin.apiKeyLabel'),
      width: 140,
      render: (p) => (
        <Text style={{ color: theme.textSecondary, fontSize: 12.5 }}>
          {p.apiKeyMasked || '—'}
        </Text>
      ),
    },
    {
      key: 'status',
      header: t('learning.colStatus'),
      width: 110,
      render: (p) => (
        <StatusPill
          label={p.isActive ? t('aiAdmin.activeProvider') : t('common.inactive')}
          tone={p.isActive ? 'ok' : 'neutral'}
        />
      ),
    },
    {
      key: 'actions',
      header: t('learning.colActions'),
      width: 300,
      align: 'right',
      render: (p) => (
        <View style={styles.rowActions}>
          {!p.isActive ? (
            <CoreButton
              label={t('aiAdmin.activateBtn')}
              size="sm"
              variant="primary"
              onPress={() => void handleActivateProvider(p.id)}
            />
          ) : null}
          <CoreButton
            label={testingId === p.id ? t('common.loading') : t('aiAdmin.testBtn')}
            size="sm"
            variant="tonal"
            disabled={testingId === p.id}
            onPress={() => void handleTestProvider(p.id)}
          />
          <CoreButton
            label={t('common.edit')}
            size="sm"
            variant="default"
            onPress={() => openEditProvider(p)}
          />
          <CoreButton
            label={t('common.delete')}
            size="sm"
            variant="danger"
            onPress={() => handleDeleteProvider(p)}
          />
        </View>
      ),
    },
  ];

  const auditCols: DataTableColumn<AiAuditLogItem>[] = [
    {
      key: 'date',
      header: t('aiAdmin.colDate'),
      width: 145,
      render: (r) => (
        <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
          {new Date(r.createdAt).toLocaleString()}
        </Text>
      ),
    },
    {
      key: 'user',
      header: t('users.colName'),
      flex: 1.3,
      render: (r) => (
        <View>
          <Text style={[styles.bold, { color: theme.textPrimary }]}>{r.userName}</Text>
          <Text style={{ color: theme.textMuted, fontSize: 11.5 }}>{r.userEmail}</Text>
        </View>
      ),
    },
    {
      key: 'model',
      header: t('aiAdmin.modelLabel'),
      flex: 1.2,
      render: (r) => (
        <Text style={{ color: theme.textSecondary, fontSize: 12.5 }}>
          {r.providerName ? `${r.providerName} (${r.model})` : '—'}
        </Text>
      ),
    },
    {
      key: 'tokens',
      header: t('aiAdmin.colTokens'),
      width: 110,
      render: (r) => (
        <Text style={{ color: theme.textSecondary, fontSize: 12.5 }}>
          {r.inputTokens + r.outputTokens}
        </Text>
      ),
    },
    {
      key: 'status',
      header: t('learning.colStatus'),
      width: 120,
      render: (r) => (
        <StatusPill
          label={r.status}
          tone={r.status === 'success' ? 'ok' : r.status === 'error' ? 'danger' : 'warn'}
        />
      ),
    },
  ];

  return (
    <View style={{ gap: 14 }}>
      <PageHeader
        title={t('aiAdmin.title')}
        subtitle={t('aiAdmin.subtitle')}
        actions={
          <View style={styles.switchRow}>
            <Switch
              value={settings.isEnabled}
              onValueChange={(v) => void handleSaveSettings({ isEnabled: v })}
              trackColor={{ false: theme.borderDefault, true: theme.primary }}
            />
            <Text style={{ color: theme.textPrimary, fontWeight: '600', fontSize: 13 }}>
              {settings.isEnabled ? t('aiAdmin.enabledLabel') : t('aiAdmin.disabledLabel')}
            </Text>
          </View>
        }
      />

      <FilterBar>
        {(
          [
            { key: 'providers', label: t('aiAdmin.tabProviders') },
            { key: 'access', label: t('aiAdmin.tabAccess') },
            { key: 'audit', label: t('aiAdmin.tabAudit') },
          ] as Array<{ key: SubTab; label: string }>
        ).map((tab) => (
          <CoreButton
            key={tab.key}
            label={tab.label}
            size="sm"
            variant={subTab === tab.key ? 'primary' : 'default'}
            onPress={() => setSubTab(tab.key)}
          />
        ))}
      </FilterBar>

      {subTab === 'providers' ? (
        <View style={{ gap: 14 }}>
          {formOpen ? (
            <SectionCard
              title={editingProviderId ? t('aiAdmin.editProviderTitle') : t('aiAdmin.newProviderTitle')}
              icon="sparkles-outline"
            >
              <View style={styles.rowWrap}>
                <CoreField label={t('groups.name')} style={{ flex: 1, minWidth: 220 }}>
                  <CoreInput value={pName} onChangeText={setPName} placeholder="Ex.: Claude Produção" />
                </CoreField>
                <CoreField label={t('aiAdmin.modelLabel')} style={{ flex: 1, minWidth: 220 }}>
                  <CoreInput value={pModel} onChangeText={setPModel} placeholder="gpt-4o-mini" />
                </CoreField>
              </View>

              <CoreField label={t('aiAdmin.providerTypeLabel')}>
                <View style={styles.rowWrap}>
                  {PROVIDER_TYPES.map((pt) => (
                    <CoreButton
                      key={pt.value}
                      label={pt.label}
                      size="sm"
                      variant={pType === pt.value ? 'primary' : 'default'}
                      onPress={() => {
                        setPType(pt.value);
                        if (!editingProviderId) setPModel(pt.defaultModel);
                      }}
                    />
                  ))}
                </View>
              </CoreField>

              <View style={styles.rowWrap}>
                <CoreField label={t('aiAdmin.apiKeyLabel')} style={{ flex: 1, minWidth: 240 }}>
                  <CoreInput
                    value={pApiKey}
                    onChangeText={setPApiKey}
                    placeholder={editingProviderId ? t('aiAdmin.apiKeyKeepHint') : 'sk-...'}
                    secureTextEntry
                  />
                </CoreField>
                <CoreField label={t('aiAdmin.baseUrlLabel')} style={{ flex: 1, minWidth: 240 }}>
                  <CoreInput
                    value={pBaseUrl}
                    onChangeText={setPBaseUrl}
                    placeholder={pType === 'openai_compatible' ? 'http://localhost:11434/v1' : 'https://...'}
                  />
                </CoreField>
              </View>

              <View style={styles.rowWrap}>
                <CoreField label={t('aiAdmin.maxTokensLabel')} style={{ width: 160 }}>
                  <CoreInput value={pMaxTokens} onChangeText={setPMaxTokens} keyboardType="numeric" />
                </CoreField>
                <CoreField label={t('aiAdmin.temperatureLabel')} style={{ width: 160 }}>
                  <CoreInput value={pTemp} onChangeText={setPTemp} keyboardType="numeric" />
                </CoreField>
              </View>

              <View style={[styles.rowActions, { marginTop: 8 }]}>
                <CoreButton
                  label={testingId === 'draft' ? t('common.loading') : t('aiAdmin.testBtn')}
                  icon="flash-outline"
                  size="sm"
                  variant="tonal"
                  disabled={testingId === 'draft'}
                  onPress={() => void handleTestProvider()}
                />
                <CoreButton
                  label={t('common.cancel')}
                  size="sm"
                  variant="default"
                  onPress={() => setFormOpen(false)}
                />
                <CoreButton
                  label={savingProvider ? t('common.saving') : t('common.save')}
                  icon="save-outline"
                  size="sm"
                  variant="primary"
                  disabled={savingProvider}
                  onPress={() => void handleSaveProvider()}
                />
              </View>
            </SectionCard>
          ) : (
            <View style={{ alignItems: 'flex-start' }}>
              <CoreButton
                label={t('aiAdmin.newProviderBtn')}
                icon="add"
                variant="primary"
                onPress={openNewProvider}
              />
            </View>
          )}

          <DataTable
            columns={providerCols}
            data={providers}
            keyExtractor={(p) => p.id}
            emptyTitle={t('aiAdmin.noProviders')}
          />
        </View>
      ) : null}

      {subTab === 'access' ? (
        <View style={{ gap: 14 }}>
          <SectionCard title={t('aiAdmin.accessPoliciesTitle')} icon="shield-checkmark-outline">
            <CoreField label={t('aiAdmin.allowedRolesLabel')}>
              <View style={styles.rowWrap}>
                {ALL_ROLES.map((r) => {
                  const active = settings.allowedRoles.includes(r);
                  return (
                    <CoreButton
                      key={r}
                      label={t(`roles.${r}`)}
                      size="sm"
                      variant={active ? 'primary' : 'default'}
                      onPress={() =>
                        setSettings((prev) =>
                          prev
                            ? {
                                ...prev,
                                allowedRoles: active
                                  ? prev.allowedRoles.filter((x) => x !== r)
                                  : [...prev.allowedRoles, r],
                              }
                            : prev,
                        )
                      }
                    />
                  );
                })}
              </View>
            </CoreField>

            <CoreField label={t('aiAdmin.allowedGroupsLabel')}>
              <AsyncCombobox
                mode="multi"
                value={settings.allowedGroupIds}
                onChange={(vals) =>
                  setSettings((prev) => (prev ? { ...prev, allowedGroupIds: vals } : prev))
                }
                fetcher={fetchGroupOptions}
                placeholder={t('aiAdmin.allowedGroupsPlaceholder')}
              />
            </CoreField>

            <View style={{ gap: 8, marginVertical: 6 }}>
              <View style={styles.switchRow}>
                <Switch
                  value={settings.allowTrainingQa}
                  onValueChange={(v) =>
                    setSettings((prev) => (prev ? { ...prev, allowTrainingQa: v } : prev))
                  }
                />
                <Text style={{ color: theme.textPrimary, fontSize: 13.5 }}>
                  {t('aiAdmin.policyTrainingQa')}
                </Text>
              </View>
              <View style={styles.switchRow}>
                <Switch
                  value={settings.allowSelfAnalytics}
                  onValueChange={(v) =>
                    setSettings((prev) => (prev ? { ...prev, allowSelfAnalytics: v } : prev))
                  }
                />
                <Text style={{ color: theme.textPrimary, fontSize: 13.5 }}>
                  {t('aiAdmin.policySelfAnalytics')}
                </Text>
              </View>
              <View style={styles.switchRow}>
                <Switch
                  value={settings.allowTeamAnalytics}
                  onValueChange={(v) =>
                    setSettings((prev) => (prev ? { ...prev, allowTeamAnalytics: v } : prev))
                  }
                />
                <Text style={{ color: theme.textPrimary, fontSize: 13.5 }}>
                  {t('aiAdmin.policyTeamAnalytics')}
                </Text>
              </View>
            </View>

            <CoreField label={t('aiAdmin.managerScopeLabel')}>
              <View style={styles.rowWrap}>
                {(
                  [
                    { key: 'managed_groups', label: t('aiAdmin.scopeManaged') },
                    { key: 'global', label: t('aiAdmin.scopeGlobal') },
                  ] as Array<{ key: AiManagerScope; label: string }>
                ).map((sc) => (
                  <CoreButton
                    key={sc.key}
                    label={sc.label}
                    size="sm"
                    variant={settings.managerScope === sc.key ? 'primary' : 'default'}
                    onPress={() =>
                      setSettings((prev) => (prev ? { ...prev, managerScope: sc.key } : prev))
                    }
                  />
                ))}
              </View>
            </CoreField>

            <View style={styles.rowWrap}>
              <CoreField label={t('aiAdmin.dailyLimitLabel')} style={{ width: 220 }}>
                <CoreInput
                  value={String(settings.dailyMessageLimit)}
                  onChangeText={(v) =>
                    setSettings((prev) =>
                      prev ? { ...prev, dailyMessageLimit: Number(v) || 0 } : prev,
                    )
                  }
                  keyboardType="numeric"
                />
              </CoreField>
              <CoreField label={t('aiAdmin.monthlyTokenLimitLabel')} style={{ width: 220 }}>
                <CoreInput
                  value={String(settings.monthlyTokenLimit)}
                  onChangeText={(v) =>
                    setSettings((prev) =>
                      prev ? { ...prev, monthlyTokenLimit: Number(v) || 0 } : prev,
                    )
                  }
                  keyboardType="numeric"
                />
              </CoreField>
            </View>

            <CoreField label={t('aiAdmin.systemInstructionsLabel')}>
              <CoreInput
                value={settings.systemInstructions}
                onChangeText={(v) =>
                  setSettings((prev) => (prev ? { ...prev, systemInstructions: v } : prev))
                }
                multiline
              />
            </CoreField>

            <View style={{ alignItems: 'flex-start', marginTop: 6 }}>
              <CoreButton
                label={savingSettings ? t('common.saving') : t('common.save')}
                icon="save-outline"
                variant="primary"
                disabled={savingSettings}
                onPress={() => void handleSaveSettings()}
              />
            </View>
          </SectionCard>

          <SectionCard title={t('aiAdmin.overridesTitle')} icon="person-outline">
            <View style={styles.rowWrap}>
              <View style={{ flex: 1, minWidth: 240 }}>
                <AsyncCombobox
                  mode="single"
                  value={overrideUserId}
                  onChange={setOverrideUserId}
                  fetcher={fetchUserOptions}
                  placeholder={t('training.share.searchUser')}
                />
              </View>
              <CoreButton
                label={t('aiAdmin.modeAllow')}
                size="sm"
                variant={overrideMode === 'allow' ? 'primary' : 'default'}
                onPress={() => setOverrideMode('allow')}
              />
              <CoreButton
                label={t('aiAdmin.modeDeny')}
                size="sm"
                variant={overrideMode === 'deny' ? 'danger' : 'default'}
                onPress={() => setOverrideMode('deny')}
              />
              <CoreInput
                value={overrideLimit}
                onChangeText={setOverrideLimit}
                placeholder={t('aiAdmin.customDailyLimit')}
                keyboardType="numeric"
                style={{ width: 140 }}
              />
              <CoreButton
                label={savingOverride ? t('common.saving') : t('common.save')}
                size="sm"
                variant="primary"
                disabled={!overrideUserId || savingOverride}
                onPress={() => void handleAddOverride()}
              />
            </View>

            {overrides.length === 0 ? (
              <Text style={{ color: theme.textMuted, fontSize: 13, marginTop: 10 }}>
                {t('aiAdmin.noOverrides')}
              </Text>
            ) : (
              <View style={{ gap: 8, marginTop: 12 }}>
                {overrides.map((ov) => (
                  <SurfaceCard key={ov.userId} style={styles.overrideRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.bold, { color: theme.textPrimary }]}>
                        {ov.userName} ({ov.userEmail})
                      </Text>
                      <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                        {ov.dailyMessageLimitOverride != null
                          ? `${t('aiAdmin.dailyLimitLabel')}: ${ov.dailyMessageLimitOverride}`
                          : ov.reason || '—'}
                      </Text>
                    </View>
                    <StatusPill
                      label={ov.mode === 'allow' ? t('aiAdmin.modeAllow') : t('aiAdmin.modeDeny')}
                      tone={ov.mode === 'allow' ? 'ok' : 'danger'}
                    />
                    <CoreButton
                      label={t('common.delete')}
                      size="sm"
                      variant="ghost"
                      onPress={() => handleDeleteOverride(ov)}
                    />
                  </SurfaceCard>
                ))}
              </View>
            )}
          </SectionCard>
        </View>
      ) : null}

      {subTab === 'audit' ? (
        <View style={{ gap: 14 }}>
          <View style={styles.kpiRow}>
            <KpiCard
              label={t('aiAdmin.kpiRequests')}
              value={auditSummary.totalRequests}
              icon="chatbubbles-outline"
              accentColor={theme.primary}
            />
            <KpiCard
              label={t('aiAdmin.kpiTokens')}
              value={auditSummary.totalTokens}
              icon="speedometer-outline"
              accentColor={theme.info}
            />
            <KpiCard
              label={t('aiAdmin.kpiIndexedSteps')}
              value={knowledge.indexedSteps}
              hint={
                knowledge.lastIndexedAt
                  ? new Date(knowledge.lastIndexedAt).toLocaleString()
                  : t('aiAdmin.neverIndexed')
              }
              icon="library-outline"
              accentColor={theme.success}
            />
          </View>

          <SectionCard
            title={t('aiAdmin.knowledgeTitle')}
            subtitle={t('aiAdmin.knowledgeSubtitle')}
            icon="library-outline"
            actionLabel={reindexing ? t('common.loading') : t('aiAdmin.reindexBtn')}
            onAction={() => void handleReindex()}
          >
            <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
              {t('aiAdmin.knowledgeCount', { count: knowledge.indexedSteps })}
            </Text>
          </SectionCard>

          <FilterBar>
            <AsyncCombobox
              mode="single"
              value={auditUserId}
              onChange={(v) => {
                setAuditUserId(v);
                setAuditPage(1);
              }}
              fetcher={fetchUserOptions}
              placeholder={t('training.share.searchUser')}
              style={{ minWidth: 220 }}
            />
            {(['all', 'success', 'error', 'blocked', 'quota_exceeded'] as const).map((st) => (
              <CoreButton
                key={st}
                label={st === 'all' ? t('common.all') : st}
                size="sm"
                variant={auditStatus === st ? 'primary' : 'default'}
                onPress={() => {
                  setAuditStatus(st);
                  setAuditPage(1);
                }}
              />
            ))}
            {[7, 30, 90].map((d) => (
              <CoreButton
                key={d}
                label={`${d}d`}
                size="sm"
                variant={auditDays === d ? 'primary' : 'default'}
                onPress={() => {
                  setAuditDays(d);
                  setAuditPage(1);
                }}
              />
            ))}
          </FilterBar>

          {loadingAudit ? (
            <View style={styles.loading}>
              <ActivityIndicator size="small" color={theme.primary} />
            </View>
          ) : (
            <>
              <DataTable
                columns={auditCols}
                data={auditLogs}
                keyExtractor={(r) => r.id}
                emptyTitle={t('aiAdmin.noAuditLogs')}
              />
              {auditTotalPages > 1 ? (
                <View style={styles.paginationRow}>
                  <CoreButton
                    label={t('common.previous')}
                    size="sm"
                    variant="default"
                    disabled={auditPage <= 1}
                    onPress={() => setAuditPage((p) => Math.max(1, p - 1))}
                  />
                  <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                    {auditPage} / {auditTotalPages}
                  </Text>
                  <CoreButton
                    label={t('common.next')}
                    size="sm"
                    variant="default"
                    disabled={auditPage >= auditTotalPages}
                    onPress={() => setAuditPage((p) => Math.min(auditTotalPages, p + 1))}
                  />
                </View>
              ) : null}
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { paddingVertical: 40, alignItems: 'center' },
  bold: { fontSize: 13.5, fontWeight: '600' },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  rowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'flex-end' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  overrideRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  kpiRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  paginationRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 12 },
});
