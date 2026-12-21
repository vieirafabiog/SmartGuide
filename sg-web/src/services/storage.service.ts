import { Platform } from 'react-native';
import type { AttachmentType } from '@/types/database';
import { apiClient } from './apiClient';
import { getApiBaseUrl } from './serverConfig.service';

export type StorageBucket = 'training-covers' | 'step-attachments' | 'instance-assets';

const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

export interface UploadedMediaResult {
  bucket: StorageBucket;
  storageKey: string;
  fileName: string;
  fileType: AttachmentType;
  mimeType: string;
  fileSize: number;
  url: string;
  signedUrl: string;
}

export interface NativeUploadFile {
  uri: string;
  name: string;
  type: string;
}

export const storageService = {
  async uploadMedia(
    bucket: StorageBucket,
    file: File | Blob | NativeUploadFile,
    fileName?: string,
    options?: { trainingId?: string },
  ): Promise<UploadedMediaResult> {
    const formData = new FormData();

    if (typeof Blob !== 'undefined' && file instanceof Blob) {
      const resolvedName =
        fileName ?? (typeof File !== 'undefined' && file instanceof File ? file.name : 'upload.bin');
      formData.append('file', file, resolvedName);
    } else {
      const nativeFile = file as NativeUploadFile;
      formData.append('file', {
        uri: nativeFile.uri,
        name: fileName ?? nativeFile.name,
        type: nativeFile.type || 'application/octet-stream',
      } as unknown as Blob);
    }

    const params = new URLSearchParams({ bucket });
    if (options?.trainingId) {
      params.set('trainingId', options.trainingId);
    }

    return apiClient.uploadFormData<UploadedMediaResult>(
      `/api/v1/media/upload?${params.toString()}`,
      formData,
      { timeoutMs: 900_000 },
    );
  },

  async resolveMediaUrl(pathOrUrl: string | null | undefined): Promise<string> {
    if (!pathOrUrl) return '';
    if (
      pathOrUrl.startsWith('file://') ||
      pathOrUrl.startsWith('data:') ||
      pathOrUrl.startsWith('blob:')
    ) {
      return pathOrUrl;
    }

    const baseUrl = await getApiBaseUrl();
    const isAlreadyHttp = /^https?:\/\//i.test(pathOrUrl);
    const normalized = isAlreadyHttp
      ? pathOrUrl
      : pathOrUrl.startsWith('/')
        ? pathOrUrl
        : `/${pathOrUrl}`;

    // On native mobile, <Image>, VideoView, and Linking.openURL do not send Bearer headers.
    // Request a short-lived HMAC signed URL for protected media endpoints and cache it for 10 min.
    if (
      Platform.OS !== 'web' &&
      !normalized.includes('token=') &&
      normalized.includes('/api/v1/media/') &&
      !normalized.includes('/api/v1/media/instance-assets/')
    ) {
      const cacheKey = `${baseUrl}|${normalized}`;
      const cached = signedUrlCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.url;
      }

      try {
        const res = await apiClient.get<{ signedUrl: string; expiresInSeconds?: number }>(
          `/api/v1/media/sign?url=${encodeURIComponent(normalized)}`,
        );
        if (res.signedUrl) {
          const fullSigned = /^https?:\/\//i.test(res.signedUrl)
            ? res.signedUrl
            : `${baseUrl}${res.signedUrl}`;
          const ttlMs = Math.max(60_000, ((res.expiresInSeconds ?? 900) - 120) * 1000);
          signedUrlCache.set(cacheKey, { url: fullSigned, expiresAt: Date.now() + ttlMs });
          return fullSigned;
        }
      } catch {
        // Fall back to direct URL if signing endpoint is unavailable
      }
    }

    return isAlreadyHttp ? normalized : `${baseUrl}${normalized}`;
  },
};
