// ==============================================================================
// Serviço de Armazenamento e Treinamentos Offline (Offline Service)
// Baixa dados, etapas e mídias (fotos/vídeos) no FileSystem (iOS/Android)
// ou no IndexedDB via Blobs (Web/PWA) para execução sem internet.
// ==============================================================================

import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { Training, TrainingStep, StepAttachment } from '../types/database';
import { getApiAuthToken } from './apiClient';
import { storageService } from './storage.service';
import { trainingsService } from './trainings.service';
import { stepsService } from './steps.service';
import {
  clearAllWebOfflineMedia,
  deleteWebOfflineTrainingMedia,
  downloadAndStoreWebMedia,
  isWebOfflineUri,
  resolveWebOfflineUri,
} from './webOfflineMedia';
import i18n from '../i18n';
import { translateApiError } from '../i18n/errorMapper';

const OFFLINE_INDEX_KEY = '@smartguide_offline_trainings_index';
const OFFLINE_TRAINING_PREFIX = '@smartguide_offline_training_';

export interface OfflineAttachmentMap {
  [attachmentId: string]: string; // attachmentId -> URI local (file:// no nativo ou idb-media:// na web)
}

export interface OfflineTrainingData {
  training: Training;
  steps: TrainingStep[];
  downloadedAt: string;
  totalSize: number; // bytes
  mediaMap: OfflineAttachmentMap; // attachmentId -> localUri
  coverLocalUri?: string;
}

async function hydrateWebMediaUrls(data: OfflineTrainingData): Promise<OfflineTrainingData> {
  if (Platform.OS !== 'web') return data;

  const resolvedCover = isWebOfflineUri(data.coverLocalUri)
    ? await resolveWebOfflineUri(data.coverLocalUri)
    : isWebOfflineUri(data.training.cover_url)
      ? await resolveWebOfflineUri(data.training.cover_url)
      : null;

  const resolvedAttachmentMap: Record<string, string> = {};
  const entries = Object.entries(data.mediaMap || {});
  await Promise.all(
    entries.map(async ([attId, storedUri]) => {
      if (isWebOfflineUri(storedUri)) {
        const blobUrl = await resolveWebOfflineUri(storedUri);
        if (blobUrl) {
          resolvedAttachmentMap[attId] = blobUrl;
        }
      }
    }),
  );

  return {
    ...data,
    training: {
      ...data.training,
      cover_url: resolvedCover || data.training.cover_url,
    },
    steps: (data.steps || []).map((step) => ({
      ...step,
      attachments: (step.attachments || []).map((att) => ({
        ...att,
        file_url:
          resolvedAttachmentMap[att.id] ||
          (isWebOfflineUri(att.file_url) ? '' : att.file_url),
      })),
    })),
  };
}

export const offlineService = {
  // Retorna se um treinamento já foi baixado no dispositivo
  async isTrainingDownloaded(trainingId: string): Promise<boolean> {
    try {
      const data = await AsyncStorage.getItem(`${OFFLINE_TRAINING_PREFIX}${trainingId}`);
      return !!data;
    } catch {
      return false;
    }
  },

  // Retorna os dados completos do treinamento baixado offline (hidratando Blobs no browser)
  async getOfflineTraining(trainingId: string): Promise<OfflineTrainingData | null> {
    try {
      const json = await AsyncStorage.getItem(`${OFFLINE_TRAINING_PREFIX}${trainingId}`);
      if (!json) return null;
      const parsed = JSON.parse(json) as OfflineTrainingData;
      return await hydrateWebMediaUrls(parsed);
    } catch (err) {
      console.error('Erro ao ler treinamento offline:', err);
      return null;
    }
  },

  // Retorna a lista resumida de todos os treinamentos baixados
  async getAllOfflineTrainings(): Promise<Training[]> {
    try {
      const indexJson = await AsyncStorage.getItem(OFFLINE_INDEX_KEY);
      if (!indexJson) return [];
      const ids: string[] = JSON.parse(indexJson);
      const trainings: Training[] = [];

      for (const id of ids) {
        const item = await this.getOfflineTraining(id);
        if (item?.training) {
          trainings.push(item.training);
        }
      }
      return trainings;
    } catch (err) {
      console.error('Erro ao listar treinamentos offline:', err);
      return [];
    }
  },

  // Verifica se o treinamento baixado localmente possui data anterior à versão do servidor
  async isTrainingOutdated(trainingId: string, serverUpdatedAt?: string): Promise<boolean> {
    if (!serverUpdatedAt) return false;
    const offline = await this.getOfflineTraining(trainingId);
    if (!offline) return false;
    if (!offline.training?.updated_at) return true;
    return (
      new Date(serverUpdatedAt).getTime() > new Date(offline.training.updated_at).getTime() ||
      serverUpdatedAt !== offline.training.updated_at
    );
  },

  // Baixa o treinamento, todas as suas etapas e todas as mídias (fotos e vídeos)
  async downloadTraining(
    trainingId: string,
    onProgress?: (message: string, percent: number) => void,
    prefetchTraining?: Training | null,
    prefetchSteps?: TrainingStep[]
  ): Promise<{ success: boolean; error?: string }> {
    try {
      onProgress?.(i18n.t('offline.downloadingTrainings'), 5);

      let training = prefetchTraining;
      let steps = prefetchSteps;

      if (!training || !steps) {
        const [t, s] = await Promise.all([
          trainingsService.getTrainingById(trainingId),
          stepsService.getSteps(trainingId),
        ]);
        training = t;
        steps = s;
      }

      if (!training) {
        return { success: false, error: i18n.t('offline.offlineUnavailable') };
      }

      const resolvedSteps = steps ?? [];

      onProgress?.(i18n.t('offline.downloadingSteps'), 15);

      const mediaMap: OfflineAttachmentMap = {};
      let totalBytes = 0;
      let coverLocalUri: string | undefined = undefined;

      const isWeb = Platform.OS === 'web';
      const isNative = !isWeb && !!FileSystem.documentDirectory;
      const baseDir = isNative
        ? `${FileSystem.documentDirectory}offline_trainings/${trainingId}/`
        : null;

      if (isNative && baseDir) {
        await FileSystem.makeDirectoryAsync(baseDir, { intermediates: true });
      }

      // 2. Baixa a capa do treinamento, se houver
      if (training.cover_url) {
        onProgress?.(i18n.t('offline.downloadingMedia', { current: 1, total: 1 }), 20);
        if (isNative && baseDir) {
          try {
            const ext = training.cover_url.split('.').pop()?.split('?')[0] || 'jpg';
            const localCoverFile = `${baseDir}cover_${Date.now()}.${ext}`;
            const resolvedCoverUrl = await storageService.resolveMediaUrl(training.cover_url);
            const token = getApiAuthToken();
            const downloadRes = await FileSystem.downloadAsync(
              resolvedCoverUrl,
              localCoverFile,
              token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
            );
            if (downloadRes.status === 200) {
              coverLocalUri = downloadRes.uri;
            }
          } catch (e) {
            console.warn('Não foi possível baixar capa para offline:', e);
          }
        } else if (isWeb) {
          try {
            const storedCover = await downloadAndStoreWebMedia(
              `${trainingId}:cover`,
              trainingId,
              training.cover_url,
            );
            if (storedCover) {
              coverLocalUri = storedCover.uri;
              totalBytes += storedCover.size;
            }
          } catch (e) {
            console.warn('Não foi possível baixar capa para offline na Web:', e);
          }
        }
      }

      // 3. Contabiliza total de anexos de mídia (imagens e vídeos)
      const allAttachments: { stepId: string; att: StepAttachment }[] = [];
      resolvedSteps.forEach((step) => {
        (step.attachments || []).forEach((att) => {
          if (att.file_url) {
            allAttachments.push({ stepId: step.id, att });
          }
        });
      });

      const totalMedia = allAttachments.length;

      // 4. Baixa cada arquivo de mídia para o dispositivo (FileSystem no nativo ou IndexedDB na Web)
      for (let i = 0; i < totalMedia; i++) {
        const item = allAttachments[i];
        const att = item.att;
        const progressPct = Math.round(25 + ((i + 1) / totalMedia) * 70);

        onProgress?.(
          i18n.t('offline.downloadingMedia', { current: i + 1, total: totalMedia }),
          progressPct
        );

        if (isNative && baseDir && att.file_url) {
          try {
            const ext = att.file_name?.split('.').pop() || (att.file_type === 'video' ? 'mp4' : 'jpg');
            const sanitizedName = `media_${att.id}_${Date.now()}.${ext}`;
            const targetUri = `${baseDir}${sanitizedName}`;

            const resolvedAttachmentUrl = await storageService.resolveMediaUrl(att.file_url);
            const token = getApiAuthToken();
            const res = await FileSystem.downloadAsync(
              resolvedAttachmentUrl,
              targetUri,
              token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
            );
            if (res.status === 200) {
              mediaMap[att.id] = res.uri;
              if (att.file_size) totalBytes += att.file_size;
            }
          } catch (attErr) {
            console.warn(`Erro ao baixar anexo ${att.id}:`, attErr);
          }
        } else if (isWeb && att.file_url) {
          try {
            const storedMedia = await downloadAndStoreWebMedia(
              `${trainingId}:${att.id}`,
              trainingId,
              att.file_url,
            );
            if (storedMedia) {
              mediaMap[att.id] = storedMedia.uri;
              totalBytes += storedMedia.size;
            }
          } catch (attErr) {
            console.warn(`Erro ao baixar anexo ${att.id} para IndexedDB na Web:`, attErr);
            mediaMap[att.id] = att.file_url;
          }
        }
      }

      // 5. Atualiza o objeto do treinamento e etapas com os caminhos locais
      const offlineTraining: Training = {
        ...training,
        cover_url: coverLocalUri || training.cover_url,
      };

      const offlineSteps: TrainingStep[] = resolvedSteps.map((step) => ({
        ...step,
        attachments: (step.attachments || []).map((att) => ({
          ...att,
          file_url: mediaMap[att.id] || att.file_url,
        })),
      }));

      // 6. Salva metadados no AsyncStorage
      const offlinePayload: OfflineTrainingData = {
        training: offlineTraining,
        steps: offlineSteps,
        downloadedAt: new Date().toISOString(),
        totalSize: totalBytes,
        mediaMap,
        coverLocalUri,
      };

      await AsyncStorage.setItem(
        `${OFFLINE_TRAINING_PREFIX}${trainingId}`,
        JSON.stringify(offlinePayload)
      );

      // 7. Atualiza o índice de treinamentos baixados
      const existingIndex = await AsyncStorage.getItem(OFFLINE_INDEX_KEY);
      const ids: string[] = existingIndex ? JSON.parse(existingIndex) : [];
      if (!ids.includes(trainingId)) {
        ids.push(trainingId);
        await AsyncStorage.setItem(OFFLINE_INDEX_KEY, JSON.stringify(ids));
      }

      onProgress?.(i18n.t('offline.downloadedSuccess'), 100);
      return { success: true };
    } catch (err: unknown) {
      console.error('Erro no download offline:', err);
      return { success: false, error: translateApiError(err, 'offline.downloadError') };
    }
  },

  // Remove um treinamento do armazenamento offline e limpa arquivos locais / Blobs IndexedDB
  async removeOfflineTraining(trainingId: string): Promise<void> {
    try {
      if (Platform.OS !== 'web' && FileSystem.documentDirectory) {
        const baseDir = `${FileSystem.documentDirectory}offline_trainings/${trainingId}/`;
        const dirInfo = await FileSystem.getInfoAsync(baseDir);
        if (dirInfo.exists) {
          await FileSystem.deleteAsync(baseDir, { idempotent: true });
        }
      } else if (Platform.OS === 'web') {
        await deleteWebOfflineTrainingMedia(trainingId);
      }

      await AsyncStorage.removeItem(`${OFFLINE_TRAINING_PREFIX}${trainingId}`);

      const existingIndex = await AsyncStorage.getItem(OFFLINE_INDEX_KEY);
      if (existingIndex) {
        const ids: string[] = JSON.parse(existingIndex);
        const updated = ids.filter((id) => id !== trainingId);
        await AsyncStorage.setItem(OFFLINE_INDEX_KEY, JSON.stringify(updated));
      }
    } catch (err) {
      console.error('Erro ao remover treinamento offline:', err);
    }
  },

  // Limpa 100% dos treinamentos offline (ex.: no logout para evitar vazamento entre usuários)
  async clearAllOfflineTrainings(): Promise<void> {
    try {
      const existingIndex = await AsyncStorage.getItem(OFFLINE_INDEX_KEY);
      const ids: string[] = existingIndex ? JSON.parse(existingIndex) : [];

      if (ids.length > 0) {
        await AsyncStorage.multiRemove(ids.map((id) => `${OFFLINE_TRAINING_PREFIX}${id}`));
      }
      await AsyncStorage.removeItem(OFFLINE_INDEX_KEY);

      if (Platform.OS !== 'web' && FileSystem.documentDirectory) {
        const rootDir = `${FileSystem.documentDirectory}offline_trainings/`;
        const dirInfo = await FileSystem.getInfoAsync(rootDir);
        if (dirInfo.exists) {
          await FileSystem.deleteAsync(rootDir, { idempotent: true });
        }
      } else if (Platform.OS === 'web') {
        await clearAllWebOfflineMedia();
      }
    } catch (err) {
      console.error('Erro ao limpar cache offline:', err);
    }
  },
};
