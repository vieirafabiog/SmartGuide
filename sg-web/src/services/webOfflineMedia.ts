// ==============================================================================
// Armazenamento de Mídias Offline na Web via IndexedDB + Object URLs
// Permite baixar imagens e vídeos grandes no navegador/PWA para leitura offline.
// ==============================================================================

import { getApiAuthToken } from './apiClient';
import { storageService } from './storage.service';

const DB_NAME = 'sg_offline_media_db';
const DB_VERSION = 1;
const STORE_NAME = 'media';
const IDB_URI_PREFIX = 'idb-media://';

interface StoredWebMediaRecord {
  id: string;
  trainingId: string;
  blob: Blob;
  contentType: string;
  size: number;
}

const objectUrlCache = new Map<string, { trainingId: string; url: string }>();

function hasIndexedDb(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!hasIndexedDb()) {
      reject(new Error('IndexedDB is unavailable in this environment'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('by_training', 'trainingId', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

export function isWebOfflineUri(uri: string | undefined | null): uri is string {
  return typeof uri === 'string' && uri.startsWith(IDB_URI_PREFIX);
}

/**
 * Downloads a media file from the configured API/storage and stores its Blob in IndexedDB.
 */
export async function downloadAndStoreWebMedia(
  mediaId: string,
  trainingId: string,
  sourcePathOrUrl: string,
): Promise<{ uri: string; size: number } | null> {
  if (!hasIndexedDb() || !sourcePathOrUrl) return null;

  const resolvedUrl = await storageService.resolveMediaUrl(sourcePathOrUrl);
  if (!resolvedUrl) return null;

  const token = getApiAuthToken();
  const response = await fetch(resolvedUrl, {
    method: 'GET',
    credentials: 'include',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} while downloading offline media`);
  }

  const blob = await response.blob();
  const db = await openMediaDb();

  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: StoredWebMediaRecord = {
        id: mediaId,
        trainingId,
        blob,
        contentType: blob.type || response.headers.get('Content-Type') || 'application/octet-stream',
        size: blob.size,
      };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save offline media blob'));
    });
  } finally {
    db.close();
  }

  // Invalidate any stale Object URL if re-downloaded
  const existingCached = objectUrlCache.get(mediaId);
  if (existingCached && typeof URL !== 'undefined') {
    URL.revokeObjectURL(existingCached.url);
    objectUrlCache.delete(mediaId);
  }

  return {
    uri: `${IDB_URI_PREFIX}${mediaId}`,
    size: blob.size,
  };
}

/**
 * Resolves an `idb-media://...` reference back into a live browser `blob:` Object URL.
 */
export async function resolveWebOfflineUri(storedUri: string | undefined | null): Promise<string | null> {
  if (!isWebOfflineUri(storedUri)) {
    return storedUri ?? null;
  }

  if (!hasIndexedDb() || typeof URL === 'undefined') {
    return null;
  }

  const mediaId = storedUri.slice(IDB_URI_PREFIX.length);
  const cached = objectUrlCache.get(mediaId);
  if (cached) {
    return cached.url;
  }

  const db = await openMediaDb();
  try {
    const record = await new Promise<StoredWebMediaRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(mediaId);
      req.onsuccess = () => resolve(req.result as StoredWebMediaRecord | undefined);
      req.onerror = () => reject(req.error ?? new Error('Failed to read offline media blob'));
    });

    if (!record?.blob) {
      return null;
    }

    const blobUrl = URL.createObjectURL(record.blob);
    objectUrlCache.set(mediaId, { trainingId: record.trainingId, url: blobUrl });
    return blobUrl;
  } finally {
    db.close();
  }
}

/**
 * Deletes all IndexedDB media Blobs belonging to a training and revokes cached Object URLs.
 */
export async function deleteWebOfflineTrainingMedia(trainingId: string): Promise<void> {
  if (typeof URL !== 'undefined') {
    for (const [id, entry] of objectUrlCache.entries()) {
      if (entry.trainingId === trainingId) {
        URL.revokeObjectURL(entry.url);
        objectUrlCache.delete(id);
      }
    }
  }

  if (!hasIndexedDb()) return;

  const db = await openMediaDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('by_training');
      const keyReq = index.getAllKeys(trainingId);

      keyReq.onsuccess = () => {
        const keys = keyReq.result;
        for (const key of keys) {
          store.delete(key);
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete offline training media'));
    });
  } finally {
    db.close();
  }
}

/**
 * Clears every stored offline media Blob from IndexedDB and revokes all Object URLs
 * (invoked on sign-out to prevent cross-user data leaks on shared devices).
 */
export async function clearAllWebOfflineMedia(): Promise<void> {
  if (typeof URL !== 'undefined') {
    for (const [id, entry] of objectUrlCache.entries()) {
      URL.revokeObjectURL(entry.url);
      objectUrlCache.delete(id);
    }
  }

  if (!hasIndexedDb()) return;

  const db = await openMediaDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to clear offline media store'));
    });
  } finally {
    db.close();
  }
}
