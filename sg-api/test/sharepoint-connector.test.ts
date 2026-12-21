import { Readable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { parseEnv } from '../src/config/env.js';
import {
  createStorageConnector,
  RangeNotSatisfiableError,
  SharePointStorageConnector,
  StoragePathError,
} from '../src/storage/index.js';

function createJsonResponse(data: unknown, status = 200, headers?: Record<string, string>) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

describe('SharePointStorageConnector & env validation', () => {
  it('validates SHAREPOINT_* variables in parseEnv and instantiates SharePointStorageConnector', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        DATABASE_URL: 'postgresql://smart_guide:secret@localhost:5432/smart_guide',
        BETTER_AUTH_SECRET: 'dev-secret-key-at-least-16-chars',
        CORS_ORIGINS: 'http://localhost:8080',
        STORAGE_DRIVER: 'sharepoint',
      }),
    ).toThrow(/SHAREPOINT_TENANT_ID/);

    const env = parseEnv({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://smart_guide:secret@localhost:5432/smart_guide',
      BETTER_AUTH_SECRET: 'dev-secret-key-at-least-16-chars',
      CORS_ORIGINS: 'http://localhost:8080',
      STORAGE_DRIVER: 'sharepoint',
      SHAREPOINT_TENANT_ID: 'tenant-123',
      SHAREPOINT_CLIENT_ID: 'client-123',
      SHAREPOINT_CLIENT_SECRET: 'secret-123',
      SHAREPOINT_SITE_URL: 'https://acme.sharepoint.com/sites/SmartGuide',
      SHAREPOINT_DRIVE_NAME: 'Documentos',
    });

    const connector = createStorageConnector(env);
    expect(connector).toBeInstanceOf(SharePointStorageConnector);
    expect(connector.driver).toBe('sharepoint');
  });

  it('resolves site/drive, caches OAuth token, uploads small & >4MB chunked files, supports Range streaming, deletes, and retries 429', async () => {
    const calls: Array<{ url: string; method: string; headers: Headers }> = [];
    let tokenFetches = 0;
    let chunkRetries = 0;
    const chunkPutUrls: string[] = [];

    const mockFetch = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      calls.push({ url, method, headers });

      if (url.includes('/oauth2/v2.0/token')) {
        tokenFetches += 1;
        return createJsonResponse({ access_token: 'graph-token-1', expires_in: 3600 });
      }

      if (url === 'https://graph.microsoft.com/v1.0/sites/acme.sharepoint.com:/sites/SmartGuide') {
        return createJsonResponse({ id: 'site-id-1' });
      }

      if (url === 'https://graph.microsoft.com/v1.0/sites/site-id-1/drives') {
        return createJsonResponse({
          value: [
            { id: 'drv-other', name: 'Site Assets' },
            { id: 'drv-docs', name: 'Documentos' },
          ],
        });
      }

      if (url.endsWith(':/content') && method === 'PUT') {
        return createJsonResponse({ id: 'item-small', size: 5, eTag: '"sp-etag-1"' });
      }

      if (url.endsWith(':/createUploadSession') && method === 'POST') {
        return createJsonResponse({
          uploadUrl: 'https://upload.sharepoint.test/session-abc',
        });
      }

      if (url === 'https://upload.sharepoint.test/session-abc' && method === 'PUT') {
        chunkPutUrls.push(headers.get('content-range') ?? '');
        if (chunkPutUrls.length === 1 && chunkRetries === 0) {
          chunkRetries += 1;
          return new Response('rate limited', {
            status: 429,
            headers: { 'Retry-After': '0' },
          });
        }
        const rangeHeader = headers.get('content-range') ?? '';
        const isFinal = rangeHeader.includes('4194303/4194304') || rangeHeader.endsWith('4194304');
        if (rangeHeader.startsWith('bytes 0-')) {
          return createJsonResponse({ expirationDateTime: '2026-12-01T00:00:00Z' }, 202);
        }
        return createJsonResponse({
          id: 'item-large',
          size: isFinal ? 4 * 1024 * 1024 + 1 : 0,
          eTag: '"sp-etag-large"',
        });
      }

      if (url.includes('?$select=id,name,size,eTag,file') && method === 'GET') {
        if (url.includes('missing.png')) {
          return new Response('Not found', { status: 404 });
        }
        return createJsonResponse({
          id: 'item-small',
          size: 5,
          eTag: '"sp-etag-1"',
          file: { mimeType: 'image/png' },
        });
      }

      if (url.endsWith(':/content') && method === 'GET') {
        const range = headers.get('range');
        if (range === 'bytes=999-') {
          return new Response('Range Not Satisfiable', {
            status: 416,
            headers: { 'Content-Range': 'bytes */5' },
          });
        }
        if (range === 'bytes=1-3') {
          return new Response(Buffer.from('ell'), {
            status: 206,
            headers: {
              'Content-Type': 'text/plain',
              'Content-Length': '3',
              'Content-Range': 'bytes 1-3/5',
            },
          });
        }
        return new Response(Buffer.from('hello'), {
          status: 200,
          headers: {
            'Content-Type': 'text/plain',
            'Content-Length': '5',
          },
        });
      }

      if (method === 'DELETE') {
        if (url.includes('missing.png')) {
          return new Response('Not found', { status: 404 });
        }
        return new Response(null, { status: 204 });
      }

      return new Response(`Unhandled mock URL: ${method} ${url}`, { status: 500 });
    }) as unknown as typeof fetch;

    const connector = new SharePointStorageConnector({
      tenantId: 'tenant-123',
      clientId: 'client-123',
      clientSecret: 'secret-123',
      siteUrl: 'https://acme.sharepoint.com/sites/SmartGuide',
      driveName: 'Documentos',
      initialBackoffMs: 1,
      fetchFn: mockFetch,
    });

    await expect(connector.healthcheck()).resolves.toBe(true);

    // Small file upload (<= 4 MB)
    const smallRes = await connector.putObject({
      bucket: 'training-covers',
      key: 't1/cover.png',
      body: Buffer.from('hello'),
      contentType: 'image/png',
    });
    expect(smallRes.etag).toBe('sp-etag-1');
    expect(smallRes.contentLength).toBe(5);

    // Large stream upload (> 4 MB) -> chunked upload session + 429 retry
    const bigBuffer = Buffer.alloc(4 * 1024 * 1024 + 1, 0x41);
    const largeRes = await connector.putObject({
      bucket: 'step-attachments',
      key: 't1/video.mp4',
      body: Readable.from([bigBuffer]),
      contentType: 'video/mp4',
    });
    expect(largeRes.etag).toBe('sp-etag-large');
    expect(chunkRetries).toBe(1);
    expect(chunkPutUrls.length).toBe(3); // 1 retried 429 + 2 successful chunks

    // Head existing & missing
    const headOk = await connector.headObject('training-covers', 't1/cover.png');
    expect(headOk?.contentLength).toBe(5);
    await expect(connector.headObject('training-covers', 'missing.png')).resolves.toBeNull();

    // Full & Range getObjectStream + 416 guard
    const rangeRes = await connector.getObjectStream('step-attachments', 't1/note.txt', {
      start: 1,
      end: 3,
    });
    expect(rangeRes?.statusCode).toBe(206);
    expect(rangeRes?.contentRange).toBe('bytes 1-3/5');

    await expect(
      connector.getObjectStream('step-attachments', 't1/note.txt', { start: 999 }),
    ).rejects.toBeInstanceOf(RangeNotSatisfiableError);

    // Delete batch tolerates 404
    await expect(
      connector.deleteObjects('training-covers', ['t1/cover.png', 'missing.png']),
    ).resolves.toBeUndefined();

    // Path traversal blocked
    await expect(
      connector.getObjectStream('step-attachments', '../secret.txt'),
    ).rejects.toBeInstanceOf(StoragePathError);

    // OAuth token cached across all operations
    expect(tokenFetches).toBe(1);
  });
});
