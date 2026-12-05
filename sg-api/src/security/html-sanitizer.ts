import sanitizeHtml from 'sanitize-html';

export const ALLOWED_RICH_TEXT_TAGS: readonly string[] = [
  'p',
  'br',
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
];

const SAFE_ALIGN_PATTERNS = [/^(left|center|right|justify)$/];
const SAFE_PADDING_PATTERNS = [/^\d{1,3}px$/];

function isSafeLinkHref(href: string): boolean {
  const trimmed = href.trim();
  if (/^#step-[a-zA-Z0-9-]+$/i.test(trimmed)) return true;
  if (/^https?:\/\/[^\s"'<>]+$/i.test(trimmed)) return true;
  return false;
}

function mapFontSizeToPx(size: string): string | undefined {
  switch (size) {
    case '1':
    case '2':
      return '#1E293B';
    default:
      return undefined;
  }
}

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [...ALLOWED_RICH_TEXT_TAGS],
  allowedAttributes: {
    a: ['href', 'target', 'rel', 'data-step-id'],
    p: ['style'],
    h1: ['style'],
    h2: ['style'],
    h3: ['style'],
    span: ['style'],
    mark: ['style'],
    li: ['style'],
    td: ['style'],
    th: ['style'],
    blockquote: ['style'],
  },
  allowedStyles: {
    '*': {
      color: SAFE_COLOR_PATTERNS,
      'background-color': SAFE_COLOR_PATTERNS,
      'text-align': SAFE_ALIGN_PATTERNS,
      'padding-left': SAFE_PADDING_PATTERNS,
    },
  },
  allowedSchemes: ['http', 'https'],
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  transformTags: {
    div: 'p',
    font: (_tagName, attribs): sanitizeHtml.Tag => {
      const resultAttribs: Record<string, string> = {};
      const styleParts: string[] = [];
      if (attribs.color && SAFE_COLOR_PATTERNS.some((re) => re.test(attribs.color!))) {
        styleParts.push(`color:${attribs.color}`);
      } else if (attribs.size) {
        const mapped = mapFontSizeToPx(attribs.size);
        if (mapped) styleParts.push(`color:${mapped}`);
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
 * safe color/alignment styles, and safe http(s) or internal `#step-<id>` links.
 */
export function sanitizeRichTextHtml(dirtyHtml: string): string {
  if (!dirtyHtml) return '';
  return sanitizeHtml(dirtyHtml, SANITIZE_OPTIONS).trim();
}
