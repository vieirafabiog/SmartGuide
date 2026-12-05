const ALLOWED_TAGS = new Set([
  'p',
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
  'span',
  'mark',
  'h1',
  'h2',
  'h3',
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
  'h1',
  'h2',
  'h3',
  'span',
  'mark',
  'li',
  'td',
  'th',
  'blockquote',
]);

const VOID_TAGS = new Set(['br', 'hr']);

const DANGEROUS_BLOCK_REGEX =
  /<\s*(script|style|iframe|object|embed|svg|math|noscript|template)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;

const DANGEROUS_SELF_CLOSING_REGEX =
  /<\s*(script|style|iframe|object|embed|svg|math|noscript|template)\b[^>]*\/?\s*>/gi;

const COMMENT_REGEX = /<!--[\s\S]*?-->/g;

const TAG_REGEX = /<\s*(\/?)\s*([a-zA-Z0-9-]+)((?:\s+[^>]*)?)\s*(\/?)\s*>/g;

const SAFE_COLOR_RE = /^(#[0-9a-fA-F]{3,6}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/;
const SAFE_ALIGN_RE = /^(left|center|right|justify)$/i;
const SAFE_PADDING_RE = /^\d{1,3}px$/i;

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

    if ((prop === 'color' || prop === 'background-color') && SAFE_COLOR_RE.test(val)) {
      safeParts.push(`${prop}:${val}`);
    } else if (prop === 'text-align' && SAFE_ALIGN_RE.test(val)) {
      safeParts.push(`text-align:${val.toLowerCase()}`);
    } else if (prop === 'padding-left' && SAFE_PADDING_RE.test(val)) {
      safeParts.push(`padding-left:${val.toLowerCase()}`);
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

/**
 * Sanitizes rich-text HTML using a strict tag allowlist, safe color/align styles,
 * tables, blockquotes/code, and safe http(s) or internal `#step-<id>` links.
 */
export function sanitizeRichTextHtml(dirtyHtml: string): string {
  if (!dirtyHtml) return '';

  let cleaned = dirtyHtml
    .replace(COMMENT_REGEX, '')
    .replace(DANGEROUS_BLOCK_REGEX, '')
    .replace(DANGEROUS_SELF_CLOSING_REGEX, '')
    .replace(/<\s*div(?:\s[^>]*)?\s*>/gi, '<p>')
    .replace(/<\s*\/\s*div\s*>/gi, '</p>');

  cleaned = cleaned.replace(
    TAG_REGEX,
    (_match, closingSlash: string, rawTagName: string, rawAttrs: string) => {
      const tag = rawTagName.toLowerCase();
      const isClosing = closingSlash === '/';

      if (tag === 'font') {
        if (isClosing) return '</span>';
        const color = readAttribute(rawAttrs, 'color');
        if (color && SAFE_COLOR_RE.test(color)) {
          return `<span style="color:${escapeAttr(color)}">`;
        }
        return '<span>';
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

      if (tag === 'a') {
        const stepId = readAttribute(rawAttrs, 'data-step-id');
        const rawHref = readAttribute(rawAttrs, 'href') || (stepId ? `#step-${stepId}` : '');
        if (/^#step-[a-zA-Z0-9-]+$/i.test(rawHref)) {
          const cleanId = rawHref.slice('#step-'.length);
          return `<a href="#step-${escapeAttr(cleanId)}" data-step-id="${escapeAttr(cleanId)}">`;
        }
        if (/^https?:\/\/[^\s"'<>]+$/i.test(rawHref)) {
          return `<a href="${escapeAttr(rawHref)}" target="_blank" rel="noopener noreferrer">`;
        }
        return '';
      }

      if (STYLE_TAGS.has(tag)) {
        const safeStyle = sanitizeSafeStyle(readAttribute(rawAttrs, 'style'));
        if (safeStyle) {
          return `<${tag} style="${escapeAttr(safeStyle)}">`;
        }
      }

      return `<${tag}>`;
    },
  );

  return cleaned.trim();
}

/**
 * Strips all HTML tags and normalizes whitespace for plain-text previews.
 */
export function stripHtmlToPlainText(html: string): string {
  if (!html) return '';
  return sanitizeRichTextHtml(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|h1|h2|h3|li|tr|blockquote|pre)>/gi, '\n')
    .replace(/<\/(td|th)>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
