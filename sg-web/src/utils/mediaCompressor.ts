// ==============================================================================
// Utilitário de Compressão e Validação de Mídias (Media Compressor & Validator)
// Aplica a maior compressão possível nativa para imagens (WebP com Canvas)
// e valida estritamente formatos de imagem e vídeo permitidos no treinamento.
// ==============================================================================

import type { UploadLimits } from '../types/database';

export const ALLOWED_IMAGE_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.bmp',
  '.avif',
  '.heic',
  '.heif',
];

export const ALLOWED_VIDEO_EXTENSIONS = [
  '.mp4',
  '.webm',
  '.mov',
  '.mkv',
  '.m4v',
  '.avi',
  '.ogv',
];

export const ALLOWED_DOCUMENT_EXTENSIONS = [
  '.pdf',
  '.docx',
  '.xlsx',
  '.pptx',
  '.txt',
  '.csv',
];

const ALLOWED_DOCUMENT_MIMES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
];

export interface MediaValidationResult {
  valid: boolean;
  fileType: 'image' | 'video' | 'document' | null;
  error?: string;
}

const DEFAULT_MAX_IMAGE_MB = 10;
const DEFAULT_MAX_VIDEO_MB = 150;
const DEFAULT_MAX_DOC_MB = 25;

/**
 * Validates file byte size against the configured limits for each attachment type.
 */
export function validateMediaSize(
  fileSize: number,
  fileType: 'image' | 'video' | 'document',
  fileName: string,
  limits?: Partial<UploadLimits>,
): string | null {
  if (!Number.isFinite(fileSize) || fileSize <= 0) return null;

  const sizeMB = (fileSize / (1024 * 1024)).toFixed(1);

  if (fileType === 'video') {
    const maxVideoMb = limits?.maxVideoMb ?? DEFAULT_MAX_VIDEO_MB;
    if (fileSize > maxVideoMb * 1024 * 1024) {
      return `O vídeo "${fileName}" possui ${sizeMB} MB. O limite máximo permitido para vídeos é de ${maxVideoMb} MB.`;
    }
    return null;
  }

  if (fileType === 'document') {
    const maxDocumentMb = limits?.maxDocumentMb ?? DEFAULT_MAX_DOC_MB;
    if (fileSize > maxDocumentMb * 1024 * 1024) {
      return `O documento "${fileName}" possui ${sizeMB} MB. O limite máximo permitido é de ${maxDocumentMb} MB.`;
    }
    return null;
  }

  const maxImageMb = limits?.maxImageMb ?? DEFAULT_MAX_IMAGE_MB;
  if (fileSize > maxImageMb * 1024 * 1024) {
    return `A imagem "${fileName}" possui ${sizeMB} MB. O limite máximo permitido é de ${maxImageMb} MB.`;
  }
  return null;
}

/**
 * Valida arquivos permitidos (imagens, vídeos e documentos seguros como PDF/Office/TXT/CSV).
 * Rejeita SVG, HTML, scripts e executáveis.
 */
export function validateMediaFile(
  file: File | Blob,
  fileName: string,
  allowedCategory: 'image' | 'video' | 'any' | 'media_and_docs' = 'any',
  limits?: Partial<UploadLimits>,
): MediaValidationResult {
  const mime = (file.type || '').toLowerCase();
  const lowerName = fileName.toLowerCase();
  const ext =
    lowerName.lastIndexOf('.') !== -1 ? lowerName.substring(lowerName.lastIndexOf('.')) : '';

  if (ext === '.svg' || ext === '.html' || ext === '.htm' || mime.includes('svg') || mime.includes('html')) {
    return {
      valid: false,
      fileType: null,
      error: `O arquivo "${fileName}" não é permitido por motivos de segurança.`,
    };
  }

  const isImageMime = mime.startsWith('image/');
  const isImageExt = ALLOWED_IMAGE_EXTENSIONS.includes(ext);
  const isImage = isImageMime || isImageExt;

  const isVideoMime = mime.startsWith('video/');
  const isVideoExt = ALLOWED_VIDEO_EXTENSIONS.includes(ext);
  const isVideo = isVideoMime || isVideoExt;

  const isDocumentExt = ALLOWED_DOCUMENT_EXTENSIONS.includes(ext);
  const isDocument = isDocumentExt || ALLOWED_DOCUMENT_MIMES.includes(mime);

  let detectedType: 'image' | 'video' | 'document' | null = null;

  if (allowedCategory === 'image') {
    if (!isImage) {
      return {
        valid: false,
        fileType: null,
        error: `O arquivo "${fileName}" não é uma imagem válida. Apenas formatos como JPG, PNG, WEBP ou GIF são aceitos para a capa do treinamento.`,
      };
    }
    detectedType = 'image';
  } else if (allowedCategory === 'video') {
    if (!isVideo) {
      return {
        valid: false,
        fileType: null,
        error: `O arquivo "${fileName}" não é um vídeo válido. Apenas formatos como MP4, WEBM ou MOV são aceitos.`,
      };
    }
    detectedType = 'video';
  } else {
    const allowDocs = allowedCategory === 'media_and_docs';
    if (!isImage && !isVideo && (!allowDocs || !isDocument)) {
      return {
        valid: false,
        fileType: null,
        error: allowDocs
          ? `O arquivo "${fileName}" não é suportado. Formatos aceitos: imagens, vídeos, PDF, DOCX, XLSX, PPTX, TXT e CSV.`
          : `O arquivo "${fileName}" não é suportado. Apenas imagens (JPG, PNG, WEBP) e vídeos (MP4, WEBM, MOV) são permitidos.`,
      };
    }
    detectedType = isImage ? 'image' : isVideo ? 'video' : 'document';
  }

  const sizeError = validateMediaSize(file.size, detectedType, fileName, limits);
  if (sizeError) {
    return {
      valid: false,
      fileType: detectedType,
      error: sizeError,
    };
  }

  return {
    valid: true,
    fileType: detectedType,
  };
}

export interface CompressionResult {
  file: File | Blob;
  fileName: string;
  originalSize: number;
  compressedSize: number;
  ratio: number;
}

/**
 * Comprime uma imagem nativamente no navegador utilizando HTML5 Canvas e formato WebP.
 * Proporciona a maior taxa de compressão possível (normalmente 80% a 95% de redução),
 * sem degradação visual perceptível para o usuário final.
 */
export async function compressImage(
  file: File | Blob,
  fileName: string,
  options?: {
    maxDimension?: number;
    quality?: number;
  }
): Promise<CompressionResult> {
  const maxDimension = options?.maxDimension || 1600;
  const quality = options?.quality !== undefined ? options?.quality : 0.68;
  const originalSize = file.size || 0;

  // Se não estiver em ambiente de navegador com suporte a DOM/Canvas, retorna o original
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { file, fileName, originalSize, compressedSize: originalSize, ratio: 0 };
  }

  const mime = (file.type || '').toLowerCase();
  const lowerName = fileName.toLowerCase();

  // Preserva SVGs e GIFs animados (não rasterizar vetores nem remover frames de animação)
  if (
    mime.includes('svg') ||
    lowerName.endsWith('.svg') ||
    mime.includes('gif') ||
    lowerName.endsWith('.gif')
  ) {
    return { file, fileName, originalSize, compressedSize: originalSize, ratio: 0 };
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    try {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Falha ao decodificar os pixels da imagem'));
        img.src = objectUrl;
      });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }

    let { width, height } = img;
    if (width === 0 || height === 0) {
      return { file, fileName, originalSize, compressedSize: originalSize, ratio: 0 };
    }

    // Redimensionamento proporcional mantendo a proporção original (aspect ratio)
    if (width > maxDimension || height > maxDimension) {
      if (width > height) {
        height = Math.round((height * maxDimension) / width);
        width = maxDimension;
      } else {
        width = Math.round((width * maxDimension) / height);
        height = maxDimension;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { file, fileName, originalSize, compressedSize: originalSize, ratio: 0 };
    }

    // Renderiza com alta qualidade de interpolação
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);

    // Converte para WebP (formato com a maior compressão suportada pelos navegadores)
    const compressedBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(
        (blob) => {
          if (blob && blob.size > 0) {
            resolve(blob);
          } else {
            // Fallback para JPEG com compressão caso o navegador não suporte toBlob em WebP
            canvas.toBlob((jpegBlob) => resolve(jpegBlob), 'image/jpeg', quality);
          }
        },
        'image/webp',
        quality
      );
    });

    if (!compressedBlob || compressedBlob.size === 0) {
      return { file, fileName, originalSize, compressedSize: originalSize, ratio: 0 };
    }

    // Se a compressão ficou maior que o original (ex: ícone minúsculo já ultra otimizado), mantém o original
    if (compressedBlob.size >= originalSize && originalSize > 0) {
      return { file, fileName, originalSize, compressedSize: originalSize, ratio: 0 };
    }

    const isWebp = compressedBlob.type.includes('webp');
    const newExt = isWebp ? '.webp' : '.jpg';
    const baseName = fileName.replace(/\.[^/.]+$/, '');
    const newFileName = `${baseName}${newExt}`;

    let resultFile: File | Blob = compressedBlob;
    if (typeof File !== 'undefined') {
      try {
        resultFile = new File([compressedBlob], newFileName, {
          type: compressedBlob.type,
          lastModified: Date.now(),
        });
      } catch {
        resultFile = compressedBlob;
      }
    }

    const compressedSize = compressedBlob.size;
    const savedBytes = originalSize - compressedSize;
    const ratio = originalSize > 0 ? Math.round((savedBytes / originalSize) * 100) : 0;

    return {
      file: resultFile,
      fileName: newFileName,
      originalSize,
      compressedSize,
      ratio,
    };
  } catch (error) {
    console.warn('[mediaCompressor] Erro ao comprimir imagem, utilizando arquivo original:', error);
    return { file, fileName, originalSize, compressedSize: originalSize, ratio: 0 };
  }
}
