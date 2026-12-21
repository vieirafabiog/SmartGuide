import { randomUUID } from 'node:crypto';
import { basename, extname } from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import type { AttachmentType } from '../db/schema/index.js';

export interface ValidatedMediaFile {
  fileType: AttachmentType;
  mimeType: string;
  extension: string;
  sanitizedFileName: string;
  sizeBytes: number;
}

export interface MediaValidationLimits {
  maxImageBytes: number;
  maxVideoBytes: number;
  maxDocumentBytes?: number;
}

export interface MediaValidationOptions {
  allowDocuments?: boolean;
  allowVideos?: boolean;
}

export class MediaValidationError extends Error {
  readonly errorCode: string;
  readonly statusCode: number;

  constructor(errorCode: string, message: string, statusCode = 400) {
    super(message);
    this.name = 'MediaValidationError';
    this.errorCode = errorCode;
    this.statusCode = statusCode;
  }
}

interface AllowedFormatSpec {
  readonly kind: AttachmentType;
  readonly allowedMimes: readonly string[];
  readonly isPlainText?: boolean;
}

const ALLOWED_EXTENSION_SPECS: Record<string, AllowedFormatSpec> = {
  jpg: { kind: 'image', allowedMimes: ['image/jpeg'] },
  jpeg: { kind: 'image', allowedMimes: ['image/jpeg'] },
  png: { kind: 'image', allowedMimes: ['image/png'] },
  webp: { kind: 'image', allowedMimes: ['image/webp'] },
  gif: { kind: 'image', allowedMimes: ['image/gif'] },
  avif: { kind: 'image', allowedMimes: ['image/avif'] },
  mp4: { kind: 'video', allowedMimes: ['video/mp4'] },
  webm: { kind: 'video', allowedMimes: ['video/webm'] },
  mov: { kind: 'video', allowedMimes: ['video/quicktime'] },
  mkv: { kind: 'video', allowedMimes: ['video/x-matroska', 'video/matroska'] },
  pdf: { kind: 'document', allowedMimes: ['application/pdf'] },
  docx: {
    kind: 'document',
    allowedMimes: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/zip',
    ],
  },
  xlsx: {
    kind: 'document',
    allowedMimes: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/zip',
    ],
  },
  pptx: {
    kind: 'document',
    allowedMimes: [
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/zip',
    ],
  },
  txt: { kind: 'document', allowedMimes: ['text/plain'], isPlainText: true },
  csv: { kind: 'document', allowedMimes: ['text/csv'], isPlainText: true },
};

const TEXT_SIGNATURE_PREFIXES = [
  '<svg',
  '<?xml',
  '<!doctype',
  '<html',
  '<script',
  '<?php',
  '<%',
];

const OOXML_MARKERS: Record<string, string> = {
  docx: 'word/',
  xlsx: 'xl/',
  pptx: 'ppt/',
};

function isSafePlainTextBuffer(buffer: Buffer): boolean {
  for (let i = 0; i < buffer.length; i += 1) {
    const byte = buffer[i]!;
    if (byte === 0) return false;
    // Reject non-whitespace C0 control characters
    if (byte < 0x20 && byte !== 0x09 && byte !== 0x0a && byte !== 0x0d) {
      return false;
    }
  }
  const textSample = buffer.subarray(0, 4096).toString('utf8').toLowerCase();
  if (
    textSample.includes('<script') ||
    textSample.includes('<svg') ||
    textSample.includes('<!doctype html') ||
    textSample.includes('<html')
  ) {
    return false;
  }
  return true;
}

export function sanitizeFileName(rawFileName: string): string {
  const base = basename(rawFileName || 'file')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^\.+/, '');
  return base.length > 0 ? base.slice(0, 120) : 'upload.bin';
}

export function buildStorageKey(prefix: string, safeFileName: string): string {
  const cleanPrefix = prefix.replace(/^\/+|\/+$/g, '');
  return `${cleanPrefix}/${randomUUID()}-${safeFileName}`;
}

/**
 * Validates an uploaded file buffer strictly using actual magic bytes (`file-type`),
 * extension allowlist, anti-SVG/HTML/executable checks, and size limits.
 */
export async function validateMediaBuffer(
  buffer: Buffer,
  originalFileName: string,
  limits: MediaValidationLimits,
  options?: MediaValidationOptions,
): Promise<ValidatedMediaFile> {
  if (!buffer || buffer.length === 0) {
    throw new MediaValidationError('EMPTY_FILE', 'Uploaded file is empty');
  }

  const sanitizedFileName = sanitizeFileName(originalFileName);
  const rawExt = extname(sanitizedFileName).toLowerCase().replace('.', '');

  if (rawExt === 'svg') {
    throw new MediaValidationError(
      'SVG_FORBIDDEN',
      'SVG files are forbidden for security reasons',
      415,
    );
  }

  const spec = ALLOWED_EXTENSION_SPECS[rawExt];
  if (!spec) {
    throw new MediaValidationError(
      'UNSUPPORTED_FILE_EXTENSION',
      `File extension ".${rawExt || 'none'}" is not allowed`,
      415,
    );
  }

  if (
    (spec.kind === 'document' && options?.allowDocuments === false) ||
    (spec.kind === 'video' && options?.allowVideos === false)
  ) {
    throw new MediaValidationError(
      'UNSUPPORTED_FILE_TYPE_FOR_BUCKET',
      'Only image files are allowed for this upload target',
      415,
    );
  }

  // Defense-in-depth: reject text-based XML/SVG/HTML/script payloads even if renamed
  const headText = buffer.subarray(0, 256).toString('utf8').trimStart().toLowerCase();
  if (TEXT_SIGNATURE_PREFIXES.some((prefix) => headText.startsWith(prefix))) {
    throw new MediaValidationError(
      'SVG_OR_HTML_FORBIDDEN',
      'SVG, XML, HTML, and script payloads are forbidden',
      415,
    );
  }

  const maxDocumentBytes = limits.maxDocumentBytes ?? 25 * 1024 * 1024;
  const maxBytes =
    spec.kind === 'image'
      ? limits.maxImageBytes
      : spec.kind === 'video'
        ? limits.maxVideoBytes
        : maxDocumentBytes;

  if (spec.isPlainText) {
    const detectedBinary = await fileTypeFromBuffer(buffer);
    if (detectedBinary || !isSafePlainTextBuffer(buffer)) {
      throw new MediaValidationError(
        'INVALID_TEXT_DOCUMENT',
        `File content does not match plain text ".${rawExt}" or contains unsafe markup`,
        415,
      );
    }

    if (buffer.length > maxBytes) {
      throw new MediaValidationError(
        'FILE_TOO_LARGE',
        `File size exceeds maximum allowed limit (${maxBytes} bytes)`,
        413,
      );
    }

    return {
      fileType: spec.kind,
      mimeType: spec.allowedMimes[0]!,
      extension: rawExt,
      sanitizedFileName,
      sizeBytes: buffer.length,
    };
  }

  const detected = await fileTypeFromBuffer(buffer);
  if (!detected) {
    throw new MediaValidationError(
      'INVALID_FILE_SIGNATURE',
      'Unable to verify file magic bytes',
      415,
    );
  }

  if (!spec.allowedMimes.includes(detected.mime)) {
    throw new MediaValidationError(
      'MIME_EXTENSION_MISMATCH',
      `File content (${detected.mime}) does not match extension ".${rawExt}"`,
      415,
    );
  }

  const ooxmlMarker = OOXML_MARKERS[rawExt];
  if (ooxmlMarker && detected.mime === 'application/zip') {
    const binaryText = buffer.toString('latin1');
    if (!binaryText.includes(ooxmlMarker) && !binaryText.includes('[Content_Types].xml')) {
      throw new MediaValidationError(
        'MIME_EXTENSION_MISMATCH',
        `ZIP container does not appear to be a valid .${rawExt} Office document`,
        415,
      );
    }
  }

  if (buffer.length > maxBytes) {
    throw new MediaValidationError(
      'FILE_TOO_LARGE',
      `File size exceeds maximum allowed limit (${maxBytes} bytes)`,
      413,
    );
  }

  const resolvedMime =
    ooxmlMarker && detected.mime === 'application/zip' ? spec.allowedMimes[0]! : detected.mime;

  return {
    fileType: spec.kind,
    mimeType: resolvedMime,
    extension: ooxmlMarker ? rawExt : detected.ext,
    sanitizedFileName,
    sizeBytes: buffer.length,
  };
}

