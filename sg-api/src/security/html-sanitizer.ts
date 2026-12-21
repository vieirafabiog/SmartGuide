import sanitizeHtml from 'sanitize-html';

export const ALLOWED_RICH_TEXT_TAGS: readonly string[] = [
  'p',
  'div',
  'br',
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
  'hr',
  'a',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
];

const SAFE_COLOR_PATTERNS = [
  /^#[0-9a-fA-F]{3,6}$/,
  /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/,
  /^rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(0|1|0?\.\d+)\s*\)$/,
];

const SAFE_ALIGN_PATTERNS = [/^(left|center|right|justify)$/];
const SAFE_LENGTH_PATTERNS = [/^\d{1,3}(\.\d+)?(px|pt|em|rem|%)$/];
const SAFE_FONT_SIZE_PATTERNS = [/^([89]|[1-6]\d)(\.\d+)?(px|pt)$/];
const SAFE_LINE_HEIGHT_PATTERNS = [/^(1(\.\d{1,2})?|2(\.\d{1,2})?|\d{2}px)$/];
const SAFE_FONT_FAMILY_PATTERNS = [
  /^[a-zA-Z0-9\s,"'-]{2,80}$/,
];

function isSafeLinkHref(href: string): boolean {
  const trimmed = href.trim();
  if (/^#step-[a-zA-Z0-9-]+$/i.test(trimmed)) return true;
  if (/^https?:\/\/[^\s"'<>]+$/i.test(trimmed)) return true;
  return false;
}

function mapFontSizeTag(size: string): string | undefined {
  const map: Record<string, string> = {
    '1': '11px',
    '2': '13px',
    '3': '15px',
    '4': '18px',
    '5': '22px',
    '6': '28px',
    '7': '36px',
  };
  return map[size];
}

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [...ALLOWED_RICH_TEXT_TAGS],
  allowedAttributes: {
    a: ['href', 'target', 'rel', 'data-step-id'],
    div: ['style', 'data-callout', 'data-video-embed'],
    p: ['style'],
    h1: ['style'],
    h2: ['style'],
    h3: ['style'],
    h4: ['style'],
    span: ['style'],
    mark: ['style'],
    ul: ['style', 'data-checklist'],
    ol: ['style'],
    li: ['style', 'data-checked'],
    td: ['style', 'colspan', 'rowspan'],
    th: ['style', 'colspan', 'rowspan'],
    blockquote: ['style'],
    table: ['style'],
  },
  allowedStyles: {
    '*': {
      color: SAFE_COLOR_PATTERNS,
      'background-color': SAFE_COLOR_PATTERNS,
      'text-align': SAFE_ALIGN_PATTERNS,
      'padding-left': SAFE_LENGTH_PATTERNS,
      'font-size': SAFE_FONT_SIZE_PATTERNS,
      'font-family': SAFE_FONT_FAMILY_PATTERNS,
      'line-height': SAFE_LINE_HEIGHT_PATTERNS,
      'border-left-color': SAFE_COLOR_PATTERNS,
    },
  },
  allowedSchemes: ['http', 'https'],
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  transformTags: {
    div: (_tagName, attribs): sanitizeHtml.Tag => {
      if (attribs['data-callout'] || attribs['data-video-embed']) {
        const next: Record<string, string> = {};
        if (attribs['data-callout'] && /^(info|warning|success|danger)$/.test(attribs['data-callout'])) {
          next['data-callout'] = attribs['data-callout'];
        }
        if (attribs['data-video-embed'] && /^https?:\/\/(www\.)?(youtube\.com|youtu\.be|vimeo\.com)\//i.test(attribs['data-video-embed'])) {
          next['data-video-embed'] = attribs['data-video-embed'];
        }
        if (attribs.style) next.style = attribs.style;
        return { tagName: 'div', attribs: next };
      }
      return { tagName: 'p', attribs: attribs.style ? { style: attribs.style } : {} };
    },
    font: (_tagName, attribs): sanitizeHtml.Tag => {
      const resultAttribs: Record<string, string> = {};
      const styleParts: string[] = [];
      if (attribs.color && SAFE_COLOR_PATTERNS.some((re) => re.test(attribs.color!))) {
        styleParts.push(`color:${attribs.color}`);
      }
      if (attribs.size) {
        const mapped = mapFontSizeTag(attribs.size);
        if (mapped) styleParts.push(`font-size:${mapped}`);
      }
      if (attribs.face && SAFE_FONT_FAMILY_PATTERNS.some((re) => re.test(attribs.face!))) {
        styleParts.push(`font-family:${attribs.face}`);
      }
      if (styleParts.length > 0) {
        resultAttribs.style = styleParts.join(';');
      }
      return {
        tagName: 'span',
        attribs: resultAttribs,
      };
    },
    a: (_tagName, attribs): sanitizeHtml.Tag => {
      const rawStepId = attribs['data-step-id']?.trim();
      const rawHref = (attribs.href || (rawStepId ? `#step-${rawStepId}` : '')).trim();
      if (!isSafeLinkHref(rawHref)) {
        return { tagName: 'unsafe-link', attribs: {} };
      }
      if (rawHref.toLowerCase().startsWith('#step-')) {
        const stepId = rawHref.slice('#step-'.length);
        return {
          tagName: 'a',
          attribs: {
            href: `#step-${stepId}`,
            'data-step-id': stepId,
          },
        };
      }
      return {
        tagName: 'a',
        attribs: {
          href: rawHref,
          target: '_blank',
          rel: 'noopener noreferrer',
        },
      };
    },
  },
};

/**
 * Sanitizes rich-text HTML against stored XSS using a strict tag allowlist,
 * safe typography/color/alignment styles, callouts, checklists, and safe links.
 */
export function sanitizeRichTextHtml(dirtyHtml: string): string {
  if (!dirtyHtml) return '';
  return sanitizeHtml(dirtyHtml, SANITIZE_OPTIONS).trim();
}
