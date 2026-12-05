// ==============================================================================
// Tela: Editor do Treinamento (Detalhes + Etapas)
// Permite editar os dados base do treinamento e gerenciar suas etapas
// ==============================================================================

import React, { useState, useEffect, useCallback } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { colors } from '../../../constants/colors';
import { useAuth } from '../../../context/AuthContext';
import { translateApiError } from '../../../i18n/errorMapper';
import { stepsService } from '../../../services/steps.service';
import { trainingsService } from '../../../services/trainings.service';
import { categoriesService } from '../../../services/categories.service';
import { storageService } from '../../../services/storage.service';
import { attachmentsService } from '../../../services/attachments.service';
import { Training, TrainingStep, StepAttachment, Category, TrainingStatus } from '../../../types/database';
import { RichTextEditor } from '../../../components/RichTextEditor';
import { FilePicker, PickedFileItem } from '../../../components/FilePicker';
import { AccessDeniedView } from '../../../components/AccessDeniedView';
import { buildInlineMediaCatalog } from '../../../utils/inlineMedia';
import { canEditTraining } from '../../../utils/permissions';

export default function EditTrainingStepsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { user, isLoading: authLoading } = useAuth();
  const { width } = useWindowDimensions();
  const isWideLayout = width >= 900;

  const topPadding = Platform.OS !== 'web' ? insets.top + 10 : 16;
  const bottomPadding = Platform.OS !== 'web' ? insets.bottom + 24 : 32;

  // Aba ativa: 'details' (dados do treinamento) ou 'steps' (etapas)
  const [activeTab, setActiveTab] = useState<'details' | 'steps'>('steps');

  const [training, setTraining] = useState<Training | null>(null);
  const [steps, setSteps] = useState<TrainingStep[]>([]);
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);

  // --- Campos de edição dos detalhes do treinamento ---
  const [detailTitle, setDetailTitle] = useState('');
  const [detailDescription, setDetailDescription] = useState('');
  const [detailCoverUrl, setDetailCoverUrl] = useState('');
  const [detailCoverPreviewUrl, setDetailCoverPreviewUrl] = useState('');
  const [detailStatus, setDetailStatus] = useState<TrainingStatus>('draft');
  const [detailIsPublic, setDetailIsPublic] = useState(true);
  const [detailAllowComments, setDetailAllowComments] = useState(true);
  const [availableCategories, setAvailableCategories] = useState<Category[]>([]);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [savingDetails, setSavingDetails] = useState(false);

  // --- Campos de edição das etapas ---
  const [editingStepId, setEditingStepId] = useState<string | null>(null);
  const [stepTitle, setStepTitle] = useState('');
  const [stepContent, setStepContent] = useState('');
  const [attachments, setAttachments] = useState<StepAttachment[]>([]);
  const [resolvedThumbUrls, setResolvedThumbUrls] = useState<Record<string, string>>({});
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [savingStep, setSavingStep] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/(auth)/login' as never);
    }
  }, [authLoading, user, router]);

  // Carrega os dados do treinamento, valida permissão de edição e carrega etapas/categorias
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

      const [sData, cats] = await Promise.all([
        stepsService.getSteps(id),
        categoriesService.getCategories(),
      ]);
      setTraining(tData);
      setSteps(sData);
      setAvailableCategories(cats);

      setDetailTitle(tData.title);
      setDetailDescription(tData.description);
      setDetailCoverUrl(tData.cover_url || '');
      const resolvedCover = await storageService.resolveMediaUrl(tData.cover_url);
      setDetailCoverPreviewUrl(resolvedCover);
      setDetailStatus(tData.status);
      setDetailIsPublic(tData.is_public);
      setDetailAllowComments(tData.allow_comments ?? true);
      setSelectedCategoryIds((tData.categories || []).map((c) => c.id));

      // Se estiver arquivado, solicita confirmação para desarquivar antes de permitir edição
      if (tData.status === 'archived') {
        const doUnarchive = async () => {
          try {
            const updated = await trainingsService.updateTraining(id, { status: 'draft' });
            setDetailStatus(updated.status);
            setTraining((prev) => (prev ? { ...prev, status: updated.status } : prev));
            alert(t('training.edit.unarchivedSuccess'));
          } catch (err: unknown) {
            alert(translateApiError(err, 'errors.unknownError'));
            router.back();
          }
        };

        if (typeof window !== 'undefined' && window.confirm) {
          if (
            window.confirm(
              t('training.edit.archivedPromptMessage')
            )
          ) {
            await doUnarchive();
          } else {
            router.back();
          }
        } else {
          Alert.alert(
            t('training.edit.archivedPromptTitle'),
            t('training.edit.archivedPromptMessage'),
            [
              { text: t('common.cancel'), style: 'cancel', onPress: () => router.back() },
              { text: t('training.edit.unarchiveAndEdit'), onPress: doUnarchive },
            ]
          );
        }
      }
    } catch (error) {
      console.error('Erro ao carregar editor:', error);
      setTraining(null);
      setAccessDenied(true);
    } finally {
      setLoading(false);
    }
  }, [id, authLoading, user, router, t]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadAll();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadAll]);

  useEffect(() => {
    let cancelled = false;
    async function resolveThumbnails() {
      const next: Record<string, string> = {};
      await Promise.all(
        attachments.map(async (att) => {
          if (att.file_type === 'image' && att.file_url) {
            next[att.id] = await storageService.resolveMediaUrl(att.file_url);
          }
        }),
      );
      if (!cancelled) setResolvedThumbUrls(next);
    }
    resolveThumbnails();
    return () => {
      cancelled = true;
    };
  }, [attachments]);

  // Alterna seleção de categoria nos detalhes
  const toggleCategory = (catId: string) => {
    setSelectedCategoryIds((prev) =>
      prev.includes(catId) ? prev.filter((i) => i !== catId) : [...prev, catId]
    );
  };

  // Upload da imagem de capa
  const handleCoverUpload = async (files: PickedFileItem[]) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    try {
      setIsUploadingCover(true);
      const uploaded = await storageService.uploadMedia('training-covers', file, undefined, {
        trainingId: id,
      });
      setDetailCoverUrl(uploaded.url);
      const resolved = await storageService.resolveMediaUrl(uploaded.signedUrl || uploaded.url);
      setDetailCoverPreviewUrl(resolved);
    } catch (err: unknown) {
      alert(translateApiError(err, 'errors.unknownError'));
    } finally {
      setIsUploadingCover(false);
    }
  };

  // Salva os detalhes base do treinamento
  const handleSaveDetails = async () => {
    if (!id) return;
    if (!detailTitle.trim()) {
      alert(t('training.create.titleRequired'));
      return;
    }
    try {
      setSavingDetails(true);
      const updated = await trainingsService.updateTraining(id, {
        title: detailTitle.trim(),
        description: detailDescription.trim(),
        coverUrl: detailCoverUrl.trim() || null,
        status: detailStatus,
        isPublic: detailIsPublic,
        allowComments: detailAllowComments,
        categoryIds: selectedCategoryIds,
      });

      if (detailStatus === 'archived') {
        alert(t('training.edit.archivedSuccess'));
        router.back();
      } else {
        alert(t('training.edit.detailsUpdated'));
        setTraining(updated);
      }
    } catch (err: unknown) {
      alert(translateApiError(err, 'errors.unknownError'));
    } finally {
      setSavingDetails(false);
    }
  };

  // Limpa o formulário de etapa
  const resetForm = () => {
    setEditingStepId(null);
    setStepTitle('');
    setStepContent('');
    setAttachments([]);
  };

  // Carrega etapa para edição
  const handleEditStep = (step: TrainingStep) => {
    setEditingStepId(step.id);
    setStepTitle(step.title);
    setStepContent(step.content);
    setAttachments(step.attachments || []);
  };

  // Upload de mídias para a etapa
  const handleFilesSelected = async (files: PickedFileItem[]) => {
    if (!files || files.length === 0 || !id) return;
    try {
      setIsUploadingMedia(true);
      for (const file of files) {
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
          const pendingAtt: StepAttachment = {
            id: `temp-${Date.now()}-${Math.random()}`,
            step_id: '',
            file_name: result.fileName,
            storage_key: result.storageKey,
            file_url: result.url,
            file_type: result.fileType,
            mime_type: result.mimeType,
            file_size: result.fileSize,
          };
          setAttachments((prev) => [...prev, pendingAtt]);
        }
      }
    } catch (err: unknown) {
      alert(translateApiError(err, 'errors.unknownError'));
    } finally {
      setIsUploadingMedia(false);
    }
  };

  // Remover anexo
  const handleRemoveAttachment = async (attId: string) => {
    if (editingStepId && !attId.startsWith('temp-')) {
      await attachmentsService.deleteAttachment(attId);
    }
    setAttachments((prev) => prev.filter((a) => a.id !== attId));
  };

  // Reordenar anexo para cima
  const handleMoveAttachmentUp = async (index: number) => {
    if (index <= 0) return;
    const next = [...attachments];
    const temp = next[index - 1];
    next[index - 1] = next[index];
    next[index] = temp;
    setAttachments(next);
    if (editingStepId) {
      const persistedIds = next.filter((a) => !a.id.startsWith('temp-')).map((a) => a.id);
      if (persistedIds.length > 0) {
        await attachmentsService.reorderAttachments(editingStepId, persistedIds);
      }
    }
  };

  // Reordenar anexo para baixo
  const handleMoveAttachmentDown = async (index: number) => {
    if (index >= attachments.length - 1) return;
    const next = [...attachments];
    const temp = next[index + 1];
    next[index + 1] = next[index];
    next[index] = temp;
    setAttachments(next);
    if (editingStepId) {
      const persistedIds = next.filter((a) => !a.id.startsWith('temp-')).map((a) => a.id);
      if (persistedIds.length > 0) {
        await attachmentsService.reorderAttachments(editingStepId, persistedIds);
      }
    }
  };

  // Salvar etapa (nova ou atualização)
  const handleSaveStep = async () => {
    if (!id) return;
    if (!stepTitle.trim()) {
      alert(t('common.requiredField'));
      return;
    }
    try {
      setSavingStep(true);
      if (editingStepId) {
        await stepsService.updateStep(editingStepId, {
          title: stepTitle.trim(),
          content: stepContent.trim(),
        });
        const persistedIds = attachments.filter((a) => !a.id.startsWith('temp-')).map((a) => a.id);
        if (persistedIds.length > 0) {
          await attachmentsService.reorderAttachments(editingStepId, persistedIds);
        }
        alert(t('training.edit.stepUpdated'));
        resetForm();
        await loadAll();
      } else {
        const step = await stepsService.createStep(id, {
          title: stepTitle.trim(),
          content: stepContent.trim(),
          stepOrder: steps.length + 1,
        });
        for (let i = 0; i < attachments.length; i++) {
          const att = attachments[i];
          await attachmentsService.createAttachment(step.id, {
            fileName: att.file_name,
            storageKey: att.storage_key || att.file_url,
            fileUrl: att.file_url,
            fileType: att.file_type,
            mimeType:
              att.mime_type ||
              (att.file_type === 'video'
                ? 'video/mp4'
                : att.file_type === 'document'
                  ? 'application/pdf'
                  : 'image/jpeg'),
            fileSize: att.file_size || 0,
            attOrder: i + 1,
          });
        }
        alert(t('training.edit.stepAdded'));
        resetForm();
        await loadAll();
      }
    } catch (err: unknown) {
      alert(translateApiError(err, 'errors.unknownError'));
    } finally {
      setSavingStep(false);
    }
  };

  // Excluir etapa
  const handleDeleteStep = (stepId: string, title: string) => {
    const confirmDelete = async () => {
      try {
        await stepsService.deleteStep(stepId);
        setSteps((prev) => prev.filter((s) => s.id !== stepId));
        if (editingStepId === stepId) resetForm();
      } catch (err: unknown) {
        alert(translateApiError(err, 'errors.unknownError'));
      }
    };

    if (typeof window !== 'undefined' && window.confirm) {
      if (window.confirm(t('training.edit.deleteStepConfirm', { title }))) {
        confirmDelete();
      }
    } else {
      Alert.alert(t('training.edit.deleteStepTitle'), t('training.edit.deleteStepConfirm', { title }), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('common.delete'), style: 'destructive', onPress: confirmDelete },
      ]);
    }
  };

  // Persistir nova ordenação das etapas no backend
  const persistStepOrder = async (previousSteps: TrainingStep[], nextSteps: TrainingStep[]) => {
    setSteps(nextSteps);
    if (!id) return;
    try {
      const reordered = await stepsService.reorderSteps(
        id,
        nextSteps.map((s) => s.id),
      );
      setSteps(reordered);
    } catch (err: unknown) {
      setSteps(previousSteps);
      alert(translateApiError(err, 'training.edit.reorderError'));
    }
  };

  // Mover etapa para cima
  const moveUp = async (index: number) => {
    if (index === 0) return;
    const previousSteps = steps;
    const nextSteps = [...steps];
    const temp = nextSteps[index];
    nextSteps[index] = nextSteps[index - 1];
    nextSteps[index - 1] = temp;
    await persistStepOrder(previousSteps, nextSteps);
  };

  // Mover etapa para baixo
  const moveDown = async (index: number) => {
    if (index >= steps.length - 1) return;
    const previousSteps = steps;
    const nextSteps = [...steps];
    const temp = nextSteps[index];
    nextSteps[index] = nextSteps[index + 1];
    nextSteps[index + 1] = temp;
    await persistStepOrder(previousSteps, nextSteps);
  };

  if (authLoading || !user || loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>{t('common.loading')}</Text>
      </View>
    );
  }

  if (accessDenied || !training || !canEditTraining(user, training)) {
    return (
      <AccessDeniedView
        backHref={id ? `/training/${id}` : '/'}
        backLabel={t('training.edit.backToPlayer')}
      />
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.contentContainer,
        { paddingTop: topPadding, paddingBottom: bottomPadding },
      ]}
    >
      {/* Barra Superior */}
      <View style={styles.topBar}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.replace(`/training/${id}` as any)}
        >
          <Ionicons name="arrow-back" size={20} color={colors.text} />
          <Text style={styles.backBtnText}>{t('training.edit.backToPlayer')}</Text>
        </TouchableOpacity>
        <Text style={styles.topTitle} numberOfLines={1}>{training?.title}</Text>
      </View>

      {/* Navegação entre abas: Detalhes e Etapas */}
      <View style={styles.tabRow}>
        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'details' && styles.tabBtnActive]}
          onPress={() => setActiveTab('details')}
        >
          <Ionicons
            name="information-circle-outline"
            size={16}
            color={activeTab === 'details' ? colors.primaryHover : colors.textSecondary}
          />
          <Text style={[styles.tabBtnText, activeTab === 'details' && styles.tabBtnTextActive]}>
            {t('training.edit.detailsTab')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'steps' && styles.tabBtnActive]}
          onPress={() => setActiveTab('steps')}
        >
          <Ionicons
            name="list-outline"
            size={16}
            color={activeTab === 'steps' ? colors.primaryHover : colors.textSecondary}
          />
          <Text style={[styles.tabBtnText, activeTab === 'steps' && styles.tabBtnTextActive]}>
            {t('training.edit.stepsTab')}
          </Text>
        </TouchableOpacity>
      </View>

      {/* =================== ABA: DADOS DO TREINAMENTO =================== */}
      {activeTab === 'details' && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t('training.edit.detailsTitle')}</Text>
          <Text style={styles.sectionSubtitle}>
            {t('training.edit.detailsSubtitle')}
          </Text>

          {/* Título */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>{t('training.edit.titleLabel')}</Text>
            <TextInput
              style={styles.input}
              value={detailTitle}
              onChangeText={setDetailTitle}
              placeholder={t('training.create.titlePlaceholder')}
              placeholderTextColor={colors.textMuted}
            />
          </View>

          {/* Descrição (Rich Text) */}
          <View style={styles.inputGroup}>
            <RichTextEditor
              label={t('training.edit.descriptionLabel')}
              value={detailDescription}
              onChangeText={setDetailDescription}
              placeholder={t('training.create.descriptionPlaceholder')}
            />
          </View>

          {/* Imagem de Capa */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>{t('training.edit.coverLabel')}</Text>
            {detailCoverUrl ? (
              <View style={styles.coverPreviewBox}>
                <Image
                  source={{ uri: detailCoverPreviewUrl || detailCoverUrl }}
                  style={styles.coverPreviewImage}
                  resizeMode="cover"
                />
                <TouchableOpacity
                  style={styles.removeCoverBtn}
                  onPress={() => {
                    setDetailCoverUrl('');
                    setDetailCoverPreviewUrl('');
                  }}
                >
                  <Ionicons name="trash" size={16} color="#FFF" />
                  <Text style={styles.removeCoverText}>{t('training.create.removeCover')}</Text>
                </TouchableOpacity>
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
          </View>

          {/* Categorias */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>{t('training.edit.categoriesLabel')}</Text>
            <View style={styles.categoriesWrap}>
              {availableCategories.map((cat) => {
                const isSelected = selectedCategoryIds.includes(cat.id);
                return (
                  <TouchableOpacity
                    key={cat.id}
                    style={[
                      styles.catChip,
                      isSelected && { backgroundColor: cat.color, borderColor: cat.color },
                    ]}
                    onPress={() => toggleCategory(cat.id)}
                  >
                    <Text style={[styles.catChipText, isSelected && styles.catChipTextActive]}>
                      {cat.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Status */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>{t('training.edit.statusLabel')}</Text>
            <View style={styles.statusButtons}>
              {(['draft', 'published', 'archived'] as TrainingStatus[]).map((st) => (
                <TouchableOpacity
                  key={st}
                  style={[styles.statusOption, detailStatus === st && styles.statusOptionActive]}
                  onPress={() => setDetailStatus(st)}
                >
                  <Text style={[styles.statusOptionText, detailStatus === st && styles.statusOptionTextActive]}>
                    {st === 'draft'
                      ? t('catalog.statusDraft')
                      : st === 'published'
                        ? t('catalog.statusPublished')
                        : t('catalog.statusArchived')}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Visibilidade */}
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>{t('training.edit.publicLabel')}</Text>
              <Text style={styles.switchSubtitle}>
                {t('training.create.publicHint')}
              </Text>
            </View>
            <Switch
              value={detailIsPublic}
              onValueChange={setDetailIsPublic}
              trackColor={{ false: colors.border, true: colors.primary }}
            />
          </View>

          {/* Permitir Comentários nas Etapas */}
          <View style={[styles.switchRow, { borderTopWidth: 0, marginTop: -20 }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>{t('training.edit.allowCommentsLabel')}</Text>
              <Text style={styles.switchSubtitle}>
                {t('training.edit.allowCommentsHint')}
              </Text>
            </View>
            <Switch
              value={detailAllowComments}
              onValueChange={setDetailAllowComments}
              trackColor={{ false: colors.border, true: colors.primary }}
            />
          </View>

          {/* Botão Salvar Detalhes */}
          <TouchableOpacity
            style={styles.saveBtn}
            onPress={handleSaveDetails}
            disabled={savingDetails}
          >
            {savingDetails ? (
              <ActivityIndicator color={colors.textInverse} size="small" />
            ) : (
              <Text style={styles.saveBtnText}>{t('training.edit.saveDetails')}</Text>
            )}
          </TouchableOpacity>
        </View>
      )}

      {/* =================== ABA: ETAPAS (SPLIT WORKSPACE) =================== */}
      {activeTab === 'steps' && (
        <View style={[styles.splitWorkspace, isWideLayout ? styles.splitWorkspaceWide : null]}>
          {/* Lateral Esquerda: Lista e Reordenação de Etapas */}
          <View style={[styles.card, isWideLayout ? styles.stepsSidebarCard : null]}>
            <View style={styles.sidebarHeaderRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionTitle}>
                  {t('training.edit.stepsTitle')} ({steps.length})
                </Text>
                <Text style={styles.sectionSubtitle}>
                  {t('training.edit.stepsSubtitle')}
                </Text>
              </View>
              <TouchableOpacity style={styles.newStepQuickBtn} onPress={resetForm}>
                <Ionicons name="add-circle-outline" size={16} color={colors.textInverse} />
                <Text style={styles.newStepQuickBtnText}>{t('training.edit.newStepShort')}</Text>
              </TouchableOpacity>
            </View>

            {steps.length === 0 ? (
              <View style={styles.emptySteps}>
                <Text style={styles.emptyStepsText}>
                  {t('training.edit.emptySteps')}
                </Text>
              </View>
            ) : (
              <View style={styles.stepsList}>
                {steps.map((step, index) => {
                  const isSelected = editingStepId === step.id;
                  return (
                    <TouchableOpacity
                      key={step.id}
                      style={[styles.stepItemRow, isSelected && styles.stepItemRowSelected]}
                      activeOpacity={0.8}
                      onPress={() => handleEditStep(step)}
                    >
                      <View style={styles.stepInfo}>
                        <View style={[styles.orderBadge, isSelected && styles.orderBadgeSelected]}>
                          <Text
                            style={[
                              styles.orderBadgeText,
                              isSelected && styles.orderBadgeTextSelected,
                            ]}
                          >
                            {index + 1}
                          </Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.stepItemTitle} numberOfLines={2}>
                            {step.title}
                          </Text>
                          {step.attachments && step.attachments.length > 0 && (
                            <Text style={styles.stepAttInfo}>
                              📎 {step.attachments.length}
                            </Text>
                          )}
                        </View>
                      </View>

                      <View style={styles.stepActions}>
                        <TouchableOpacity
                          style={[styles.iconBtn, index === 0 && styles.iconBtnDisabled]}
                          disabled={index === 0}
                          onPress={() => moveUp(index)}
                        >
                          <Ionicons name="arrow-up" size={14} color={colors.text} />
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[styles.iconBtn, index === steps.length - 1 && styles.iconBtnDisabled]}
                          disabled={index === steps.length - 1}
                          onPress={() => moveDown(index)}
                        >
                          <Ionicons name="arrow-down" size={14} color={colors.text} />
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.iconBtn}
                          onPress={() => handleDeleteStep(step.id, step.title)}
                        >
                          <Ionicons name="trash-outline" size={14} color={colors.danger} />
                        </TouchableOpacity>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>

          {/* Painel Direito: Editor da Etapa */}
          <View style={[styles.card, isWideLayout ? styles.stepEditorPane : null]}>
            <View style={styles.editorHeaderRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionTitle}>
                  {editingStepId
                    ? t('training.edit.editStepTitle')
                    : t('training.edit.addStepTitle')}
                </Text>
                <Text style={styles.sectionSubtitle}>
                  {editingStepId
                    ? t('training.edit.editingStepHint')
                    : t('training.edit.creatingStepHint')}
                </Text>
              </View>
              {editingStepId && (
                <TouchableOpacity style={styles.cancelEditPill} onPress={resetForm}>
                  <Ionicons name="add" size={14} color={colors.primaryHover} />
                  <Text style={styles.cancelEditLink}>{t('training.edit.newStepShort')}</Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>{t('training.edit.stepTitleLabel')}</Text>
              <TextInput
                style={styles.input}
                placeholder={t('training.edit.stepTitlePlaceholder')}
                placeholderTextColor={colors.textMuted}
                value={stepTitle}
                onChangeText={setStepTitle}
              />
            </View>

            <View style={styles.inputGroup}>
              <RichTextEditor
                label={t('training.edit.stepContentLabel')}
                value={stepContent}
                onChangeText={setStepContent}
                placeholder={t('training.edit.stepContentLabel')}
                minHeight={260}
                attachments={attachments}
                steps={steps.map((s, idx) => ({
                  id: s.id,
                  title: s.title,
                  orderIndex: idx,
                }))}
                currentStepId={editingStepId}
              />
            </View>

            {/* Anexos: Imagens, Vídeos e Documentos */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>{t('training.edit.mediaLabel')}</Text>
              <Text style={styles.helperText}>
                {t('training.edit.mediaAndDocsHint')}
              </Text>

              <FilePicker
                accept="image/*,video/*,.pdf,.docx,.xlsx,.pptx,.txt,.csv"
                multiple={true}
                buttonText={t('training.edit.addMediaButton')}
                isUploading={isUploadingMedia}
                onFilesSelected={handleFilesSelected}
              />

              {attachments.length > 0 && (() => {
                const tokenByAttId = new Map(
                  buildInlineMediaCatalog(attachments).map((entry) => [
                    entry.attachment.id,
                    entry.token,
                  ]),
                );
                return (
                  <View style={styles.attachmentsList}>
                    {attachments.map((att, index) => {
                      const inlineToken = tokenByAttId.get(att.id);
                      const isDoc = att.file_type === 'document';
                      return (
                        <View key={att.id} style={styles.attRow}>
                          <View style={styles.attRowLeft}>
                            <Ionicons
                              name={
                                att.file_type === 'video'
                                  ? 'videocam'
                                  : isDoc
                                    ? 'document-text-outline'
                                    : 'image'
                              }
                              size={20}
                              color={
                                att.file_type === 'video'
                                  ? '#9B59B6'
                                  : isDoc
                                    ? '#2563EB'
                                    : colors.primary
                              }
                            />
                            {att.file_type === 'image' && (resolvedThumbUrls[att.id] || att.file_url) ? (
                              <Image
                                source={{ uri: resolvedThumbUrls[att.id] || att.file_url }}
                                style={styles.miniThumbnail}
                              />
                            ) : null}
                            <View style={{ flex: 1 }}>
                              <Text style={styles.attFileName} numberOfLines={1}>
                                {att.file_name}
                              </Text>
                              <View style={styles.attSubRow}>
                                <Text style={styles.attBadge}>
                                  #{index + 1} • {att.file_type.toUpperCase()}
                                </Text>
                                {inlineToken && (
                                  <Text style={styles.attTokenPill}>{inlineToken}</Text>
                                )}
                              </View>
                            </View>
                          </View>

                          <View style={styles.attActions}>
                            {inlineToken && (
                              <TouchableOpacity
                                style={styles.insertInlineBtn}
                                onPress={() =>
                                  setStepContent((prev) =>
                                    prev ? `${prev}<p>${inlineToken}</p>` : `<p>${inlineToken}</p>`,
                                  )
                                }
                              >
                                <Ionicons name="add-outline" size={14} color={colors.primaryHover} />
                                <Text style={styles.insertInlineBtnText}>
                                  {t('training.edit.insertInText')}
                                </Text>
                              </TouchableOpacity>
                            )}

                            <TouchableOpacity
                              style={[styles.reorderAttBtn, index === 0 && styles.reorderAttBtnDisabled]}
                              onPress={() => handleMoveAttachmentUp(index)}
                              disabled={index === 0}
                              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            >
                              <Ionicons
                                name="chevron-up"
                                size={18}
                                color={index === 0 ? colors.border : colors.text}
                              />
                            </TouchableOpacity>

                            <TouchableOpacity
                              style={[
                                styles.reorderAttBtn,
                                index === attachments.length - 1 && styles.reorderAttBtnDisabled,
                              ]}
                              onPress={() => handleMoveAttachmentDown(index)}
                              disabled={index === attachments.length - 1}
                              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            >
                              <Ionicons
                                name="chevron-down"
                                size={18}
                                color={index === attachments.length - 1 ? colors.border : colors.text}
                              />
                            </TouchableOpacity>

                            <TouchableOpacity
                              style={styles.removeAttBtn}
                              onPress={() => handleRemoveAttachment(att.id)}
                              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            >
                              <Ionicons name="trash-outline" size={16} color={colors.danger} />
                            </TouchableOpacity>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                );
              })()}
            </View>

            <TouchableOpacity
              style={styles.saveStepBtn}
              onPress={handleSaveStep}
              disabled={savingStep}
            >
              {savingStep ? (
                <ActivityIndicator color={colors.textInverse} size="small" />
              ) : (
                <Text style={styles.saveStepBtnText}>
                  {editingStepId ? t('training.edit.saveStepButton') : t('training.edit.insertStepButton')}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  contentContainer: {
    padding: 16,
    maxWidth: 1280,
    width: '100%',
    alignSelf: 'center',
  },
  splitWorkspace: {
    flexDirection: 'column',
    gap: 16,
  },
  splitWorkspaceWide: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  stepsSidebarCard: {
    width: 340,
    flexShrink: 0,
  },
  stepEditorPane: {
    flex: 1,
    minWidth: 0,
  },
  sidebarHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 12,
  },
  newStepQuickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 5,
  },
  newStepQuickBtnText: {
    color: colors.textInverse,
    fontSize: 12,
    fontWeight: '700',
  },
  editorHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  cancelEditPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 5,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    marginTop: 12,
    color: colors.textSecondary,
    fontSize: 13,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    flexWrap: 'wrap',
    gap: 8,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  backBtnText: {
    fontSize: 14,
    color: colors.text,
    fontWeight: '600',
  },
  topTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    color: colors.textSecondary,
    flex: 1,
    textAlign: 'right',
  },
  // Abas
  tabRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 3,
    backgroundColor: colors.surface,
  },
  tabBtnActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  tabBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  tabBtnTextActive: {
    color: colors.primaryHover,
    fontWeight: 'bold',
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 4,
    padding: 20,
  },
  sectionHeader: {
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.text,
  },
  sectionSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  cancelEditLink: {
    color: colors.primaryHover,
    fontSize: 12,
    fontWeight: 'bold',
  },
  emptySteps: {
    backgroundColor: '#FAFAFA',
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 4,
    padding: 18,
    alignItems: 'center',
  },
  emptyStepsText: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  stepsList: {
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 4,
  },
  stepItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  stepItemRowSelected: {
    backgroundColor: colors.primaryLight,
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
  },
  stepInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  orderBadge: {
    width: 24,
    height: 24,
    backgroundColor: colors.primaryLight,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderBadgeSelected: {
    backgroundColor: colors.primary,
  },
  orderBadgeText: {
    color: colors.primaryHover,
    fontSize: 12,
    fontWeight: 'bold',
  },
  orderBadgeTextSelected: {
    color: colors.textInverse,
  },
  stepItemTitle: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.text,
  },
  stepAttInfo: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  stepActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconBtn: {
    padding: 6,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  iconBtnDisabled: {
    opacity: 0.3,
  },
  inputGroup: {
    marginBottom: 16,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 4,
  },
  helperText: {
    fontSize: 12,
    color: colors.textSecondary,
    marginBottom: 8,
  },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 3,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.text,
  },
  coverPreviewBox: {
    height: 160,
    borderRadius: 4,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#000',
  },
  coverPreviewImage: {
    width: '100%',
    height: '100%',
  },
  removeCoverBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: 'rgba(231, 76, 60, 0.85)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 3,
  },
  removeCoverText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: 'bold',
  },
  categoriesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  catChip: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  catChipText: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  catChipTextActive: {
    color: colors.textInverse,
  },
  statusButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  statusOption: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 3,
  },
  statusOptionActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  statusOptionText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  statusOptionTextActive: {
    color: colors.textInverse,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.borderLight,
    marginBottom: 20,
  },
  switchTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  switchSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  saveBtn: {
    backgroundColor: colors.primary,
    paddingVertical: 12,
    borderRadius: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    color: colors.textInverse,
    fontWeight: 'bold',
    fontSize: 14,
  },
  attachmentsList: {
    marginTop: 10,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 4,
    backgroundColor: '#FAFAFA',
  },
  attRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  attRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  miniThumbnail: {
    width: 32,
    height: 32,
    borderRadius: 2,
    backgroundColor: '#DDD',
  },
  attFileName: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    maxWidth: 240,
  },
  attSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
    flexWrap: 'wrap',
  },
  attBadge: {
    fontSize: 10,
    fontWeight: 'bold',
    color: colors.textSecondary,
  },
  attTokenPill: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryHover,
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
  },
  insertInlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FCD34D',
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  insertInlineBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryHover,
  },
  attActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  reorderAttBtn: {
    padding: 4,
    borderRadius: 3,
  },
  reorderAttBtnDisabled: {
    opacity: 0.3,
  },
  removeAttBtn: {
    padding: 6,
    marginLeft: 4,
  },
  saveStepBtn: {
    backgroundColor: colors.primary,
    paddingVertical: 12,
    borderRadius: 3,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  saveStepBtnText: {
    color: colors.textInverse,
    fontWeight: 'bold',
    fontSize: 14,
  },
});
