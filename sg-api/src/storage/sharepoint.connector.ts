import { Readable } from 'node:stream';
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web';
import { RangeNotSatisfiableError, StoragePathError } from './local.connector.js';
import type {
  ByteRange,
  GetObjectStreamResult,
  PutObjectInput,
  StorageBucket,
  StorageConnector,
  StorageObjectMetadata,
} from './types.js';

export interface SharePointConnectorConfig {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  siteUrl?: string;
  siteId?: string;
  driveName?: string;
  driveId?: string;
  timeoutMs?: number;
  maxRetries?: number;
  initialBackoffMs?: number;
  fetchFn?: typeof fetch;
}

interface TokenCache {
  accessToken: string;
  expiresAt: number;
}

interface DriveItemResponse {
  id?: string;
  name?: string;
  size?: number;
  eTag?: string;
  file?: { mimeType?: string };
}

const SIMPLE_UPLOAD_LIMIT_BYTES = 4 * 1024 * 1024; // 4 MB Microsoft Graph limit
const CHUNK_SIZE_BYTES = 320 * 1024 * 10; // 3.2 MB (must be multiple of 320 KiB)
const DEFAULT_TIMEOUT_MS = 30_000;
const TOKEN_REFRESH_MARGIN_MS = 120_000;

async function readableToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function parseContentRangeTotal(contentRange: string | null): number | undefined {
  if (!contentRange) return undefined;
  const match = /\/(\d+)$/.exec(contentRange.trim());
  if (!match || !match[1]) return undefined;
  const total = Number(match[1]);
  return Number.isSafeInteger(total) ? total : undefined;
}

function parseContentRangeHeaderTotal(headerValue: string | null): number {
  const parsed = parseContentRangeTotal(headerValue);
  return parsed ?? 0;
}

/**
 * Microsoft SharePoint StorageConnector backed by Microsoft Graph API.
 * Uses App-Only OAuth2 Client Credentials, chunked Upload Sessions for files > 4 MB,
 * HTTP Range streaming (`206 Partial Content`), and exponential backoff on 429/5xx.
 */
export class SharePointStorageConnector implements StorageConnector {
  readonly driver = 'sharepoint' as const;

  private readonly config: SharePointConnectorConfig;
  private readonly defaultTimeoutMs: number;
  private readonly maxRetries: number;
  private readonly initialBackoffMs: number;
  private readonly fetchImpl: typeof fetch;

  private tokenCache: TokenCache | null = null;
  private resolvedSiteId: string | null = null;
  private resolvedDriveId: string | null = null;

  constructor(config: SharePointConnectorConfig) {
    this.config = config;
    this.defaultTimeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetries = config.maxRetries ?? 3;
    this.initialBackoffMs = config.initialBackoffMs ?? 1_000;
    this.fetchImpl = config.fetchFn ?? fetch;

    if (config.siteId) {
      this.resolvedSiteId = config.siteId;
    }
    if (config.driveId) {
      this.resolvedDriveId = config.driveId;
    }
  }

  private buildItemPath(bucket: StorageBucket, key: string): string {
    if (!key || key.includes('\0') || key.includes('\\')) {
      throw new StoragePathError('Invalid storage key');
    }
    const trimmed = key.replace(/^\/+/, '');
    const segments = trimmed.split('/');
    if (!trimmed || segments.some((seg) => seg === '' || seg === '.' || seg === '..')) {
      throw new StoragePathError('Invalid storage key segments');
    }
    return `${bucket}/${trimmed}`;
  }

  private encodeGraphPath(itemPath: string): string {
    return itemPath
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
  }

  private computeRetryDelayMs(response: Response | null, attempt: number): number {
    let delayMs = this.initialBackoffMs * Math.pow(2, attempt - 1);

    if (response) {
      const retryAfter = response.headers.get('Retry-After');
      if (retryAfter) {
        const seconds = Number.parseInt(retryAfter, 10);
        if (!Number.isNaN(seconds)) {
          delayMs = seconds * 1000;
        } else {
          const retryDate = Date.parse(retryAfter);
          if (!Number.isNaN(retryDate)) {
            delayMs = Math.max(0, retryDate - Date.now());
          }
        }
      } else {
        delayMs += Math.floor(Math.random() * 250);
      }
    } else {
      delayMs += Math.floor(Math.random() * 250);
    }

    return Math.min(delayMs, 30_000);
  }

  private async fetchWithRetry(url: string | URL, options?: RequestInit): Promise<Response> {
    let attempt = 0;

    while (true) {
      attempt += 1;
      const timeoutSignal = AbortSignal.timeout(this.defaultTimeoutMs);
      const signal =
        options?.signal && typeof AbortSignal.any === 'function'
          ? AbortSignal.any([options.signal, timeoutSignal])
          : timeoutSignal;

      try {
        const response = await this.fetchImpl(url, {
          ...options,
          signal,
        });

        const isRateLimit = response.status === 429;
        const isTransientServer = response.status >= 500 && response.status <= 504;

        if ((isRateLimit || isTransientServer) && attempt <= this.maxRetries) {
          const delayMs = this.computeRetryDelayMs(response, attempt);
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue;
        }

        return response;
      } catch (err) {
        const errorObj = err as { name?: string; code?: string };
        const isAbortOrTimeout =
          errorObj.name === 'TimeoutError' || errorObj.name === 'AbortError';
        const isNetworkError =
          err instanceof TypeError ||
          errorObj.code === 'ECONNRESET' ||
          errorObj.code === 'ETIMEDOUT';

        if ((isAbortOrTimeout || isNetworkError) && attempt <= this.maxRetries) {
          const delayMs = this.computeRetryDelayMs(null, attempt);
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue;
        }

        throw err;
      }
    }
  }

  private async getAccessToken(): Promise<string> {
    const now = Date.now();
    if (this.tokenCache && this.tokenCache.expiresAt > now + TOKEN_REFRESH_MARGIN_MS) {
      return this.tokenCache.accessToken;
    }

    if (!this.config.tenantId || !this.config.clientId || !this.config.clientSecret) {
      throw new Error(
        'Missing SharePoint configuration: SHAREPOINT_TENANT_ID, SHAREPOINT_CLIENT_ID, and SHAREPOINT_CLIENT_SECRET are required.',
      );
    }

    const tokenEndpoint = `https://login.microsoftonline.com/${encodeURIComponent(this.config.tenantId)}/oauth2/v2.0/token`;
    const bodyParams = new URLSearchParams({
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      grant_type: 'client_credentials',
      scope: 'https://graph.microsoft.com/.default',
    });

    const response = await this.fetchWithRetry(tokenEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: bodyParams.toString(),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Microsoft Graph authentication failed (${response.status}): ${errText}`);
    }

    const data = (await response.json()) as { access_token: string; expires_in: number };
    this.tokenCache = {
      accessToken: data.access_token,
      expiresAt: now + data.expires_in * 1000,
    };

    return this.tokenCache.accessToken;
  }

  private async getSiteId(): Promise<string> {
    if (this.resolvedSiteId) return this.resolvedSiteId;

    if (!this.config.siteUrl) {
      throw new Error('SHAREPOINT_SITE_URL or SHAREPOINT_SITE_ID must be configured.');
    }

    const token = await this.getAccessToken();
    const parsedUrl = new URL(this.config.siteUrl);
    const hostname = parsedUrl.hostname;
    const siteRelativePath = parsedUrl.pathname.replace(/\/$/, '');
    const endpoint = `https://graph.microsoft.com/v1.0/sites/${hostname}:${siteRelativePath}`;

    const response = await this.fetchWithRetry(endpoint, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Failed to resolve SharePoint site ID (${response.status}): ${errText}`);
    }

    const data = (await response.json()) as { id: string };
    this.resolvedSiteId = data.id;
    return this.resolvedSiteId;
  }

  private async getDriveId(): Promise<string> {
    if (this.resolvedDriveId) return this.resolvedDriveId;

    const token = await this.getAccessToken();
    const siteId = await this.getSiteId();

    const endpoint = `https://graph.microsoft.com/v1.0/sites/${encodeURIComponent(siteId)}/drives`;
    const response = await this.fetchWithRetry(endpoint, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Failed to list SharePoint drives (${response.status}): ${errText}`);
    }

    const data = (await response.json()) as { value?: Array<{ id: string; name: string }> };
    const drives = data.value ?? [];
    if (drives.length === 0) {
      throw new Error('No document libraries (drives) found on the SharePoint site.');
    }

    const targetName = (this.config.driveName || 'Documentos Compartilhados').toLowerCase();
    const matched =
      drives.find((d) => d.name.toLowerCase() === targetName) ??
      drives.find(
        (d) =>
          d.name.toLowerCase() === 'documentos compartilhados' ||
          d.name.toLowerCase() === 'documentos' ||
          d.name.toLowerCase() === 'documents',
      ) ??
      drives[0]!;

    this.resolvedDriveId = matched.id;
    return this.resolvedDriveId;
  }

  async putObject(input: PutObjectInput): Promise<StorageObjectMetadata> {
    const itemPath = this.buildItemPath(input.bucket, input.key);
    const encodedPath = this.encodeGraphPath(itemPath);
    const buffer = Buffer.isBuffer(input.body)
      ? input.body
      : await readableToBuffer(input.body);

    const token = await this.getAccessToken();
    const driveId = await this.getDriveId();
    const fileSize = buffer.length;

    let driveItem: DriveItemResponse = {};

    if (fileSize <= SIMPLE_UPLOAD_LIMIT_BYTES) {
      const uploadUrl = `https://graph.microsoft.com/v1.0/drives/${encodeURIComponent(driveId)}/root:/${encodedPath}:/content`;
      const response = await this.fetchWithRetry(uploadUrl, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': input.contentType || 'application/octet-stream',
        },
        body: new Uint8Array(buffer),
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`SharePoint upload failed (${response.status}): ${errText}`);
      }

      driveItem = (await response.json()) as DriveItemResponse;
    } else {
      const sessionUrl = `https://graph.microsoft.com/v1.0/drives/${encodeURIComponent(driveId)}/root:/${encodedPath}:/createUploadSession`;
      const sessionRes = await this.fetchWithRetry(sessionUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          item: {
            '@microsoft.graph.conflictBehavior': 'replace',
          },
        }),
      });

      if (!sessionRes.ok) {
        const errText = await sessionRes.text();
        throw new Error(`Failed to create SharePoint upload session (${sessionRes.status}): ${errText}`);
      }

      const sessionData = (await sessionRes.json()) as { uploadUrl: string };
      let start = 0;

      while (start < fileSize) {
        const end = Math.min(start + CHUNK_SIZE_BYTES, fileSize);
        const chunk = buffer.subarray(start, end);

        const chunkRes = await this.fetchWithRetry(sessionData.uploadUrl, {
          method: 'PUT',
          headers: {
            'Content-Range': `bytes ${start}-${end - 1}/${fileSize}`,
            'Content-Length': String(chunk.length),
          },
          body: new Uint8Array(chunk),
        });

        if (
          !chunkRes.ok &&
          chunkRes.status !== 200 &&
          chunkRes.status !== 201 &&
          chunkRes.status !== 202
        ) {
          const chunkErr = await chunkRes.text();
          throw new Error(`SharePoint chunk upload failed (${chunkRes.status}): ${chunkErr}`);
        }

        if (chunkRes.status === 200 || chunkRes.status === 201) {
          driveItem = (await chunkRes.json()) as DriveItemResponse;
          break;
        }

        start = end;
      }
    }

    return {
      key: input.key,
      contentType: input.contentType,
      contentLength: driveItem.size ?? fileSize,
      ...(driveItem.eTag ? { etag: driveItem.eTag.replace(/"/g, '') } : {}),
    };
  }

  async headObject(
    bucket: StorageBucket,
    key: string,
  ): Promise<StorageObjectMetadata | null> {
    const itemPath = this.buildItemPath(bucket, key);
    const encodedPath = this.encodeGraphPath(itemPath);
    const token = await this.getAccessToken();
    const driveId = await this.getDriveId();

    const endpoint = `https://graph.microsoft.com/v1.0/drives/${encodeURIComponent(driveId)}/root:/${encodedPath}:?$select=id,name,size,eTag,file`;
    const response = await this.fetchWithRetry(endpoint, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });

    if (response.status === 404) {
      return null;
    }

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`SharePoint metadata lookup failed (${response.status}): ${errText}`);
    }

    const item = (await response.json()) as DriveItemResponse;
    return {
      key,
      contentType: item.file?.mimeType ?? 'application/octet-stream',
      contentLength: item.size ?? 0,
      ...(item.eTag ? { etag: item.eTag.replace(/"/g, '') } : {}),
    };
  }

  async getObjectStream(
    bucket: StorageBucket,
    key: string,
    range?: ByteRange,
  ): Promise<GetObjectStreamResult | null> {
    const itemPath = this.buildItemPath(bucket, key);
    const encodedPath = this.encodeGraphPath(itemPath);
    const token = await this.getAccessToken();
    const driveId = await this.getDriveId();

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
    };

    if (range) {
      headers.Range =
        range.end !== undefined
          ? `bytes=${range.start}-${range.end}`
          : `bytes=${range.start}-`;
    }

    const endpoint = `https://graph.microsoft.com/v1.0/drives/${encodeURIComponent(driveId)}/root:/${encodedPath}:/content`;
    const response = await this.fetchWithRetry(endpoint, {
      method: 'GET',
      headers,
    });

    if (response.status === 404) {
      return null;
    }

    if (response.status === 416) {
      const total = parseContentRangeHeaderTotal(response.headers.get('Content-Range'));
      throw new RangeNotSatisfiableError(total);
    }

    if (!response.ok || !response.body) {
      const errText = await response.text();
      throw new Error(`SharePoint download failed (${response.status}): ${errText}`);
    }

    const contentType = response.headers.get('Content-Type') || 'application/octet-stream';
    const contentLengthHeader = Number(response.headers.get('Content-Length') ?? '0');
    const contentRange = response.headers.get('Content-Range') ?? undefined;
    const totalLength = parseContentRangeTotal(contentRange ?? null);
    const stream = Readable.fromWeb(response.body as unknown as NodeWebReadableStream);

    if (response.status === 206) {
      return {
        stream,
        contentType,
        contentLength: Number.isFinite(contentLengthHeader) ? contentLengthHeader : 0,
        ...(totalLength !== undefined ? { totalLength } : {}),
        ...(contentRange ? { contentRange } : {}),
        statusCode: 206,
      };
    }

    return {
      stream,
      contentType,
      contentLength: Number.isFinite(contentLengthHeader) ? contentLengthHeader : 0,
      statusCode: 200,
    };
  }

  async deleteObject(bucket: StorageBucket, key: string): Promise<void> {
    const itemPath = this.buildItemPath(bucket, key);
    const encodedPath = this.encodeGraphPath(itemPath);
    const token = await this.getAccessToken();
    const driveId = await this.getDriveId();

    const endpoint = `https://graph.microsoft.com/v1.0/drives/${encodeURIComponent(driveId)}/root:/${encodedPath}:`;
    const response = await this.fetchWithRetry(endpoint, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok && response.status !== 404) {
      const errText = await response.text();
      throw new Error(`SharePoint delete failed (${response.status}): ${errText}`);
    }
  }

  async deleteObjects(bucket: StorageBucket, keys: readonly string[]): Promise<void> {
    for (const key of keys) {
      await this.deleteObject(bucket, key);
    }
  }

  async healthcheck(): Promise<boolean> {
    try {
      await this.getAccessToken();
      await this.getDriveId();
      return true;
    } catch {
      return false;
    }
  }
}
