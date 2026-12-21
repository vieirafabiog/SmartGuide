// ==============================================================================
// Tela: Player e Visualizador do Treinamento (PlayerTreinamento_Screen)
// Réplica aprimorada do Power Apps com modo Visão Geral e Modo Estudo (Player)
// ==============================================================================

import React, { useState, useEffect, useCallback, useRef , useMemo } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Platform,
  Modal,
  Linking,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useTranslation } from 'react-i18next';
import type { AppTheme } from '../../../constants/theme';
import { translateApiError } from '../../../i18n/errorMapper';
import { useAuth } from '../../../context/AuthContext';
import { ApiError, getApiAuthToken } from '../../../services/apiClient';
import { trainingsService } from '../../../services/trainings.service';
import { stepsService } from '../../../services/steps.service';
import { progressService } from '../../../services/progress.service';
import { offlineService } from '../../../services/offline.service';
import { pdfService } from '../../../services/pdf.service';
import { storageService } from '../../../services/storage.service';
import { quizzesService, type HydratedQuiz } from '../../../services/quizzes.service';
import { lmsService } from '../../../services/lms.service';
import { Training, TrainingStep, StepAttachment } from '../../../types/database';
import { RichTextViewer } from '../../../components/RichTextViewer';
import { RatingStars } from '../../../components/RatingStars';
import { StepCommentsSection } from '../../../components/StepCommentsSection';
import { StepQuestionsSection } from '../../../components/StepQuestionsSection';
import { TrainingReviewsSection } from '../../../components/TrainingReviewsSection';
import { AccessDeniedView } from '../../../components/AccessDeniedView';
import { useTheme } from '../../../context/ThemeContext';
import { QuizPlayer } from '../../../components/QuizPlayer';
import { CoreButton, SectionCard, StatusPill, SurfaceCard } from '../../../components/ui/CoreUI';
import { findReferencedInlineMediaIds } from '../../../utils/inlineMedia';
import { canEditTraining, canManageTrainingOwnership } from '../../../utils/permissions';
import { showAlert, showConfirm } from '../../../utils/dialog';

function buildStepsSignature(list: readonly TrainingStep[]): string {
  return [...list]
    .sort((a, b) => a.step_order - b.step_order)
    .map((s) => {
      const atts = [...(s.attachments ?? [])]
        .sort((a, b) => (a.att_order ?? 0) - (b.att_order ?? 0))
        .map((a) => `${a.id}:${a.att_order ?? 0}:${a.file_name}:${a.file_type}`)
        .join(',');
      return `${s.id}|${s.step_order}|${s.title}|${s.content ?? ''}|${s.updated_at ?? ''}|${atts}`;
    })
    .join('||');
}

function NativeVideoPlayer({
  uri,
  autoPlay = false,
  style,
}: {
  uri: string;
  autoPlay?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = false;
    if (autoPlay) {
      instance.play();
    }
  });

  return (
    <VideoView
      player={player}
      style={style}
      nativeControls
      contentFit="contain"
    />
  );
}

export default function TrainingPlayerScreen() {
  const { id, mode: initialModeParam, stepId: initialStepIdParam } = useLocalSearchParams<{
    id: string;
    mode?: string;
    stepId?: string;
    fromTrainings?: string;
  }>();
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const { theme } = useTheme();
  const colors = theme;
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { t } = useTranslation();

  const [training, setTraining] = useState<Training | null>(null);
  const canTrackProgress = Boolean(user && (!training || training.status === 'published'));
  const [steps, setSteps] = useState<TrainingStep[]>([]);
  const [trainingQuizzes, setTrainingQuizzes] = useState<HydratedQuiz[]>([]);
  const [ackStatus, setAckStatus] = useState<{
    requireAcknowledgement: boolean;
    acknowledged: boolean;
    versionNumber: number;
    acknowledgedAt: string | null;
  } | null>(null);
  const [signingAck, setSigningAck] = useState(false);
  const [issuedCertCode, setIssuedCertCode] = useState<string | null>(null);
  const [resolvedCoverUrl, setResolvedCoverUrl] = useState('');
  const [resolvedMediaUrls, setResolvedMediaUrls] = useState<Record<string, string>>({});
  const [completedStepIds, setCompletedStepIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/(auth)/login' as never);
    }
  }, [authLoading, user, router]);

  // Estado de download offline
  const [isDownloaded, setIsDownloaded] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgressMsg, setDownloadProgressMsg] = useState('');
  const [downloadProgressPct, setDownloadProgressPct] = useState(0);

  // Sincronização automática em background se houver modificação no servidor
  const [autoUpdateMessage, setAutoUpdateMessage] = useState<string | null>(null);
  const [isAutoUpdating, setIsAutoUpdating] = useState(false);

  // Geração do PDF para impressão
  const [isPrinting, setIsPrinting] = useState(false);

  // Mídia expandida em popup (lightbox)
  const [expandedMedia, setExpandedMedia] = useState<StepAttachment | null>(null);

  // Modo da tela: 'overview' (visão geral/detalhes) ou 'study' (player de estudo)
  const [mode, setMode] = useState<'overview' | 'study'>(
    initialModeParam === 'study' ? 'study' : 'overview',
  );
  const [studyStage, setStudyStage] = useState<'step' | 'complete'>('step');
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [studyCommunityTab, setStudyCommunityTab] = useState<'questions' | 'comments'>('questions');
  const appliedStepIdRef = useRef<string | null>(null);
  const scrollViewRef = useRef<ScrollView | null>(null);

  useEffect(() => {
    if (!initialStepIdParam || steps.length === 0) return;
    if (appliedStepIdRef.current === initialStepIdParam) return;
    const idx = steps.findIndex((s) => s.id === initialStepIdParam);
    if (idx !== -1) {
      appliedStepIdRef.current = initialStepIdParam;
      setCurrentStepIndex(idx);
      setStudyStage('step');
      setMode('study');
      setStudyCommunityTab('questions');
    }
  }, [initialStepIdParam, steps]);

  // Garante retorno ao topo sempre que abrir uma etapa ou trocar entre etapas/modos
  useEffect(() => {
    const resetScroll = () => {
      scrollViewRef.current?.scrollTo({ y: 0, animated: false });
    };
    resetScroll();
    if (typeof requestAnimationFrame !== 'undefined') {
      const raf = requestAnimationFrame(resetScroll);
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
  }, [mode, studyStage, currentStepIndex]);

  // Carrega os dados do treinamento, etapas e progresso do usuário (com suporte offline instantâneo e auto-update)
  const loadData = useCallback(async () => {
    if (!id || authLoading || !user) return;
    setAccessDenied(false);
    try {
      // 1. Tenta carregar IMEDIATAMENTE do armazenamento offline local
      const offlineData = await offlineService.getOfflineTraining(id);
      const wasDownloaded = !!offlineData;
      setIsDownloaded(wasDownloaded);

      if (offlineData) {
        setTraining(offlineData.training);
        setSteps(offlineData.steps);
        setLoading(false);
      } else {
        setLoading(true);
      }

      // 2. Se o dispositivo estiver comprovadamente offline, encerra imediatamente sem travar
      const isDefinitelyOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (isDefinitelyOffline && offlineData) {
        return;
      }

      // 3. Busca online com timeout de segurança (3.5 segundos)
      const timeoutPromise = new Promise<{ isTimeout: true }>((resolve) =>
        setTimeout(() => resolve({ isTimeout: true }), 3500)
      );

      const networkPromise = Promise.all([
        trainingsService.getTrainingById(id),
        stepsService.getSteps(id),
      ]);

      const raceResult = await Promise.race([networkPromise, timeoutPromise]);

      if ('isTimeout' in raceResult) {
        console.warn('[Offline] Rede inacessível ou lenta. Mantendo dados locais offline.');
        if (!offlineData) {
          setLoading(false);
        }
        return;
      }

      const [onlineTraining, onlineSteps] = raceResult;

      if (!onlineTraining) {
        if (!offlineData) setLoading(false);
        return;
      }

      // 4. Verificação de atualização automática quando online
      if (wasDownloaded && offlineData) {
        const serverUpdatedAt = onlineTraining.updated_at;
        const localUpdatedAt = offlineData.training.updated_at;

        const hasTimestampChange =
          Boolean(serverUpdatedAt) &&
          (!localUpdatedAt ||
            new Date(serverUpdatedAt).getTime() > new Date(localUpdatedAt).getTime() ||
            serverUpdatedAt !== localUpdatedAt);

        const hasStepsChange =
          buildStepsSignature(onlineSteps) !== buildStepsSignature(offlineData.steps);

        const hasModifications = hasTimestampChange || hasStepsChange;

        if (hasModifications) {
          setIsAutoUpdating(true);
          setAutoUpdateMessage(t('training.player.autoUpdating'));

          try {
            const syncRes = await offlineService.downloadTraining(
              id,
              undefined,
              onlineTraining,
              onlineSteps,
            );
            if (syncRes.success) {
              const freshOffline = await offlineService.getOfflineTraining(id);
              if (freshOffline) {
                setTraining(freshOffline.training);
                setSteps(freshOffline.steps);
                setAutoUpdateMessage(t('training.player.autoUpdated'));
                setTimeout(() => setAutoUpdateMessage(null), 3500);
              } else {
                setTraining(onlineTraining);
                setSteps(onlineSteps);
              }
            } else {
              setTraining(onlineTraining);
              setSteps(onlineSteps);
              setAutoUpdateMessage(null);
            }
          } catch (syncErr) {
            console.warn('[AutoUpdate] Erro na sincronização automática:', syncErr);
            setTraining(onlineTraining);
            setSteps(onlineSteps);
            setAutoUpdateMessage(null);
          } finally {
            setIsAutoUpdating(false);
          }
        } else {
          setTraining((prev) =>
            prev
              ? {
                  ...prev,
                  permission_level: onlineTraining.permission_level ?? null,
                  status: onlineTraining.status,
                  is_public: onlineTraining.is_public,
                  allow_comments: onlineTraining.allow_comments,
                  rating_average: onlineTraining.rating_average,
                  rating_count: onlineTraining.rating_count,
                }
              : onlineTraining,
          );
        }
      } else {
        setTraining(onlineTraining);
        setSteps(onlineSteps);
      }

      // 5. Progresso, Avaliações e Termo de ciência
      const isPublished = onlineTraining.status === 'published';
      const [summaryRes, quizzesRes, ackRes] = await Promise.all([
        user && isPublished
          ? progressService.getTrainingProgress(id).catch(() => null)
          : Promise.resolve(null),
        quizzesService.listForTraining(id, false).catch(() => []),
        lmsService.getAcknowledgementStatus(id).catch(() => null),
      ]);
      if (summaryRes) {
        setCompletedStepIds(summaryRes.steps.filter((s) => s.completed).map((s) => s.stepId));
      }
      setTrainingQuizzes(quizzesRes);
      if (ackRes) setAckStatus(ackRes);
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) {
        await offlineService.removeOfflineTraining(id);
        setTraining(null);
        setSteps([]);
        setIsDownloaded(false);
        setAccessDenied(true);
        return;
      }
      console.error('Erro ao carregar dados do treinamento:', error);
      const offlineData = await offlineService.getOfflineTraining(id);
      if (offlineData) {
        setTraining(offlineData.training);
        setSteps(offlineData.steps);
        setIsDownloaded(true);
      }
    } finally {
      setLoading(false);
    }
  }, [id, authLoading, user, t]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadData();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadData]);

  useEffect(() => {
    let cancelled = false;
    async function resolveUrls() {
      if (training?.cover_url) {
        const cover = await storageService.resolveMediaUrl(training.cover_url);
        if (!cancelled) setResolvedCoverUrl(cover);
      } else if (!cancelled) {
        setResolvedCoverUrl('');
      }

      const nextMedia: Record<string, string> = {};
      await Promise.all(
        steps.flatMap((step) =>
          (step.attachments ?? []).map(async (att) => {
            nextMedia[att.id] = await storageService.resolveMediaUrl(att.file_url);
          }),
        ),
      );
      if (!cancelled) setResolvedMediaUrls(nextMedia);
    }
    resolveUrls();
    return () => {
      cancelled = true;
    };
  }, [training?.cover_url, steps]);

  const refreshAssessmentsAndAck = useCallback(async () => {
    if (!id) return;
    try {
      const [qList, ack] = await Promise.all([
        quizzesService.listForTraining(id, false),
        lmsService.getAcknowledgementStatus(id).catch(() => null),
      ]);
      setTrainingQuizzes(qList);
      if (ack) setAckStatus(ack);
    } catch {
      // offline
    }
  }, [id]);

  const handleSignAcknowledgement = async () => {
    if (!id || signingAck) return;
    setSigningAck(true);
    try {
      const res = await lmsService.acknowledgeTraining(id);
      setAckStatus((prev) => ({
        requireAcknowledgement: prev?.requireAcknowledgement ?? true,
        acknowledged: res.acknowledged,
        versionNumber: res.versionNumber,
        acknowledgedAt: res.acknowledgedAt,
      }));
      if (res.certificate?.code) {
        setIssuedCertCode(res.certificate.code);
      }
      showAlert(t('common.success'), t('training.ackSigned', {
        date: new Date(res.acknowledgedAt).toLocaleDateString(),
        ver: res.versionNumber,
      }));
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err, 'errors.unknownError'));
    } finally {
      setSigningAck(false);
    }
  };

  // Ação: Baixar treinamento completo para uso offline
  const handleDownloadOffline = async () => {
    if (!id) return;
    try {
      setIsDownloading(true);
      setDownloadProgressPct(0);
      setDownloadProgressMsg(t('training.player.downloading'));

      const res = await offlineService.downloadTraining(id, (msg, pct) => {
        setDownloadProgressMsg(msg);
        setDownloadProgressPct(pct);
      });

      if (res.success) {
        setIsDownloaded(true);
        showAlert(t('common.success'), t('training.player.downloaded'));
        loadData();
      } else {
        showAlert(t('common.error'), res.error || t('errors.unknownError'));
      }
    } catch (err: unknown) {
      showAlert(t('common.error'), translateApiError(err, 'errors.unknownError'));
    } finally {
      setIsDownloading(false);
      setDownloadProgressMsg('');
      setDownloadProgressPct(0);
    }
  };

  // Ação: Gerar e baixar o PDF do treinamento (capa + etapas com fotos)
  const handlePrint = async () => {
    if (!training) return;
    try {
      setIsPrinting(true);
      await pdfService.generateTrainingPdf(training, steps, {
        creatorName: training.creator_name || undefined,
      });
    } catch (err: unknown) {
      showAlert(t('common.error'), translateApiError(err, 'errors.unknownError'));
    } finally {
      setIsPrinting(false);
    }
  };

  // Ação: Excluir download offline para liberar espaço no aparelho
  const handleDeleteOffline = () => {
    if (!id) return;
    showConfirm(t('common.delete'), t('training.player.removeOfflineConfirm'), async () => {
      await offlineService.removeOfflineTraining(id);
      setIsDownloaded(false);
      showAlert(t('common.success'), t('training.player.offlineRemoved'));
    });
  };

  // Alterna o status de conclusão da etapa atual
  const toggleCurrentStepCompletion = async () => {
    if (!canTrackProgress) {
      showAlert(t('common.info'), t('training.player.previewModeNotice'));
      return;
    }

    const currentStep = steps[currentStepIndex];
    if (!currentStep || !user || !id) return;

    const isCompleted = completedStepIds.includes(currentStep.id);
    const newStatus = !isCompleted;

    // Atualização otimista na tela
    setCompletedStepIds((prev) =>
      newStatus ? [...prev, currentStep.id] : prev.filter((sId) => sId !== currentStep.id)
    );

    try {
      await progressService.setStepCompleted(id, currentStep.id, newStatus);
    } catch (err: unknown) {
      // Rollback em caso de erro
      setCompletedStepIds((prev) =>
        isCompleted ? [...prev, currentStep.id] : prev.filter((sId) => sId !== currentStep.id)
      );
      showAlert(t('common.error'), translateApiError(err, 'errors.unknownError'));
    }
  };

  const handleNavigateToStep = useCallback(
    (targetStepId: string) => {
      const idx = steps.findIndex((s) => s.id === targetStepId);
      if (idx !== -1) {
        setCurrentStepIndex(idx);
        setStudyStage('step');
        setMode('study');
      }
    },
    [steps],
  );

  if (authLoading || !user || loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>{t('training.player.loading')}</Text>
      </View>
    );
  }

  if (accessDenied) {
    return (
      <AccessDeniedView
        backHref="/"
        backLabel={t('training.player.backToCatalog')}
      />
    );
  }

  if (!training) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.errorText}>{t('training.player.notFound')}</Text>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backBtnText}>{t('training.player.backToCatalog')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const handleOpenDocument = async (att: StepAttachment) => {
    const resolved = resolvedMediaUrls[att.id] || (await storageService.resolveMediaUrl(att.file_url));
    if (!resolved) return;

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try {
        const token = getApiAuthToken();
        const res = await fetch(resolved, {
          method: 'GET',
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = att.file_name || 'documento';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      } catch {
        window.open(resolved, '_blank', 'noopener,noreferrer');
      }
    } else {
      await Linking.openURL(resolved);
    }
  };

  const stepIdSet = new Set(steps.map((s) => s.id));
  const stepQuizzesByStepId = new Map<string, HydratedQuiz[]>();
  const finalQuizzes: HydratedQuiz[] = [];
  for (const qz of trainingQuizzes) {
    if (qz.afterStepId && stepIdSet.has(qz.afterStepId)) {
      const list = stepQuizzesByStepId.get(qz.afterStepId) ?? [];
      list.push(qz);
      stepQuizzesByStepId.set(qz.afterStepId, list);
    } else {
      finalQuizzes.push(qz);
    }
  }
  const requiresAck = Boolean(training.require_acknowledgement || ackStatus?.requireAcknowledgement);
  const hasCompletionStage = finalQuizzes.length > 0 || requiresAck;
  const allStepsCompleted =
    steps.length === 0 || steps.every((s) => completedStepIds.includes(s.id));
  const firstIncompleteStepIndex = steps.findIndex((s) => !completedStepIds.includes(s.id));

  const progressPercent =
    steps.length > 0 ? Math.round((completedStepIds.length / steps.length) * 100) : 0;
  const currentStep = steps[currentStepIndex];
  const isCurrentStepCompleted = currentStep ? completedStepIds.includes(currentStep.id) : false;
  const currentStepQuizzes = currentStep ? (stepQuizzesByStepId.get(currentStep.id) ?? []) : [];
  const canEdit = canEditTraining(user, training);
  const canManageOwnership = canManageTrainingOwnership(user, training);

  const currentStepAttachments = currentStep?.attachments || [];
  const referencedInlineIds = findReferencedInlineMediaIds(
    currentStep?.content,
    currentStepAttachments,
  );
  const galleryVisualAttachments = currentStepAttachments.filter(
    (att) =>
      (att.file_type === 'image' || att.file_type === 'video') &&
      !referencedInlineIds.has(att.id),
  );
  const documentAttachments = currentStepAttachments.filter(
    (att) => att.file_type === 'document',
  );

  const handleEditTraining = async () => {
    if (!training) return;
    if (training.status === 'archived') {
      showConfirm(
        t('training.edit.archivedPromptTitle'),
        t('training.edit.archivedPromptMessage'),
        async () => {
          try {
            const updated = await trainingsService.updateTraining(training.id, { status: 'draft' });
            setTraining(updated);
            router.push(`/training/${training.id}/edit` as never);
          } catch (err: unknown) {
            showAlert(t('common.error'), translateApiError(err, 'errors.unknownError'));
          }
        },
      );
      return;
    }

    router.push(`/training/${training.id}/edit` as any);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.bgCanvas }]}>
      <ScrollView
        ref={scrollViewRef}
        style={styles.scrollArea}
        contentContainerStyle={styles.contentContainer}
      >
        {/* Barra Superior de Navegação */}
        <View style={styles.topNavigation}>
          <TouchableOpacity
            style={styles.backLink}
            onPress={() => (mode === 'study' ? setMode('overview') : router.back())}
          >
            <Ionicons name="arrow-back" size={18} color={colors.text} />
            <Text style={styles.backLinkText}>
              {mode === 'study' ? t('training.player.overviewTab') : t('training.player.backToCatalog')}
            </Text>
          </TouchableOpacity>

          <View style={styles.adminButtons}>
            {/* Imprimir / Baixar PDF (disponível para todos) */}
            <TouchableOpacity
              style={styles.editBtn}
              onPress={handlePrint}
              disabled={isPrinting}
            >
              {isPrinting ? (
                <ActivityIndicator size="small" color={colors.text} />
              ) : (
                <Ionicons name="print-outline" size={16} color={colors.text} />
              )}
              <Text style={styles.editBtnText}>
                {isPrinting ? t('training.player.exportingPdf') : t('training.player.exportPdf')}
              </Text>
            </TouchableOpacity>

            {canManageOwnership && (
              <TouchableOpacity
                style={styles.editBtn}
                onPress={() => router.push(`/training/${training.id}/progress` as any)}
              >
                <Ionicons name="stats-chart-outline" size={16} color={colors.text} />
                <Text style={styles.editBtnText}>{t('training.player.viewProgress')}</Text>
              </TouchableOpacity>
            )}

            {canManageOwnership && (
              <TouchableOpacity
                style={styles.editBtn}
                onPress={() => router.push(`/training/${training.id}/share` as any)}
              >
                <Ionicons name="share-social-outline" size={16} color={colors.text} />
                <Text style={styles.editBtnText}>{t('training.player.shareTraining')}</Text>
              </TouchableOpacity>
            )}

            {canEdit && (
              <TouchableOpacity
                style={styles.editBtn}
                onPress={handleEditTraining}
              >
                <Ionicons name="create-outline" size={16} color={colors.text} />
                <Text style={styles.editBtnText}>{t('training.player.editTraining')}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Banner de Atualização Automática de Treinamento */}
        {autoUpdateMessage && (
          <View style={styles.autoUpdateBanner}>
            <Ionicons
              name={isAutoUpdating ? 'sync' : 'checkmark-circle'}
              size={16}
              color="#FFF"
            />
            <Text style={styles.autoUpdateBannerText}>{autoUpdateMessage}</Text>
          </View>
        )}

        {/* ---------------- MODO 1: VISÃO GERAL / DETALHES ---------------- */}
        {mode === 'overview' ? (
          <View>
            {training.cover_url ? (
              <View style={styles.bannerContainer}>
                <Image
                  source={{ uri: resolvedCoverUrl || training.cover_url }}
                  style={styles.coverImage}
                  resizeMode="cover"
                />
              </View>
            ) : null}

            {/* Informações Principais */}
            <View
              style={[
                styles.infoCard,
                { backgroundColor: theme.bgSurface, borderColor: theme.borderSubtle },
              ]}
            >
              {/* Badges de Categorias + Metadados */}
              <View style={[styles.badgeRow, { flexWrap: 'wrap', alignItems: 'center' }]}>
                {(training.categories || []).map((cat) => (
                  <View
                    key={cat.id}
                    style={[styles.categoryBadge, { backgroundColor: cat.color + '20' }]}
                  >
                    <Text style={[styles.categoryBadgeText, { color: cat.color }]}>
                      {cat.name}
                    </Text>
                  </View>
                ))}
                {training.level ? (
                  <StatusPill label={t(`training.levels.${training.level}`)} tone="neutral" />
                ) : null}
                {training.estimated_minutes ? (
                  <StatusPill label={`${training.estimated_minutes} min`} tone="neutral" />
                ) : null}
                <StatusPill label={`v${training.version ?? 1}`} tone="neutral" />
                {trainingQuizzes.length > 0 ? (
                  <StatusPill
                    label={t('training.assessmentsSummary', { count: trainingQuizzes.length })}
                    tone="primary"
                  />
                ) : null}
                {requiresAck ? (
                  <StatusPill
                    label={
                      ackStatus?.acknowledged
                        ? t('training.ackSigned', {
                            date: ackStatus.acknowledgedAt
                              ? new Date(ackStatus.acknowledgedAt).toLocaleDateString()
                              : '',
                            ver: training.version ?? 1,
                          })
                        : t('training.ackTitle')
                    }
                    tone={ackStatus?.acknowledged ? 'ok' : 'warn'}
                  />
                ) : null}
              </View>

              <Text style={styles.trainingTitle}>{training.title}</Text>

              <View style={styles.overviewRatingRow}>
                <RatingStars
                  average={training.rating_average}
                  count={training.rating_count}
                  size={16}
                />
                {(training.rating_count ?? 0) > 0 ? (
                  <>
                    <Text style={styles.overviewRatingScore}>
                      {(training.rating_average ?? 0).toFixed(1)}
                    </Text>
                    <Text style={styles.overviewRatingCount}>
                      ({t('training.reviews.countLabel', { count: training.rating_count })})
                    </Text>
                  </>
                ) : (
                  <Text style={styles.overviewRatingCount}>
                    {t('training.reviews.noRatingsYet')}
                  </Text>
                )}
              </View>

              {/* Barra de Progresso Geral */}
              <View style={styles.progressSection}>
                <View style={styles.progressBarBg}>
                  <View style={[styles.progressBarFill, { width: `${progressPercent}%` }]} />
                </View>
                <Text style={styles.progressLabel}>
                  {t('training.player.progressLabel', {
                    percent: progressPercent,
                    completed: completedStepIds.length,
                    total: steps.length,
                  })}
                </Text>
              </View>

              {/* Botão de Iniciar Estudo */}
              {steps.length > 0 ? (
                <View style={{ gap: 8, marginBottom: 20 }}>
                  <TouchableOpacity
                    style={[styles.startStudyBtn, { marginBottom: 0 }]}
                    onPress={() => {
                      const firstIncomplete = steps.findIndex((s) => !completedStepIds.includes(s.id));
                      setCurrentStepIndex(firstIncomplete !== -1 ? firstIncomplete : 0);
                      setStudyStage('step');
                      setMode('study');
                    }}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="play" size={18} color={colors.textInverse} />
                    <Text style={styles.startStudyBtnText}>
                      {progressPercent > 0 ? t('training.player.continueStudy') : t('training.player.startStudy')}
                    </Text>
                  </TouchableOpacity>
                  {hasCompletionStage ? (
                    <CoreButton
                      label={t('training.completionStage')}
                      icon="checkmark-done-outline"
                      variant="default"
                      onPress={() => {
                        setStudyStage('complete');
                        setMode('study');
                      }}
                    />
                  ) : null}
                </View>
              ) : hasCompletionStage ? (
                <View style={{ marginBottom: 20 }}>
                  <CoreButton
                    label={t('training.completionStage')}
                    icon="checkmark-done-outline"
                    variant="primary"
                    onPress={() => {
                      setStudyStage('complete');
                      setMode('study');
                    }}
                  />
                </View>
              ) : (
                <View style={styles.noStepsAlert}>
                  <Text style={styles.noStepsAlertText}>
                    {t('training.edit.emptySteps')}
                  </Text>
                </View>
              )}

              {/* Seção de Download Offline */}
              <View style={styles.offlineBox}>
                <View style={styles.offlineBoxHeader}>
                  <Ionicons
                    name={isDownloaded ? 'cloud-done' : 'cloud-download-outline'}
                    size={22}
                    color={isDownloaded ? colors.success : colors.primary}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.offlineBoxTitle}>
                      {isDownloaded ? t('training.player.downloaded') : t('training.player.downloadOffline')}
                    </Text>
                  </View>
                </View>

                {isDownloading ? (
                  <View style={styles.downloadProgressContainer}>
                    <ActivityIndicator size="small" color={colors.primary} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.downloadProgressText}>{downloadProgressMsg}</Text>
                      <View style={styles.downloadProgressBarBg}>
                        <View
                          style={[
                            styles.downloadProgressBarFill,
                            { width: `${downloadProgressPct}%` },
                          ]}
                        />
                      </View>
                    </View>
                    <Text style={styles.downloadProgressPctText}>{downloadProgressPct}%</Text>
                  </View>
                ) : isDownloaded ? (
                  <View style={styles.offlineActionsRow}>
                    <View style={styles.offlineBadgeActive}>
                      <Ionicons name="checkmark-circle" size={15} color={colors.success} />
                      <Text style={styles.offlineBadgeText}>{t('training.player.downloaded')}</Text>
                    </View>
                    <TouchableOpacity
                      style={styles.removeOfflineBtn}
                      onPress={handleDeleteOffline}
                    >
                      <Ionicons name="trash-outline" size={14} color={colors.danger} />
                      <Text style={styles.removeOfflineBtnText}>{t('common.delete')}</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={styles.downloadOfflineBtn}
                    onPress={handleDownloadOffline}
                    disabled={isDownloading || steps.length === 0}
                  >
                    <Ionicons name="download-outline" size={16} color={colors.primary} />
                    <Text style={styles.downloadOfflineBtnText}>{t('training.player.downloadOffline')}</Text>
                  </TouchableOpacity>
                )}
              </View>

              {/* Banner Informativo quando aberto fora da tela de treinamentos */}
              {!canTrackProgress && (
                <View style={styles.previewModeBanner}>
                  <Ionicons name="eye-outline" size={18} color="#D97706" />
                  <Text style={styles.previewModeText}>
                    {t('training.player.previewModeNotice')}
                  </Text>
                </View>
              )}

              {/* Descrição em Texto Rico */}
              <View style={styles.descSection}>
                <Text style={styles.sectionHeading}>{t('training.edit.descriptionLabel')}</Text>
                <RichTextViewer
                  content={training.description}
                  onNavigateToStep={handleNavigateToStep}
                />
              </View>

              {/* Lista das Etapas */}
              <View style={styles.stepsSection}>
                <Text style={styles.sectionHeading}>{t('training.edit.stepsTitle')}</Text>
                {steps.map((step, idx) => {
                  const isDone = completedStepIds.includes(step.id);
                  const stepQuizCount = (stepQuizzesByStepId.get(step.id) ?? []).length;
                  return (
                    <TouchableOpacity
                      key={step.id}
                      style={styles.stepItem}
                      onPress={() => {
                        setCurrentStepIndex(idx);
                        setStudyStage('step');
                        setMode('study');
                      }}
                    >
                      <View style={styles.stepItemLeft}>
                        <View style={[styles.stepNumCircle, isDone && styles.stepNumCircleDone]}>
                          {isDone ? (
                            <Ionicons name="checkmark" size={14} color="#FFF" />
                          ) : (
                            <Text style={styles.stepNumText}>{idx + 1}</Text>
                          )}
                        </View>
                        <Text style={[styles.stepTitle, isDone && styles.stepTitleDone]}>
                          {step.title}
                        </Text>
                        {stepQuizCount > 0 ? (
                          <StatusPill label={t('quiz.tabLabel')} tone="primary" />
                        ) : null}
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Avaliações e Estrelas do Treinamento */}
              <TrainingReviewsSection
                trainingId={training.id}
                currentUserId={user.id}
                onSummaryUpdated={(summary) =>
                  setTraining((prev) =>
                    prev
                      ? {
                          ...prev,
                          rating_average: summary.rating_average,
                          rating_count: summary.rating_count,
                        }
                      : prev,
                  )
                }
              />
            </View>
          </View>
        ) : studyStage === 'complete' ? (
          /* ---------------- MODO 2B: CONCLUSÃO, AVALIAÇÕES FINAIS & TERMO ---------------- */
          <View style={styles.studyCard}>
            <SectionCard title={t('training.completionStage')} icon="checkmark-done-outline">
              {!allStepsCompleted ? (
                <View style={styles.previewModeBanner}>
                  <Ionicons name="lock-closed-outline" size={18} color={colors.warnText} />
                  <Text style={styles.previewModeText}>{t('training.completeAllStepsHint')}</Text>
                  <CoreButton
                    label={t('training.player.continueStudy')}
                    size="sm"
                    variant="primary"
                    onPress={() => {
                      setCurrentStepIndex(firstIncompleteStepIndex >= 0 ? firstIncompleteStepIndex : 0);
                      setStudyStage('step');
                    }}
                  />
                </View>
              ) : null}

              {issuedCertCode ? (
                <SurfaceCard style={{ marginTop: 8, marginBottom: 12, borderColor: theme.okBorder, backgroundColor: theme.okBg }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <Text style={{ color: theme.okText, fontWeight: '700', fontSize: 13.5 }}>
                      {t('quiz.viewCertificate')} ({issuedCertCode})
                    </Text>
                    <CoreButton
                      label={t('quiz.viewCertificate')}
                      size="sm"
                      variant="primary"
                      onPress={() => router.push(`/verify/${issuedCertCode}` as any)}
                    />
                  </View>
                </SurfaceCard>
              ) : null}

              {allStepsCompleted &&
                finalQuizzes.map((qz) => (
                  <QuizPlayer
                    key={qz.id}
                    trainingId={training.id}
                    quiz={qz}
                    onAttemptCompleted={refreshAssessmentsAndAck}
                  />
                ))}

              {requiresAck ? (
                <SurfaceCard style={{ marginTop: 14, gap: 10 }}>
                  <Text style={{ color: theme.textPrimary, fontSize: 15, fontWeight: '700' }}>
                    {t('training.ackTitle')}
                  </Text>
                  <Text style={{ color: theme.textSecondary, fontSize: 13.5, lineHeight: 20 }}>
                    {t('training.ackDescription', { ver: training.version ?? 1 })}
                  </Text>
                  {ackStatus?.acknowledged ? (
                    <StatusPill
                      label={t('training.ackSigned', {
                        date: ackStatus.acknowledgedAt
                          ? new Date(ackStatus.acknowledgedAt).toLocaleDateString()
                          : '',
                        ver: ackStatus.versionNumber,
                      })}
                      tone="ok"
                    />
                  ) : (
                    <View style={{ alignItems: 'flex-start' }}>
                      <CoreButton
                        label={signingAck ? t('common.saving') : t('training.ackButton')}
                        icon="create-outline"
                        variant="primary"
                        disabled={!allStepsCompleted || signingAck}
                        onPress={() => void handleSignAcknowledgement()}
                      />
                    </View>
                  )}
                </SurfaceCard>
              ) : null}

              <View style={[styles.navButtonsRow, { marginTop: 20 }]}>
                {steps.length > 0 ? (
                  <CoreButton
                    label={t('training.player.previousStep')}
                    variant="default"
                    onPress={() => {
                      setCurrentStepIndex(steps.length - 1);
                      setStudyStage('step');
                    }}
                  />
                ) : (
                  <View />
                )}
                <CoreButton
                  label={t('training.player.overviewTab')}
                  variant="primary"
                  onPress={() => {
                    setStudyStage('step');
                    setMode('overview');
                  }}
                />
              </View>
            </SectionCard>
          </View>
        ) : (
          /* ---------------- MODO 2A: PLAYER DE ESTUDO ---------------- */
          <View style={styles.studyCard}>
            {/* Cabeçalho do Player */}
            <View style={styles.playerHeader}>
              <View style={styles.stepIndicator}>
                <Text style={styles.stepIndicatorText}>
                  {t('training.player.stepCounter', {
                    current: currentStepIndex + 1,
                    total: steps.length,
                  })}
                </Text>
              </View>
              <Text style={styles.currentStepTitle}>{currentStep?.title}</Text>
            </View>

            {/* Conteúdo Rico da Etapa (com suporte a mídia inline, links de etapa, tabelas, etc.) */}
            <View style={styles.stepBody}>
              <RichTextViewer
                content={currentStep?.content}
                attachments={currentStepAttachments}
                resolvedMediaUrls={resolvedMediaUrls}
                onNavigateToStep={handleNavigateToStep}
                onExpandMedia={setExpandedMedia}
              />
            </View>

            {/* Galeria de Mídias Não Incorporadas no Texto */}
            {galleryVisualAttachments.length > 0 && (
              <View style={styles.attachmentsSection}>
                <View style={styles.attachmentsHeaderRow}>
                  <Text style={styles.attachmentsTitle}>{t('training.player.attachmentsTitle')}</Text>
                  <Text style={styles.attachmentsSubtitle}>
                    {t('training.player.attachmentsSubtitle')}
                  </Text>
                </View>
                {galleryVisualAttachments.map((att) => {
                  const mediaUri = resolvedMediaUrls[att.id] || att.file_url;
                  return (
                  <View key={att.id} style={styles.attItem}>
                    {att.file_type === 'video' ? (
                      <View style={styles.videoCard}>
                        {Platform.OS === 'web' ? (
                          <video
                            src={mediaUri}
                            controls
                            style={{
                              width: '100%',
                              maxHeight: 400,
                              borderRadius: 6,
                              backgroundColor: '#0F172A',
                            }}
                          />
                        ) : (
                          <NativeVideoPlayer
                            uri={mediaUri}
                            style={{
                              width: '100%',
                              height: 240,
                              borderRadius: 6,
                              backgroundColor: '#0F172A',
                            }}
                          />
                        )}
                        <TouchableOpacity
                          style={styles.expandVideoBtn}
                          onPress={() => setExpandedMedia(att)}
                          activeOpacity={0.8}
                        >
                          <Ionicons name="expand-outline" size={14} color={colors.text} />
                          <Text style={styles.expandVideoBtnText}>{t('training.player.expandMedia')}</Text>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <TouchableOpacity
                        style={styles.mediaCardTouchable}
                        onPress={() => setExpandedMedia(att)}
                        activeOpacity={0.85}
                      >
                        <Image
                          source={{ uri: mediaUri }}
                          style={styles.attImage}
                          resizeMode="contain"
                          onError={(e) =>
                            console.warn('Erro ao carregar imagem:', mediaUri, e.nativeEvent.error)
                          }
                        />
                        <View style={styles.expandBadge}>
                          <Ionicons name="scan-outline" size={13} color="#FFF" />
                          <Text style={styles.expandBadgeText}>{t('training.player.clickToZoom')}</Text>
                        </View>
                      </TouchableOpacity>
                    )}
                    <View style={styles.attMetaRow}>
                      <Ionicons
                        name={att.file_type === 'video' ? 'videocam-outline' : 'image-outline'}
                        size={14}
                        color={colors.textSecondary}
                      />
                      <Text style={styles.attFileName}>{att.file_name}</Text>
                    </View>
                  </View>
                  );
                })}
              </View>
            )}

            {/* Documentos Anexados (.pdf, .docx, .xlsx, .pptx, .txt, .csv) */}
            {documentAttachments.length > 0 && (
              <View style={styles.documentsSection}>
                <Text style={styles.attachmentsTitle}>{t('training.player.documentsTitle')}</Text>
                {documentAttachments.map((doc) => {
                  const kb = doc.file_size ? Math.max(1, Math.round(doc.file_size / 1024)) : null;
                  return (
                    <TouchableOpacity
                      key={doc.id}
                      style={styles.documentRow}
                      onPress={() => void handleOpenDocument(doc)}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="document-text-outline" size={20} color="#2563EB" />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.documentName} numberOfLines={1}>
                          {doc.file_name}
                        </Text>
                        {kb !== null && <Text style={styles.documentSize}>{kb} KB</Text>}
                      </View>
                      <View style={styles.documentDownloadPill}>
                        <Ionicons name="download-outline" size={14} color={colors.primaryHover} />
                        <Text style={styles.documentDownloadText}>{t('training.player.downloadFile')}</Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {/* Aviso de Pré-visualização no Modo Estudo */}
            {!canTrackProgress && (
              <View style={styles.previewModeBanner}>
                <Ionicons name="information-circle-outline" size={18} color="#D97706" />
                <Text style={styles.previewModeText}>
                  {t('training.player.previewModeNotice')}
                </Text>
              </View>
            )}

            {/* Ação de Concluir Etapa */}
            <TouchableOpacity
              style={[
                styles.completeStepBtn,
                isCurrentStepCompleted && styles.completeStepBtnDone,
                !canTrackProgress && styles.completeStepBtnDisabled,
              ]}
              onPress={toggleCurrentStepCompletion}
            >
              <Ionicons
                name={isCurrentStepCompleted ? 'checkbox' : 'square-outline'}
                size={20}
                color={
                  !canTrackProgress
                    ? colors.textMuted
                    : isCurrentStepCompleted
                    ? colors.success
                    : colors.text
                }
              />
              <Text
                style={[
                  styles.completeStepText,
                  isCurrentStepCompleted && styles.completeStepTextDone,
                  !canTrackProgress && { color: colors.textMuted },
                ]}
              >
                {!canTrackProgress
                  ? t('training.player.previewModeNotice')
                  : isCurrentStepCompleted
                  ? t('training.player.markedCompleted')
                  : t('training.player.markCompleted')}
              </Text>
            </TouchableOpacity>

            {/* Avaliações vinculadas a esta etapa (checkpoint) */}
            {currentStepQuizzes.length > 0 ? (
              <View style={{ marginTop: 14, gap: 10 }}>
                {!isCurrentStepCompleted ? (
                  <View style={styles.previewModeBanner}>
                    <Ionicons name="lock-closed-outline" size={18} color={colors.warnText} />
                    <Text style={styles.previewModeText}>
                      {t('training.stepCheckpointHint', { step: currentStep?.title ?? '' })} —{' '}
                      {t('training.player.markCompleted')}
                    </Text>
                  </View>
                ) : (
                  currentStepQuizzes.map((qz) => (
                    <QuizPlayer
                      key={qz.id}
                      trainingId={training.id}
                      quiz={qz}
                      onAttemptCompleted={refreshAssessmentsAndAck}
                    />
                  ))
                )}
              </View>
            ) : null}

            {/* Navegação entre Etapas (Anterior / Próxima) */}
            <View style={styles.navButtonsRow}>
              <TouchableOpacity
                style={[styles.navStepBtn, currentStepIndex === 0 && styles.navStepBtnDisabled]}
                disabled={currentStepIndex === 0}
                onPress={() => setCurrentStepIndex((prev) => Math.max(0, prev - 1))}
              >
                <Text style={styles.navStepBtnText}>{t('training.player.previousStep')}</Text>
              </TouchableOpacity>

              {currentStepIndex < steps.length - 1 ? (
                <TouchableOpacity
                  style={[styles.navStepBtn, styles.navStepBtnPrimary]}
                  onPress={() =>
                    setCurrentStepIndex((prev) => Math.min(steps.length - 1, prev + 1))
                  }
                >
                  <Text style={styles.navStepBtnPrimaryText}>{t('training.player.nextStep')}</Text>
                </TouchableOpacity>
              ) : hasCompletionStage ? (
                <TouchableOpacity
                  style={[styles.navStepBtn, styles.navStepBtnPrimary]}
                  onPress={() => setStudyStage('complete')}
                >
                  <Text style={styles.navStepBtnPrimaryText}>{t('training.completionStage')}</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={[styles.navStepBtn, styles.navStepBtnFinish]}
                  onPress={() => setMode('overview')}
                >
                  <Text style={styles.navStepBtnPrimaryText}>{t('training.player.finishTraining')}</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Dúvidas da Etapa (Q&A formal) e Comentários da Etapa (separados) */}
            {currentStep ? (
              <View style={{ marginTop: 22, paddingTop: 18, borderTopWidth: 1, borderTopColor: theme.borderSubtle, gap: 14 }}>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  <CoreButton
                    label={t('questions.stepTab')}
                    icon="help-circle-outline"
                    size="sm"
                    variant={studyCommunityTab === 'questions' ? 'primary' : 'default'}
                    onPress={() => setStudyCommunityTab('questions')}
                  />
                  <CoreButton
                    label={t('training.comments.title')}
                    icon="chatbubbles-outline"
                    size="sm"
                    variant={studyCommunityTab === 'comments' ? 'primary' : 'default'}
                    onPress={() => setStudyCommunityTab('comments')}
                  />
                </View>

                {studyCommunityTab === 'questions' ? (
                  <StepQuestionsSection stepId={currentStep.id} />
                ) : (
                  <StepCommentsSection
                    trainingId={training.id}
                    stepId={currentStep.id}
                    allowComments={training.allow_comments !== false}
                    currentUserId={user.id}
                    canModerate={canManageOwnership}
                  />
                )}
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>

      {/* Modal Lightbox Popup para Mídias em Alta Resolução */}
      <Modal
        visible={!!expandedMedia}
        transparent
        animationType="fade"
        onRequestClose={() => setExpandedMedia(null)}
      >
        <View style={styles.lightboxOverlay}>
          {/* Barra Superior do Lightbox */}
          <View style={styles.lightboxHeader}>
            <View style={styles.lightboxTitleInfo}>
              <Ionicons
                name={expandedMedia?.file_type === 'video' ? 'videocam' : 'image'}
                size={20}
                color="#FFF"
              />
              <Text style={styles.lightboxTitle} numberOfLines={1}>
                {expandedMedia?.file_name}
              </Text>
            </View>

            <TouchableOpacity
              style={styles.lightboxCloseBtn}
              onPress={() => setExpandedMedia(null)}
              activeOpacity={0.8}
            >
              <Ionicons name="close" size={24} color="#FFF" />
            </TouchableOpacity>
          </View>

          {/* Área Central com Mídia em Alta Escala */}
          <TouchableOpacity
            style={styles.lightboxBackdropTouchable}
            activeOpacity={1}
            onPress={() => setExpandedMedia(null)}
          >
            <View style={styles.lightboxContent}>
              {expandedMedia?.file_type === 'video' ? (
                Platform.OS === 'web' ? (
                  <video
                    src={resolvedMediaUrls[expandedMedia.id] || expandedMedia.file_url}
                    controls
                    autoPlay
                    style={{
                      maxWidth: '94vw',
                      maxHeight: '82vh',
                      borderRadius: 8,
                      boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)',
                      backgroundColor: '#000',
                    }}
                  />
                ) : (
                  <NativeVideoPlayer
                    uri={resolvedMediaUrls[expandedMedia.id] || expandedMedia.file_url}
                    autoPlay
                    style={{
                      width: '92%',
                      height: 360,
                      borderRadius: 8,
                      backgroundColor: '#000',
                    }}
                  />
                )
              ) : (
                <Image
                  source={{
                    uri: expandedMedia
                      ? resolvedMediaUrls[expandedMedia.id] || expandedMedia.file_url
                      : undefined,
                  }}
                  style={styles.lightboxImage}
                  resizeMode="contain"
                />
              )}
            </View>
          </TouchableOpacity>

          <Text style={styles.lightboxHint}>
            {t('training.player.lightboxHint')}
          </Text>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (colors: AppTheme) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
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
  errorText: {
    fontSize: 16,
    color: colors.danger,
    marginBottom: 12,
  },
  scrollArea: {
    flex: 1,
  },
  contentContainer: {
    padding: 16,
    maxWidth: 900,
    width: '100%',
    alignSelf: 'center',
  },
  topNavigation: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    flexWrap: 'wrap',
    gap: 8,
  },
  backLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  backLinkText: {
    fontSize: 14,
    color: colors.text,
    fontWeight: '600',
  },
  adminButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 3,
    backgroundColor: colors.surface,
  },
  editBtnText: {
    fontSize: 13,
    color: colors.text,
    fontWeight: '600',
  },
  bannerContainer: {
    height: 200,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: '#EEEEEE',
    marginBottom: 16,
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  coverPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverPlaceholderText: {
    color: colors.textInverse,
    fontWeight: 'bold',
    fontSize: 20,
    letterSpacing: 2,
  },
  infoCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 4,
    padding: 24,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 10,
  },
  categoryBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 2,
  },
  categoryBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  trainingTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: colors.text,
    lineHeight: 28,
    marginBottom: 16,
  },
  progressSection: {
    marginBottom: 20,
  },
  progressBarBg: {
    height: 8,
    backgroundColor: colors.borderLight,
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 6,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: colors.primary,
  },
  progressLabel: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  startStudyBtn: {
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 3,
    gap: 8,
    marginBottom: 24,
  },
  startStudyBtnText: {
    color: colors.textInverse,
    fontWeight: 'bold',
    fontSize: 15,
  },
  noStepsAlert: {
    backgroundColor: colors.warning + '20',
    padding: 12,
    borderRadius: 4,
    marginBottom: 20,
  },
  noStepsAlertText: {
    color: colors.text,
    fontSize: 13,
  },
  descSection: {
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    paddingTop: 16,
    marginBottom: 24,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 10,
  },
  stepsSection: {
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    paddingTop: 16,
  },
  stepItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 3,
    marginBottom: 8,
    backgroundColor: colors.surfaceSubtle,
  },
  stepItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  stepNumCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumCircleDone: {
    backgroundColor: colors.success,
  },
  stepNumText: {
    fontSize: 11,
    fontWeight: 'bold',
    color: colors.text,
  },
  stepTitle: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.text,
    flex: 1,
  },
  stepTitleDone: {
    color: colors.textSecondary,
  },
  studyCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 4,
    padding: 24,
  },
  playerHeader: {
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
    paddingBottom: 16,
    marginBottom: 20,
  },
  stepIndicator: {
    backgroundColor: colors.primaryLight,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 2,
    marginBottom: 8,
  },
  stepIndicatorText: {
    color: colors.primaryHover,
    fontSize: 12,
    fontWeight: 'bold',
  },
  currentStepTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.text,
    lineHeight: 26,
  },
  stepBody: {
    minHeight: 40,
    marginBottom: 20,
  },
  attachmentsSection: {
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    paddingTop: 16,
    marginBottom: 20,
  },
  attachmentsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    flexWrap: 'wrap',
    gap: 6,
  },
  attachmentsTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.text,
  },
  attachmentsSubtitle: {
    fontSize: 12,
    color: colors.primaryHover,
    fontWeight: '500',
  },
  attItem: {
    marginBottom: 16,
  },
  videoCard: {
    backgroundColor: '#0F172A',
    borderRadius: 6,
    padding: 6,
    marginBottom: 6,
  },
  expandVideoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 8,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  expandVideoBtnText: {
    fontSize: 12,
    color: colors.text,
    fontWeight: '600',
  },
  mediaCardTouchable: {
    position: 'relative',
    width: '100%',
    borderRadius: 6,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.borderLight,
    backgroundColor: colors.surfaceSubtle,
    marginBottom: 6,
  },
  attImage: {
    width: '100%',
    height: 340,
    backgroundColor: colors.surfaceSubtle,
  },
  expandBadge: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
  },
  expandBadgeText: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: '600',
  },
  attMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  attFileName: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  completeStepBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
    marginBottom: 24,
  },
  completeStepBtnDone: {
    backgroundColor: colors.successLight,
    borderColor: colors.success,
  },
  completeStepText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  completeStepTextDone: {
    color: colors.success,
  },
  navButtonsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    paddingTop: 16,
  },
  navStepBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 3,
  },
  navStepBtnDisabled: {
    opacity: 0.4,
  },
  navStepBtnText: {
    fontSize: 13,
    color: colors.text,
    fontWeight: '600',
  },
  navStepBtnPrimary: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  navStepBtnPrimaryText: {
    color: colors.textInverse,
    fontWeight: 'bold',
    fontSize: 13,
  },
  navStepBtnFinish: {
    backgroundColor: colors.success,
    borderColor: colors.success,
  },
  backBtn: {
    marginTop: 12,
    padding: 10,
    backgroundColor: colors.primary,
    borderRadius: 3,
  },
  backBtnText: {
    color: '#FFF',
    fontWeight: 'bold',
  },
  videoPlaceholder: {
    backgroundColor: '#000',
    height: 200,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  videoPlaceholderText: {
    color: '#FFF',
    marginTop: 8,
    fontSize: 13,
    fontWeight: '600',
  },
  lightboxOverlay: {
    flex: 1,
    backgroundColor: 'rgba(10, 15, 29, 0.95)',
    justifyContent: 'space-between',
    padding: 16,
  },
  lightboxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.15)',
  },
  lightboxTitleInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    marginRight: 16,
  },
  lightboxTitle: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: '600',
  },
  lightboxCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxBackdropTouchable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  lightboxContent: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
  },
  lightboxImage: {
    width: '100%',
    height: '100%',
    maxWidth: 1200,
    maxHeight: 800,
  },
  lightboxHint: {
    textAlign: 'center',
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: 12,
    paddingTop: 8,
  },
  // Box Offline
  offlineBox: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 8,
    padding: 16,
    marginTop: 16,
    marginBottom: 8,
  },
  offlineBoxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  offlineBoxTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  offlineBoxSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
    lineHeight: 16,
  },
  downloadOfflineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 14,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 6,
    backgroundColor: colors.infoLight,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  downloadOfflineBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  downloadProgressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
    backgroundColor: colors.surface,
    padding: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  downloadProgressText: {
    fontSize: 12,
    color: colors.textSecondary,
    marginBottom: 6,
  },
  downloadProgressBarBg: {
    height: 6,
    backgroundColor: colors.borderLight,
    borderRadius: 3,
    overflow: 'hidden',
  },
  downloadProgressBarFill: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: 3,
  },
  downloadProgressPctText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
    minWidth: 36,
    textAlign: 'right',
  },
  offlineActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    flexWrap: 'wrap',
    gap: 8,
  },
  offlineBadgeActive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.successLight,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
  },
  offlineBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.successText,
  },
  removeOfflineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  removeOfflineBtnText: {
    fontSize: 12,
    color: colors.danger,
    fontWeight: '500',
  },
  // Banner de Pré-visualização
  previewModeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.warningLight,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    borderRadius: 6,
    padding: 12,
    marginTop: 14,
    marginBottom: 10,
  },
  previewModeText: {
    flex: 1,
    fontSize: 12,
    color: colors.warningText,
    lineHeight: 16,
    fontWeight: '500',
  },
  completeStepBtnDisabled: {
    opacity: 0.5,
    backgroundColor: colors.surfaceHigh,
    borderColor: '#CBD5E1',
  },
  autoUpdateBanner: {
    backgroundColor: '#0F766E',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    marginBottom: 16,
  },
  autoUpdateBannerText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '600',
  },
  overviewRatingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 6,
    marginBottom: 8,
  },
  overviewRatingScore: {
    fontSize: 14,
    fontWeight: '800',
    color: '#B45309',
  },
  overviewRatingCount: {
    fontSize: 13,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  documentsSection: {
    marginBottom: 20,
    gap: 8,
  },
  documentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  documentName: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  documentSize: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 1,
  },
  documentDownloadPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryLight,
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  documentDownloadText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryHover,
  },
});
