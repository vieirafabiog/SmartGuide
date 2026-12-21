import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../context/AuthContext';
import { useTheme } from '../../../context/ThemeContext';
import { translateApiError } from '../../../i18n/errorMapper';
import { stepsService } from '../../../services/steps.service';
import { trainingsService } from '../../../services/trainings.service';
import { storageService } from '../../../services/storage.service';
import { attachmentsService } from '../../../services/attachments.service';
import { lmsService } from '../../../services/lms.service';
import type {
  StepAttachment,
  Training,
  TrainingLevel,
  TrainingStatus,
  TrainingStep,
} from '../../../types/database';
import {
  AsyncCombobox,
  fetchCategoryOptions,
  fetchCertificateTemplateOptions,
  type ComboboxOption,
} from '../../../components/ui/AsyncCombobox';
import { RichTextEditor } from '../../../components/RichTextEditor';
import { QuizBuilder } from '../../../components/QuizBuilder';
import { FilePicker, type PickedFileItem } from '../../../components/FilePicker';
import { AccessDeniedView } from '../../../components/AccessDeniedView';
import { canEditTraining } from '../../../utils/permissions';
import { showAlert, showConfirm } from '../../../utils/dialog';
import {
  CoreButton,
  CoreField,
  CoreInput,
  DataTable,
  PageHeader,
  SectionCard,
  StatusPill,
  type DataTableColumn,
} from '../../../components/ui/CoreUI';

type EditorTab = 'steps' | 'details' | 'quiz' | 'versions';

const STATUSES: TrainingStatus[] = ['draft', 'published', 'archived'];
const LEVELS: TrainingLevel[] = ['beginner', 'intermediate', 'advanced'];

export default function EditTrainingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { user, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isWide = width >= 960;

  const [activeTab, setActiveTab] = useState<EditorTab>('steps');
  const [training, setTraining] = useState<Training | null>(null);
  const [steps, setSteps] = useState<TrainingStep[]>([]);
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);

  // Details & Settings
  const [detailTitle, setDetailTitle] = useState('');
  const [detailDescription, setDetailDescription] = useState('');
  const [detailCoverUrl, setDetailCoverUrl] = useState('');
  const [detailCoverPreviewUrl, setDetailCoverPreviewUrl] = useState('');
  const [detailStatus, setDetailStatus] = useState<TrainingStatus>('draft');
  const [detailIsPublic, setDetailIsPublic] = useState(true);
  const [detailAllowComments, setDetailAllowComments] = useState(true);
  const [detailLevel, setDetailLevel] = useState<TrainingLevel>('beginner');
  const [detailEstimatedMinutes, setDetailEstimatedMinutes] = useState('');
  const [detailTagsText, setDetailTagsText] = useState('');
  const [detailCertificateEnabled, setDetailCertificateEnabled] = useState(true);
  const [detailCertificateTemplateId, setDetailCertificateTemplateId] = useState<string | null>(null);
  const [detailValidityDays, setDetailValidityDays] = useState('');
  const [detailRequireAck, setDetailRequireAck] = useState(false);
  const [initialCategoryOptions, setInitialCategoryOptions] = useState<ComboboxOption[]>([]);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [savingDetails, setSavingDetails] = useState(false);

  // Steps Editor
  const [editingStepId, setEditingStepId] = useState<string | null>(null);
  const [stepTitle, setStepTitle] = useState('');
  const [stepContent, setStepContent] = useState('');
  const [attachments, setAttachments] = useState<StepAttachment[]>([]);
  const [resolvedThumbUrls, setResolvedThumbUrls] = useState<Record<string, string>>({});
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [uploadProgressLabel, setUploadProgressLabel] = useState('');
  const [savingStep, setSavingStep] = useState(false);

  // Versions
  const [versions, setVersions] = useState<
    Array<{
      id: string;
      versionNumber: number;
      status: 'draft' | 'published' | 'archived';
      changelog: string;
      publishedByName: string | null;
      publishedAt: string | null;
      createdAt: string;
    }>
  >([]);
  const [changelog, setChangelog] = useState('');
  const [publishingVersion, setPublishingVersion] = useState(false);
  const [versionActionId, setVersionActionId] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/(auth)/login' as never);
    }
  }, [authLoading, user, router]);

  const loadAll = useCallback(async () => {
    if (!id || authLoading || !user) return;
    try {
      setLoading(true);
      setAccessDenied(false);

      const tData = await trainingsService.getTrainingById(id);
      if (!tData || !canEditTraining(user, tData)) {
        setTraining(null);
        setAccessDenied(true);
        return;
      }

      const [sData, vList] = await Promise.all([
        stepsService.getSteps(id),
        lmsService.listVersions(id).catch(() => []),
      ]);

      setTraining(tData);
      setSteps(sData);
      setVersions(vList);

      setDetailTitle(tData.title);
      setDetailDescription(tData.description);
      setDetailCoverUrl(tData.cover_url || '');
      const resolvedCover = await storageService.resolveMediaUrl(tData.cover_url);
      setDetailCoverPreviewUrl(resolvedCover);
      setDetailStatus(tData.status);
      setDetailIsPublic(tData.is_public);
      setDetailAllowComments(tData.allow_comments ?? true);
      setDetailLevel(tData.level ?? 'beginner');
      setDetailEstimatedMinutes(
        tData.estimated_minutes ? String(tData.estimated_minutes) : '',
      );
      setDetailTagsText((tData.tags ?? []).join(', '));
      setDetailCertificateEnabled(tData.certificate_enabled ?? true);
      setDetailCertificateTemplateId(tData.certificate_template_id ?? null);
      setDetailValidityDays(tData.validity_days ? String(tData.validity_days) : '');
      setDetailRequireAck(Boolean(tData.require_acknowledgement));
      setSelectedCategoryIds((tData.categories || []).map((c) => c.id));
      setInitialCategoryOptions(
        (tData.categories || []).map((c) => ({ value: c.id, label: c.name, color: c.color })),
      );
    } catch {
      setTraining(null);
      setAccessDenied(true);
    } finally {
      setLoading(false);
    }
  }, [id, authLoading, user]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    let cancelled = false;
    Promise.all(
      attachments.map(async (att) => {
        if (att.file_type === 'image' && att.file_url) {
          return [att.id, await storageService.resolveMediaUrl(att.file_url)] as const;
        }
        return null;
      }),
    ).then((pairs) => {
      if (cancelled) return;
      const next: Record<string, string> = {};
      for (const p of pairs) {
        if (p) next[p[0]] = p[1];
      }
      setResolvedThumbUrls(next);
    });
    return () => {
      cancelled = true;
    };
  }, [attachments]);

  const handleExportSg = async () => {
    if (!id) return;
    try {
      await lmsService.downloadSgPackage(id, training?.title || 'treinamento');
      showAlert(t('common.success'), t('sgPackage.exportBtn'));
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    }
  };

  const handleCoverUpload = async (files: PickedFileItem[]) => {
    if (!files || files.length === 0) return;
    try {
      setIsUploadingCover(true);
      const uploaded = await storageService.uploadMedia('training-covers', files[0]!, undefined, {
        trainingId: id,
      });
      setDetailCoverUrl(uploaded.url);
      const resolved = await storageService.resolveMediaUrl(uploaded.signedUrl || uploaded.url);
      setDetailCoverPreviewUrl(resolved);
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setIsUploadingCover(false);
    }
  };

  const handleSaveDetails = async () => {
    if (!id || !detailTitle.trim()) {
      showAlert(t('common.error'), t('training.create.titleRequired'));
      return;
    }
    setSavingDetails(true);
    try {
      const parsedMinutes = detailEstimatedMinutes.trim()
        ? Math.max(1, Number(detailEstimatedMinutes) || 1)
        : null;
      const parsedValidity = detailValidityDays.trim()
        ? Math.max(1, Number(detailValidityDays) || 1)
        : null;
      const parsedTags = detailTagsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const updated = await trainingsService.updateTraining(id, {
        title: detailTitle.trim(),
        description: detailDescription.trim(),
        coverUrl: detailCoverUrl.trim() || null,
        status: detailStatus,
        isPublic: detailIsPublic,
        allowComments: detailAllowComments,
        level: detailLevel,
        estimatedMinutes: parsedMinutes,
        tags: parsedTags,
        certificateEnabled: detailCertificateEnabled,
        certificateTemplateId: detailCertificateEnabled ? detailCertificateTemplateId : null,
        validityDays: parsedValidity,
        requireAcknowledgement: detailRequireAck,
        categoryIds: selectedCategoryIds,
      });
      setTraining(updated);
      showAlert(t('common.success'), t('training.edit.detailsUpdated'));
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSavingDetails(false);
    }
  };

  const resetStepForm = () => {
    setEditingStepId(null);
    setStepTitle('');
    setStepContent('');
    setAttachments([]);
  };

  const handleEditStep = (step: TrainingStep) => {
    setEditingStepId(step.id);
    setStepTitle(step.title);
    setStepContent(step.content);
    setAttachments(step.attachments || []);
  };

  const handleFilesSelected = async (files: PickedFileItem[]) => {
    if (!files || files.length === 0 || !id) return;
    try {
      setIsUploadingMedia(true);
      for (let idx = 0; idx < files.length; idx += 1) {
        const file = files[idx]!;
        setUploadProgressLabel(`${idx + 1}/${files.length} · ${file.name}`);
        const result = await storageService.uploadMedia('step-attachments', file, undefined, {
          trainingId: id,
        });
        if (editingStepId) {
          const attachment = await attachmentsService.createAttachment(editingStepId, {
            fileName: result.fileName,
            storageKey: result.storageKey,
            fileUrl: result.url,
            fileType: result.fileType,
            mimeType: result.mimeType,
            fileSize: result.fileSize,
          });
          setAttachments((prev) => [...prev, attachment]);
        } else {
          setAttachments((prev) => [
            ...prev,
            {
              id: `temp-${Date.now()}-${Math.random()}`,
              step_id: '',
              file_name: result.fileName,
              storage_key: result.storageKey,
              file_url: result.url,
              file_type: result.fileType,
              mime_type: result.mimeType,
              file_size: result.fileSize,
            },
          ]);
        }
      }
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setIsUploadingMedia(false);
      setUploadProgressLabel('');
    }
  };

  const handleRemoveAttachment = async (attId: string) => {
    if (editingStepId && !attId.startsWith('temp-')) {
      await attachmentsService.deleteAttachment(attId);
    }
    setAttachments((prev) => prev.filter((a) => a.id !== attId));
  };

  const handleSaveStep = async () => {
    if (!id) return;
    if (!stepTitle.trim()) {
      showAlert(t('common.error'), t('common.requiredField'));
      return;
    }
    setSavingStep(true);
    try {
      if (editingStepId) {
        await stepsService.updateStep(editingStepId, {
          title: stepTitle.trim(),
          content: stepContent.trim(),
        });
        const persistedIds = attachments.filter((a) => !a.id.startsWith('temp-')).map((a) => a.id);
        if (persistedIds.length > 0) {
          await attachmentsService.reorderAttachments(editingStepId, persistedIds);
        }
        showAlert(t('common.success'), t('training.edit.stepUpdated'));
      } else {
        const step = await stepsService.createStep(id, {
          title: stepTitle.trim(),
          content: stepContent.trim(),
          stepOrder: steps.length + 1,
        });
        for (let i = 0; i < attachments.length; i += 1) {
          const att = attachments[i]!;
          await attachmentsService.createAttachment(step.id, {
            fileName: att.file_name,
            storageKey: att.storage_key || att.file_url,
            fileUrl: att.file_url,
            fileType: att.file_type,
            mimeType: att.mime_type || 'application/octet-stream',
            fileSize: att.file_size || 0,
            attOrder: i + 1,
          });
        }
        showAlert(t('common.success'), t('training.edit.stepAdded'));
      }
      resetStepForm();
      await loadAll();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSavingStep(false);
    }
  };

  const handleDeleteStep = (stepId: string, title: string) => {
    showConfirm(
      t('training.edit.deleteStepTitle'),
      t('training.edit.deleteStepConfirm', { title }),
      async () => {
        try {
          await stepsService.deleteStep(stepId);
          setSteps((prev) => prev.filter((s) => s.id !== stepId));
          if (editingStepId === stepId) resetStepForm();
        } catch (err) {
          showAlert(t('common.error'), translateApiError(err));
        }
      },
    );
  };

  const moveStep = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= steps.length || !id) return;
    const prev = steps;
    const next = [...steps];
    const tmp = next[index]!;
    next[index] = next[target]!;
    next[target] = tmp;
    setSteps(next);
    try {
      const reordered = await stepsService.reorderSteps(
        id,
        next.map((s) => s.id),
      );
      setSteps(reordered);
    } catch (err) {
      setSteps(prev);
      showAlert(t('common.error'), translateApiError(err));
    }
  };

  const handleCreateDraftVersion = async () => {
    if (!id) return;
    setPublishingVersion(true);
    try {
      const res = (await lmsService.createVersionDraft(id, changelog.trim())) as {
        version: { versionNumber: number };
      };
      setChangelog('');
      showAlert(
        t('common.success'),
        t('training.draftVersionCreated', { ver: res.version.versionNumber }),
      );
      await loadAll();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setPublishingVersion(false);
    }
  };

  const handlePublishVersion = (versionId: string, versionNumber: number) => {
    if (!id) return;
    showConfirm(
      t('training.publishVersion'),
      t('training.confirmPublishVersion', { ver: versionNumber }),
      async () => {
        setVersionActionId(versionId);
        try {
          await lmsService.publishVersion(id, versionId);
          showAlert(t('common.success'), t('training.versionPublished', { ver: versionNumber }));
          await loadAll();
        } catch (err) {
          showAlert(t('common.error'), translateApiError(err));
        } finally {
          setVersionActionId(null);
        }
      },
    );
  };

  const handleRestoreVersion = (versionId: string, versionNumber: number) => {
    if (!id) return;
    showConfirm(
      t('training.restoreVersion'),
      t('training.confirmRestoreVersion', { ver: versionNumber }),
      async () => {
        setVersionActionId(versionId);
        try {
          await lmsService.restoreVersion(id, versionId);
          showAlert(t('common.success'), t('training.versionRestored', { ver: versionNumber }));
          await loadAll();
        } catch (err) {
          showAlert(t('common.error'), translateApiError(err));
        } finally {
          setVersionActionId(null);
        }
      },
    );
  };

  const handleDeleteDraftVersion = (versionId: string, versionNumber: number) => {
    if (!id) return;
    showConfirm(
      t('training.deleteDraftVersion'),
      t('training.confirmDeleteDraftVersion', { ver: versionNumber }),
      async () => {
        setVersionActionId(versionId);
        try {
          await lmsService.deleteDraftVersion(id, versionId);
          await loadAll();
        } catch (err) {
          showAlert(t('common.error'), translateApiError(err));
        } finally {
          setVersionActionId(null);
        }
      },
    );
  };

  if (authLoading || !user || loading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bgCanvas }]}>
        <ActivityIndicator size="small" color={theme.primary} />
      </View>
    );
  }

  if (accessDenied || !training || !canEditTraining(user, training)) {
    return (
      <AccessDeniedView
        backHref={id ? `/training/${id}` : '/'}
        backLabel={t('common.back')}
      />
    );
  }

  const versionCols: DataTableColumn<(typeof versions)[number]>[] = [
    {
      key: 'ver',
      header: 'v',
      width: 72,
      render: (v) => <StatusPill label={`v${v.versionNumber}`} tone="primary" />,
    },
    {
      key: 'status',
      header: t('learning.colStatus'),
      width: 115,
      render: (v) => (
        <StatusPill
          label={t(`training.versionStatus.${v.status}`)}
          tone={v.status === 'published' ? 'ok' : v.status === 'draft' ? 'warn' : 'neutral'}
        />
      ),
    },
    {
      key: 'changelog',
      header: t('training.changelogLabel'),
      flex: 2,
      render: (v) => (
        <Text style={{ color: theme.textPrimary, fontSize: 13 }}>{v.changelog || '—'}</Text>
      ),
    },
    {
      key: 'author',
      header: t('auth.name'),
      width: 140,
      render: (v) => (
        <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
          {v.publishedByName || '—'}
        </Text>
      ),
    },
    {
      key: 'date',
      header: t('common.createdAt'),
      width: 110,
      render: (v) => (
        <Text style={{ color: theme.textMuted, fontSize: 12.5 }}>
          {new Date(v.publishedAt || v.createdAt).toLocaleDateString()}
        </Text>
      ),
    },
    {
      key: 'actions',
      header: t('learning.colActions'),
      width: 240,
      align: 'right',
      render: (v) => {
        const busy = versionActionId === v.id;
        return (
          <View style={{ flexDirection: 'row', gap: 6, justifyContent: 'flex-end' }}>
            {v.status === 'draft' ? (
              <CoreButton
                label={t('training.publishVersion')}
                size="sm"
                variant="primary"
                disabled={busy}
                onPress={() => handlePublishVersion(v.id, v.versionNumber)}
              />
            ) : null}
            <CoreButton
              label={t('training.restoreVersion')}
              size="sm"
              variant="default"
              disabled={busy}
              onPress={() => handleRestoreVersion(v.id, v.versionNumber)}
            />
            {v.status === 'draft' ? (
              <CoreButton
                icon="trash-outline"
                size="sm"
                variant="danger"
                disabled={busy}
                onPress={() => handleDeleteDraftVersion(v.id, v.versionNumber)}
              />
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
    >
      <View style={styles.backRow}>
        <CoreButton
          label={t('common.back')}
          icon="arrow-back"
          size="sm"
          variant="ghost"
          onPress={() => router.replace(`/training/${id}` as any)}
        />
      </View>

      <PageHeader
        title={training.title}
        subtitle={t('training.currentVersion', { ver: training.version ?? 1 })}
        actions={
          <>
            <StatusPill
              label={t(`training.status.${training.status}`)}
              tone={
                training.status === 'published'
                  ? 'ok'
                  : training.status === 'draft'
                    ? 'warn'
                    : 'neutral'
              }
            />
            <CoreButton
              label={t('training.player.shareTraining')}
              icon="share-social-outline"
              variant="default"
              onPress={() => router.push(`/training/${id}/share` as any)}
            />
            <CoreButton
              label={t('sgPackage.exportBtn')}
              icon="download-outline"
              variant="default"
              onPress={() => void handleExportSg()}
            />
            <CoreButton
              label={t('training.edit.backToPlayer')}
              icon="eye-outline"
              variant="tonal"
              onPress={() => router.replace(`/training/${id}` as any)}
            />
          </>
        }
      />

      {/* Clean SIXSYS Core Tabs */}
      <View style={styles.tabsRow}>
        {(
          [
            { key: 'steps', label: `${t('training.edit.stepsTab')} (${steps.length})`, icon: 'list-outline' as const },
            { key: 'details', label: t('training.edit.detailsTab'), icon: 'options-outline' as const },
            { key: 'quiz', label: t('quiz.tabLabel'), icon: 'help-circle-outline' as const },
            { key: 'versions', label: t('training.versionsTab'), icon: 'git-branch-outline' as const },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setActiveTab(tab.key)}
              style={[
                styles.tabBtn,
                {
                  backgroundColor: active ? theme.primary : theme.bgSurface,
                  borderColor: active ? theme.primary : theme.borderDefault,
                },
              ]}
            >
              <Ionicons
                name={tab.icon}
                size={15}
                color={active ? theme.onPrimary : theme.textSecondary}
              />
              <Text
                style={[
                  styles.tabText,
                  { color: active ? theme.onPrimary : theme.textSecondary },
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* =================== TAB 1: ETAPAS =================== */}
      {activeTab === 'steps' ? (
        <View style={[styles.dualGrid, !isWide && styles.dualGridStack]}>
          {/* Left column: ordered list of steps */}
          <View style={{ flex: 1, width: '100%' }}>
            <SectionCard
              title={`${t('training.edit.stepsTab')} (${steps.length})`}
              icon="list-outline"
              actionLabel={editingStepId ? t('training.edit.newStepBtn') : undefined}
              onAction={editingStepId ? resetStepForm : undefined}
            >
              {steps.length === 0 ? (
                <Text style={[styles.mutedText, { color: theme.textMuted }]}>
                  {t('training.edit.noSteps')}
                </Text>
              ) : (
                <View style={{ gap: 8 }}>
                  {steps.map((s, idx) => {
                    const isEditing = editingStepId === s.id;
                    return (
                      <View
                        key={s.id}
                        style={[
                          styles.stepRow,
                          {
                            borderColor: isEditing ? theme.primary : theme.borderSubtle,
                            backgroundColor: isEditing ? theme.primaryContainer : theme.bgInput,
                          },
                        ]}
                      >
                        <Pressable
                          onPress={() => handleEditStep(s)}
                          style={{ flex: 1, gap: 2 }}
                        >
                          <Text
                            style={[
                              styles.boldText,
                              {
                                color: isEditing
                                  ? theme.onPrimaryContainer
                                  : theme.textPrimary,
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {idx + 1}. {s.title}
                          </Text>
                          <Text style={{ fontSize: 12, color: theme.textMuted }}>
                            {(s.attachments || []).length} anexo(s)
                          </Text>
                        </Pressable>

                        <View style={styles.stepActions}>
                          <CoreButton
                            icon="chevron-up"
                            size="sm"
                            variant="ghost"
                            disabled={idx === 0}
                            onPress={() => void moveStep(idx, -1)}
                          />
                          <CoreButton
                            icon="chevron-down"
                            size="sm"
                            variant="ghost"
                            disabled={idx === steps.length - 1}
                            onPress={() => void moveStep(idx, 1)}
                          />
                          <CoreButton
                            icon="create-outline"
                            size="sm"
                            variant="ghost"
                            onPress={() => handleEditStep(s)}
                          />
                          <CoreButton
                            icon="trash-outline"
                            size="sm"
                            variant="danger"
                            onPress={() => handleDeleteStep(s.id, s.title)}
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </SectionCard>
          </View>

          {/* Right column: step editor */}
          <View style={{ flex: 2, width: '100%' }}>
            <SectionCard
              title={
                editingStepId
                  ? t('training.edit.editStepHeading')
                  : t('training.edit.addStepHeading')
              }
              icon="create-outline"
            >
              <CoreField label={t('training.edit.stepTitleLabel')}>
                <CoreInput
                  value={stepTitle}
                  onChangeText={setStepTitle}
                  placeholder={t('training.edit.stepTitlePlaceholder')}
                />
              </CoreField>

              <View style={{ marginBottom: 14 }}>
                <RichTextEditor
                  label={t('training.edit.stepContentLabel')}
                  value={stepContent}
                  onChangeText={setStepContent}
                  placeholder={t('training.edit.stepContentPlaceholder')}
                  attachments={attachments}
                  steps={steps.map((s, idx) => ({ id: s.id, title: s.title, orderIndex: idx }))}
                  currentStepId={editingStepId}
                />
              </View>

              <CoreField label={t('training.edit.stepMediaLabel')}>
                <FilePicker
                  accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
                  buttonText={t('training.edit.attachMedia')}
                  iconName="attach-outline"
                  isUploading={isUploadingMedia}
                  onFilesSelected={handleFilesSelected}
                />
                {isUploadingMedia && uploadProgressLabel ? (
                  <View style={styles.uploadStatus}>
                    <ActivityIndicator size="small" color={theme.primary} />
                    <Text style={{ fontSize: 12.5, color: theme.textSecondary }}>
                      {t('training.uploadingProgress')} ({uploadProgressLabel})
                    </Text>
                  </View>
                ) : null}
              </CoreField>

              {attachments.length > 0 ? (
                <View style={styles.attList}>
                  {attachments.map((att) => (
                    <View
                      key={att.id}
                      style={[
                        styles.attItem,
                        { borderColor: theme.borderSubtle, backgroundColor: theme.bgInput },
                      ]}
                    >
                      {att.file_type === 'image' && (resolvedThumbUrls[att.id] || att.file_url) ? (
                        <Image
                          source={{ uri: resolvedThumbUrls[att.id] || att.file_url }}
                          style={styles.attThumb}
                        />
                      ) : (
                        <Ionicons
                          name={att.file_type === 'video' ? 'videocam-outline' : 'document-outline'}
                          size={20}
                          color={theme.primary}
                        />
                      )}
                      <Text
                        style={[styles.boldText, { color: theme.textPrimary, flex: 1 }]}
                        numberOfLines={1}
                      >
                        {att.file_name}
                      </Text>
                      <CoreButton
                        icon="trash-outline"
                        size="sm"
                        variant="danger"
                        onPress={() => void handleRemoveAttachment(att.id)}
                      />
                    </View>
                  ))}
                </View>
              ) : null}

              <View style={styles.footerBar}>
                {editingStepId ? (
                  <CoreButton
                    label={t('common.cancel')}
                    variant="default"
                    onPress={resetStepForm}
                  />
                ) : null}
                <CoreButton
                  label={
                    savingStep
                      ? t('common.saving')
                      : editingStepId
                        ? t('training.edit.updateStepBtn')
                        : t('training.edit.saveStepBtn')
                  }
                  icon="save-outline"
                  variant="primary"
                  disabled={savingStep}
                  onPress={() => void handleSaveStep()}
                />
              </View>
            </SectionCard>
          </View>
        </View>
      ) : null}

      {/* =================== TAB 2: DETALHES E CONFIGURAÇÕES =================== */}
      {activeTab === 'details' ? (
        <View style={[styles.dualGrid, !isWide && styles.dualGridStack]}>
          <View style={{ flex: 2, width: '100%' }}>
            <SectionCard title={t('training.edit.detailsTab')} icon="document-text-outline">
              <CoreField label={t('training.edit.titleLabel')}>
                <CoreInput value={detailTitle} onChangeText={setDetailTitle} />
              </CoreField>

              <View style={{ marginBottom: 14 }}>
                <RichTextEditor
                  label={t('training.edit.descriptionLabel')}
                  value={detailDescription}
                  onChangeText={setDetailDescription}
                />
              </View>

              <CoreField label={t('training.edit.coverLabel')}>
                {detailCoverUrl ? (
                  <View style={{ gap: 8 }}>
                    <Image
                      source={{ uri: detailCoverPreviewUrl || detailCoverUrl }}
                      style={styles.coverImg}
                      resizeMode="cover"
                    />
                    <CoreButton
                      label={t('training.create.removeCover')}
                      icon="trash-outline"
                      size="sm"
                      variant="danger"
                      onPress={() => {
                        setDetailCoverUrl('');
                        setDetailCoverPreviewUrl('');
                      }}
                    />
                  </View>
                ) : (
                  <FilePicker
                    accept="image/*"
                    buttonText={t('training.create.selectCover')}
                    iconName="image-outline"
                    isUploading={isUploadingCover}
                    onFilesSelected={handleCoverUpload}
                  />
                )}
              </CoreField>
            </SectionCard>
          </View>

          <View style={{ flex: 1, gap: 14, width: '100%' }}>
            <SectionCard title={t('learning.colStatus')} icon="options-outline">
              <CoreField label={t('learning.colStatus')}>
                <View style={styles.chipRow}>
                  {STATUSES.map((st) => (
                    <CoreButton
                      key={st}
                      label={t(`training.status.${st}`)}
                      size="sm"
                      variant={detailStatus === st ? 'primary' : 'default'}
                      onPress={() => setDetailStatus(st)}
                    />
                  ))}
                </View>
              </CoreField>

              <CoreField label={t('training.levelLabel')}>
                <View style={styles.chipRow}>
                  {LEVELS.map((lv) => (
                    <CoreButton
                      key={lv}
                      label={t(`training.levels.${lv}`)}
                      size="sm"
                      variant={detailLevel === lv ? 'primary' : 'default'}
                      onPress={() => setDetailLevel(lv)}
                    />
                  ))}
                </View>
              </CoreField>

              <CoreField label={t('training.estimatedMinutes')}>
                <CoreInput
                  value={detailEstimatedMinutes}
                  onChangeText={setDetailEstimatedMinutes}
                  keyboardType="numeric"
                  placeholder="30"
                />
              </CoreField>

              <CoreField label={t('training.tagsLabel')}>
                <CoreInput
                  value={detailTagsText}
                  onChangeText={setDetailTagsText}
                  placeholder="NR-10, Segurança, Onboarding"
                />
              </CoreField>

              <CoreField label={t('nav.categories')}>
                <AsyncCombobox
                  mode="multi"
                  value={selectedCategoryIds}
                  onChange={(vals) => setSelectedCategoryIds(vals)}
                  fetcher={fetchCategoryOptions}
                  initialOptions={initialCategoryOptions}
                  placeholder={t('combobox.selectCategories')}
                />
              </CoreField>

              <View style={styles.switchRow}>
                <Switch value={detailIsPublic} onValueChange={setDetailIsPublic} />
                <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
                  {t('training.create.publicToggle')}
                </Text>
              </View>
              <View style={styles.switchRow}>
                <Switch value={detailAllowComments} onValueChange={setDetailAllowComments} />
                <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
                  {t('training.create.allowCommentsToggle')}
                </Text>
              </View>
              <View style={styles.switchRow}>
                <Switch
                  value={detailCertificateEnabled}
                  onValueChange={setDetailCertificateEnabled}
                />
                <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
                  {t('training.certificateEnabled')}
                </Text>
              </View>
              {detailCertificateEnabled ? (
                <>
                  <CoreField label={t('certTemplates.linkedTemplateLabel')}>
                    <AsyncCombobox
                      mode="single"
                      value={detailCertificateTemplateId}
                      onChange={(val) => setDetailCertificateTemplateId(val)}
                      fetcher={fetchCertificateTemplateOptions}
                      placeholder={t('certTemplates.defaultOption')}
                    />
                  </CoreField>
                  <CoreField label={t('training.validityDays')}>
                    <CoreInput
                      value={detailValidityDays}
                      onChangeText={setDetailValidityDays}
                      keyboardType="numeric"
                      placeholder="365"
                    />
                  </CoreField>
                </>
              ) : null}
              <View style={styles.switchRow}>
                <Switch value={detailRequireAck} onValueChange={setDetailRequireAck} />
                <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
                  {t('training.requireAck')}
                </Text>
              </View>

              <View style={styles.footerBar}>
                <CoreButton
                  label={savingDetails ? t('common.saving') : t('common.save')}
                  icon="save-outline"
                  variant="primary"
                  disabled={savingDetails}
                  onPress={() => void handleSaveDetails()}
                />
              </View>
            </SectionCard>
          </View>
        </View>
      ) : null}

      {/* =================== TAB 3: AVALIAÇÕES =================== */}
      {activeTab === 'quiz' && id ? (
        <QuizBuilder
          trainingId={id}
          steps={steps.map((s) => ({ id: s.id, title: s.title }))}
        />
      ) : null}

      {/* =================== TAB 4: VERSÕES =================== */}
      {activeTab === 'versions' ? (
        <View style={{ gap: 14 }}>
          <SectionCard title={t('training.createDraftVersion')} icon="git-branch-outline">
            <CoreField label={t('training.changelogLabel')}>
              <CoreInput
                value={changelog}
                onChangeText={setChangelog}
                placeholder={t('training.changelogPlaceholder')}
                multiline
              />
            </CoreField>
            <View style={styles.footerBar}>
              <CoreButton
                label={publishingVersion ? t('common.saving') : t('training.createDraftBtn')}
                icon="add-circle-outline"
                variant="primary"
                disabled={publishingVersion}
                onPress={() => void handleCreateDraftVersion()}
              />
            </View>
          </SectionCard>

          <DataTable columns={versionCols} data={versions} keyExtractor={(v) => v.id} />
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  pageContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 36 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  backRow: { marginBottom: 4, alignItems: 'flex-start' },
  tabsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 6,
    borderWidth: 1,
  },
  tabText: { fontSize: 13, fontWeight: '600' },
  dualGrid: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  dualGridStack: { flexDirection: 'column' },
  mutedText: { fontSize: 13 },
  boldText: { fontSize: 13.5, fontWeight: '600' },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  stepActions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  uploadStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  attList: { gap: 8, marginBottom: 12 },
  attItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 6,
    borderWidth: 1,
  },
  attThumb: { width: 38, height: 38, borderRadius: 4 },
  coverImg: { width: '100%', height: 180, borderRadius: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  switchLabel: { fontSize: 13, flex: 1 },
  footerBar: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 8 },
});
