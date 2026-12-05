import type { StepAttachment } from '../types/database';

export const INLINE_MEDIA_TOKEN_REGEX = /\{\{\s*(image|img|video|media|midia)\s*([0-9]+)\s*\}\}/gi;

export interface InlineMediaCatalogEntry {
  attachment: StepAttachment;
  token: string;
}

/**
 * Builds deterministic inline placeholder tokens (`{{ image1 }}`, `{{ video1 }}`)
 * for visual attachments belonging to a step.
 */
export function buildInlineMediaCatalog(
  attachments: readonly StepAttachment[],
): InlineMediaCatalogEntry[] {
  const ordered = [...attachments].sort((a, b) => (a.att_order ?? 0) - (b.att_order ?? 0));
  let imageCounter = 0;
  let videoCounter = 0;
  const entries: InlineMediaCatalogEntry[] = [];

  for (const att of ordered) {
    if (att.file_type === 'image') {
      imageCounter += 1;
      entries.push({ attachment: att, token: `{{ image${imageCounter} }}` });
    } else if (att.file_type === 'video') {
      videoCounter += 1;
      entries.push({ attachment: att, token: `{{ video${videoCounter} }}` });
    }
  }

  return entries;
}

/**
 * Resolves a human-readable placeholder (`image1`, `video1`, `media1`, `midia1`)
 * to its matching visual attachment in the step.
 */
export function resolveInlineMediaToken(
  kind: string,
  oneBasedIndex: number,
  attachments: readonly StepAttachment[],
): StepAttachment | null {
  if (!Number.isInteger(oneBasedIndex) || oneBasedIndex < 1) return null;
  const ordered = [...attachments].sort((a, b) => (a.att_order ?? 0) - (b.att_order ?? 0));
  const normalizedKind = kind.toLowerCase();

  if (normalizedKind === 'image' || normalizedKind === 'img') {
    const images = ordered.filter((a) => a.file_type === 'image');
    return images[oneBasedIndex - 1] ?? null;
  }

  if (normalizedKind === 'video') {
    const videos = ordered.filter((a) => a.file_type === 'video');
    return videos[oneBasedIndex - 1] ?? null;
  }

  const visuals = ordered.filter((a) => a.file_type === 'image' || a.file_type === 'video');
  return visuals[oneBasedIndex - 1] ?? null;
}

/**
 * Returns the set of attachment IDs explicitly embedded inline inside rich-text content.
 */
export function findReferencedInlineMediaIds(
  content: string | null | undefined,
  attachments: readonly StepAttachment[],
): Set<string> {
  const referenced = new Set<string>();
  if (!content || attachments.length === 0) return referenced;

  const regex = new RegExp(INLINE_MEDIA_TOKEN_REGEX.source, 'gi');
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    const kind = match[1] || '';
    const idx = Number(match[2]);
    const resolved = resolveInlineMediaToken(kind, idx, attachments);
    if (resolved) {
      referenced.add(resolved.id);
    }
  }
  return referenced;
}
