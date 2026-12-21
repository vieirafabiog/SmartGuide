const ALLOWED_TAGS = new Set([
  'p',
  'div',
  'br',
  'hr',
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'strike',
  'del',
  'sub',
  'sup',
  'span',
  'mark',
  'h1',
  'h2',
  'h3',
  'h4',
  'ul',
  'ol',
  'li',
  'blockquote',
  'pre',
  'code',
  'a',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
]);

const STYLE_TAGS = new Set([
  'p',
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'span',
  'mark',
  'ul',
  'ol',
  'li',
  'td',
  'th',
  'blockquote',
  'table',
]);

const VOID_TAGS = new Set(['br', 'hr']);

const DANGEROUS_BLOCK_REGEX =
  /<\s*(script|style|iframe|object|embed|svg|math|noscript|template)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;

const DANGEROUS_SELF_CLOSING_REGEX =
  /<\s*(script|style|iframe|object|embed|svg|math|noscript|template)\b[^>]*\/?\s*>/gi;

const COMMENT_REGEX = /<!--[\s\S]*?-->/g;

const TAG_REGEX = /<\s*(\/?)\s*([a-zA-Z0-9-]+)((?:\s+[^>]*)?)\s*(\/?)\s*>/g;

const SAFE_COLOR_RE =
  /^(#[0-9a-fA-F]{3,6}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(0|1|0?\.\d+)\s*\))$/;
const SAFE_ALIGN_RE = /^(left|center|right|justify)$/i;
const SAFE_LENGTH_RE = /^\d{1,3}(\.\d+)?(px|pt|em|rem|%)$/i;
const SAFE_FONT_SIZE_RE = /^([89]|[1-6]\d)(\.\d+)?(px|pt)$/i;
const SAFE_FONT_FAMILY_RE = /^[a-zA-Z0-9\s,"'-]{2,80}$/;
const SAFE_LINE_HEIGHT_RE = /^(1(\.\d{1,2})?|2(\.\d{1,2})?|\d{2}px)$/i;

function readAttribute(rawAttrs: string, name: string): string | null {
  if (!rawAttrs) return null;
  const regex = new RegExp(
    `(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`,
    'i',
  );
  const match = regex.exec(rawAttrs);
  if (!match) return null;
  return (match[1] ?? match[2] ?? match[3] ?? '').trim();
}

function sanitizeSafeStyle(rawStyle: string | null): string {
  if (!rawStyle) return '';
  const safeParts: string[] = [];
  for (const declaration of rawStyle.split(';')) {
    const colonIdx = declaration.indexOf(':');
    if (colonIdx === -1) continue;
    const prop = declaration.slice(0, colonIdx).trim().toLowerCase();
    const val = declaration.slice(colonIdx + 1).trim();
    if (!val || /url\s*\(|expression\s*\(|javascript:/i.test(val)) continue;

    if ((prop === 'color' || prop === 'background-color' || prop === 'border-left-color') && SAFE_COLOR_RE.test(val)) {
      safeParts.push(`${prop}:${val}`);
    } else if (prop === 'text-align' && SAFE_ALIGN_RE.test(val)) {
      safeParts.push(`text-align:${val.toLowerCase()}`);
    } else if (prop === 'padding-left' && SAFE_LENGTH_RE.test(val)) {
      safeParts.push(`padding-left:${val.toLowerCase()}`);
    } else if (prop === 'font-size' && SAFE_FONT_SIZE_RE.test(val)) {
      safeParts.push(`font-size:${val.toLowerCase()}`);
    } else if (prop === 'font-family' && SAFE_FONT_FAMILY_RE.test(val)) {
      safeParts.push(`font-family:${val}`);
    } else if (prop === 'line-height' && SAFE_LINE_HEIGHT_RE.test(val)) {
      safeParts.push(`line-height:${val.toLowerCase()}`);
    }
  }
  return safeParts.join(';');
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function mapFontSizeTag(size: string): string | null {
  const map: Record<string, string> = {
    '1': '11px',
    '2': '13px',
    '3': '15px',
    '4': '18px',
    '5': '22px',
    '6': '28px',
    '7': '34px',
  };
  return map[size] ?? null;
}

/**
 * Sanitizes rich-text HTML using a strict tag allowlist, safe typography/color/alignment
 * styles, callouts, checklists, tables, blockquotes/code, and safe links.
 */
export function sanitizeRichTextHtml(dirtyHtml: string): string {
  if (!dirtyHtml) return '';

  let cleaned = dirtyHtml
    .replace(COMMENT_REGEX, '')
    .replace(DANGEROUS_BLOCK_REGEX, '')
    .replace(DANGEROUS_SELF_CLOSING_REGEX, '');

  cleaned = cleaned.replace(
    TAG_REGEX,
    (_match, closingSlash: string, rawTagName: string, rawAttrs: string) => {
      const tag = rawTagName.toLowerCase();
      const isClosing = closingSlash === '/';

      if (tag === 'font') {
        if (isClosing) return '</span>';
        const parts: string[] = [];
        const color = readAttribute(rawAttrs, 'color');
        const size = readAttribute(rawAttrs, 'size');
        const face = readAttribute(rawAttrs, 'face');
        if (color && SAFE_COLOR_RE.test(color)) parts.push(`color:${color}`);
        if (size) {
          const px = mapFontSizeTag(size);
          if (px) parts.push(`font-size:${px}`);
        }
        if (face && SAFE_FONT_FAMILY_RE.test(face)) parts.push(`font-family:${face}`);
        return parts.length > 0 ? `<span style="${escapeAttr(parts.join(';'))}">` : '<span>';
      }

      if (!ALLOWED_TAGS.has(tag)) {
        return '';
      }

      if (VOID_TAGS.has(tag)) {
        return isClosing ? '' : `<${tag}>`;
      }

      if (isClosing) {
        return `</${tag}>`;
      }

      if (tag === 'div') {
        const callout = readAttribute(rawAttrs, 'data-callout');
        const videoEmbed = readAttribute(rawAttrs, 'data-video-embed');
        const safeStyle = sanitizeSafeStyle(readAttribute(rawAttrs, 'style'));
        const attrList: string[] = [];
        if (callout && /^(info|warning|success|danger)$/.test(callout)) {
          attrList.push(`data-callout="${callout}"`);
        }
        if (videoEmbed && /^https?:\/\/(www\.)?(youtube\.com|youtu\.be|vimeo\.com)\//i.test(videoEmbed)) {
          attrList.push(`data-video-embed="${escapeAttr(videoEmbed)}"`);
        }
        if (safeStyle) attrList.push(`style="${escapeAttr(safeStyle)}"`);
        if (attrList.length > 0) {
          return `<div ${attrList.join(' ')}>`;
        }
        return '<p>';
      }

      if (tag === 'a') {
        const rawStepId = readAttribute(rawAttrs, 'data-step-id');
        const rawHref = readAttribute(rawAttrs, 'href') || (rawStepId ? `#step-${rawStepId}` : '');
        if (!rawHref) return '';
        if (/^#step-[a-zA-Z0-9-]+$/i.test(rawHref)) {
          const stepId = rawHref.slice('#step-'.length);
          return `<a href="#step-${escapeAttr(stepId)}" data-step-id="${escapeAttr(stepId)}">`;
        }
        if (/^https?:\/\/[^\s"'<>]+$/i.test(rawHref)) {
          return `<a href="${escapeAttr(rawHref)}" target="_blank" rel="noopener noreferrer">`;
        }
        return '';
      }

      if (STYLE_TAGS.has(tag)) {
        const attrList: string[] = [];
        const safeStyle = sanitizeSafeStyle(readAttribute(rawAttrs, 'style'));
        if (safeStyle) attrList.push(`style="${escapeAttr(safeStyle)}"`);
        if (tag === 'ul') {
          const cl = readAttribute(rawAttrs, 'data-checklist');
          if (cl === 'true') attrList.push('data-checklist="true"');
        }
        if (tag === 'li') {
          const chk = readAttribute(rawAttrs, 'data-checked');
          if (chk === 'true' || chk === 'false') attrList.push(`data-checked="${chk}"`);
        }
        return attrList.length > 0 ? `<${tag} ${attrList.join(' ')}>` : `<${tag}>`;
      }

      return `<${tag}>`;
    },
  );

  // Close orphan </div> tags that were converted to <p>
  let openDivs = 0;
  cleaned = cleaned.replace(/<\s*(\/?)\s*div\b([^>]*)>/gi, (m, slash: string) => {
    if (!slash) {
      openDivs += 1;
      return m;
    }
    if (openDivs > 0) {
      openDivs -= 1;
      return '</div>';
    }
    return '</p>';
  });

  return cleaned.trim();
}
