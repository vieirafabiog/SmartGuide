import { sanitizeRichTextHtml } from './htmlSanitizer';
import { INLINE_MEDIA_TOKEN_REGEX, normalizeInlineMediaPlaceholders } from './inlineMedia';

export type HeadingLevel = 'h1' | 'h2' | 'h3' | 'h4';
export type TextAlign = 'left' | 'center' | 'right' | 'justify';
export type CalloutTone = 'info' | 'warning' | 'success' | 'danger';

export interface RichTextSpan {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  code: boolean;
  sub?: boolean;
  sup?: boolean;
  fontSize?: number;
  fontFamily?: string;
  color?: string;
  backgroundColor?: string;
  linkHref?: string;
  stepId?: string;
}

export interface TableCellBlock {
  isHeader: boolean;
  align?: TextAlign;
  spans: RichTextSpan[];
}

export type RichTextBlock =
  | {
      kind: 'heading';
      level: HeadingLevel;
      align?: TextAlign;
      spans: RichTextSpan[];
    }
  | {
      kind: 'paragraph';
      align?: TextAlign;
      indent?: number;
      spans: RichTextSpan[];
    }
  | {
      kind: 'listItem';
      ordered: boolean;
      checklist?: boolean;
      checked?: boolean;
      index: number;
      depth: number;
      align?: TextAlign;
      spans: RichTextSpan[];
    }
  | {
      kind: 'blockquote';
      spans: RichTextSpan[];
    }
  | {
      kind: 'callout';
      tone: CalloutTone;
      spans: RichTextSpan[];
    }
  | {
      kind: 'videoEmbed';
      url: string;
    }
  | {
      kind: 'codeBlock';
      code: string;
    }
  | {
      kind: 'hr';
    }
  | {
      kind: 'table';
      rows: TableCellBlock[][];
    }
  | {
      kind: 'inlineMedia';
      mediaKind: string;
      index: number;
    };

interface InlineStyleEntry {
  tag: string;
  color?: string;
  backgroundColor?: string;
  fontSize?: number;
  fontFamily?: string;
  linkHref?: string;
  stepId?: string;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function parseTagAttributes(rawTag: string): {
  tagName: string;
  isClosing: boolean;
  color?: string;
  backgroundColor?: string;
  fontSize?: number;
  fontFamily?: string;
  textAlign?: TextAlign;
  paddingLeftPx?: number;
  href?: string;
  stepId?: string;
  callout?: CalloutTone;
  videoEmbed?: string;
  checklist?: boolean;
  checked?: boolean;
} {
  const match = /^<\s*(\/?)\s*([a-z0-9]+)([\s\S]*?)>$/i.exec(rawTag);
  if (!match || !match[2]) {
    return { tagName: '', isClosing: false };
  }
  const isClosing = match[1] === '/';
  const tagName = match[2].toLowerCase();
  const attrs = match[3] || '';

  let color: string | undefined;
  let backgroundColor: string | undefined;
  let fontSize: number | undefined;
  let fontFamily: string | undefined;
  let textAlign: TextAlign | undefined;
  let paddingLeftPx: number | undefined;
  let href: string | undefined;
  let stepId: string | undefined;
  let callout: CalloutTone | undefined;
  let videoEmbed: string | undefined;
  let checklist: boolean | undefined;
  let checked: boolean | undefined;

  const styleMatch = /style\s*=\s*"([^"]*)"/i.exec(attrs);
  if (styleMatch?.[1]) {
    for (const part of styleMatch[1].split(';')) {
      const idx = part.indexOf(':');
      if (idx === -1) continue;
      const prop = part.slice(0, idx).trim().toLowerCase();
      const val = part.slice(idx + 1).trim();
      if (prop === 'color') color = val;
      else if (prop === 'background-color') backgroundColor = val;
      else if (prop === 'font-size') {
        const px = parseFloat(val);
        if (!Number.isNaN(px) && px >= 8 && px <= 64) fontSize = px;
      } else if (prop === 'font-family') {
        fontFamily = val.replace(/^["']|["']$/g, '');
      } else if (prop === 'text-align' && /^(left|center|right|justify)$/i.test(val)) {
        textAlign = val.toLowerCase() as TextAlign;
      } else if (prop === 'padding-left') {
        const px = parseInt(val, 10);
        if (!Number.isNaN(px) && px >= 0) paddingLeftPx = px;
      }
    }
  }

  const hrefMatch = /href\s*=\s*"([^"]*)"/i.exec(attrs);
  if (hrefMatch?.[1]) href = decodeHtmlEntities(hrefMatch[1]);

  const stepMatch = /data-step-id\s*=\s*"([^"]*)"/i.exec(attrs);
  if (stepMatch?.[1]) stepId = decodeHtmlEntities(stepMatch[1]);

  const calloutMatch = /data-callout\s*=\s*"(info|warning|success|danger)"/i.exec(attrs);
  if (calloutMatch?.[1]) callout = calloutMatch[1].toLowerCase() as CalloutTone;

  const videoMatch = /data-video-embed\s*=\s*"([^"]*)"/i.exec(attrs);
  if (videoMatch?.[1]) videoEmbed = decodeHtmlEntities(videoMatch[1]);

  if (/data-checklist\s*=\s*"true"/i.test(attrs)) checklist = true;
  if (/data-checked\s*=\s*"true"/i.test(attrs)) checked = true;

  return {
    tagName,
    isClosing,
    color,
    backgroundColor,
    fontSize,
    fontFamily,
    textAlign,
    paddingLeftPx,
    href,
    stepId,
    callout,
    videoEmbed,
    checklist,
    checked,
  };
}

function popMatchingTag(stack: InlineStyleEntry[], tagName: string): void {
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    if (stack[i]?.tag === tagName) {
      stack.splice(i, 1);
      return;
    }
  }
}

function computeSpanStyle(stack: readonly InlineStyleEntry[]): Omit<RichTextSpan, 'text'> {
  let bold = false;
  let italic = false;
  let underline = false;
  let strikethrough = false;
  let code = false;
  let sub = false;
  let sup = false;
  let fontSize: number | undefined;
  let fontFamily: string | undefined;
  let color: string | undefined;
  let backgroundColor: string | undefined;
  let linkHref: string | undefined;
  let stepId: string | undefined;

  for (const entry of stack) {
    if (
      entry.tag === 'h1' ||
      entry.tag === 'h2' ||
      entry.tag === 'h3' ||
      entry.tag === 'h4' ||
      entry.tag === 'b' ||
      entry.tag === 'strong' ||
      entry.tag === 'th'
    ) {
      bold = true;
    }
    if (entry.tag === 'i' || entry.tag === 'em' || entry.tag === 'blockquote') {
      italic = true;
    }
    if (entry.tag === 'u') underline = true;
    if (entry.tag === 's' || entry.tag === 'strike' || entry.tag === 'del') strikethrough = true;
    if (entry.tag === 'code') code = true;
    if (entry.tag === 'sub') sub = true;
    if (entry.tag === 'sup') sup = true;
    if (entry.tag === 'mark' && !entry.backgroundColor) backgroundColor = '#FEF08A';
    if (entry.fontSize) fontSize = entry.fontSize;
    if (entry.fontFamily) fontFamily = entry.fontFamily;
    if (entry.color) color = entry.color;
    if (entry.backgroundColor) backgroundColor = entry.backgroundColor;
    if (entry.linkHref) linkHref = entry.linkHref;
    if (entry.stepId) stepId = entry.stepId;
  }

  return {
    bold,
    italic,
    underline,
    strikethrough,
    code,
    ...(sub ? { sub } : {}),
    ...(sup ? { sup } : {}),
    ...(fontSize ? { fontSize } : {}),
    ...(fontFamily ? { fontFamily } : {}),
    ...(color ? { color } : {}),
    ...(backgroundColor ? { backgroundColor } : {}),
    ...(linkHref ? { linkHref } : {}),
    ...(stepId ? { stepId } : {}),
  };
}

function appendSpan(spans: RichTextSpan[], text: string, style: Omit<RichTextSpan, 'text'>): void {
  if (!text) return;
  const last = spans[spans.length - 1];
  if (
    last &&
    last.bold === style.bold &&
    last.italic === style.italic &&
    last.underline === style.underline &&
    last.strikethrough === style.strikethrough &&
    last.code === style.code &&
    last.sub === style.sub &&
    last.sup === style.sup &&
    last.fontSize === style.fontSize &&
    last.fontFamily === style.fontFamily &&
    last.color === style.color &&
    last.backgroundColor === style.backgroundColor &&
    last.linkHref === style.linkHref &&
    last.stepId === style.stepId
  ) {
    last.text += text;
    return;
  }
  spans.push({ text, ...style });
}

function isBlockTag(tag: string): boolean {
  return (
    tag === 'p' ||
    tag === 'div' ||
    tag === 'h1' ||
    tag === 'h2' ||
    tag === 'h3' ||
    tag === 'h4' ||
    tag === 'li' ||
    tag === 'blockquote' ||
    tag === 'pre'
  );
}

function splitBlockByInlineMedia(block: RichTextBlock): RichTextBlock[] {
  if (
    block.kind !== 'paragraph' &&
    block.kind !== 'heading' &&
    block.kind !== 'blockquote'
  ) {
    return [block];
  }

  const fullText = block.spans.map((s) => s.text).join('');
  const tokenTest = new RegExp(INLINE_MEDIA_TOKEN_REGEX.source, 'i');
  if (!tokenTest.test(fullText)) {
    return [block];
  }

  const result: RichTextBlock[] = [];
  let currentSpans: RichTextSpan[] = [];

  const flushCurrent = () => {
    const cleaned = currentSpans
      .map((s, idx) => ({
        ...s,
        text:
          idx === 0
            ? s.text.replace(/^\n+/, '')
            : idx === currentSpans.length - 1
              ? s.text.replace(/\n+$/, '')
              : s.text,
      }))
      .filter((s) => s.text.replace(/\n/g, '').length > 0);

    if (cleaned.length > 0) {
      if (block.kind === 'heading') {
        result.push({ kind: 'heading', level: block.level, align: block.align, spans: cleaned });
      } else if (block.kind === 'blockquote') {
        result.push({ kind: 'blockquote', spans: cleaned });
      } else {
        result.push({
          kind: 'paragraph',
          align: block.align,
          indent: block.indent,
          spans: cleaned,
        });
      }
    }
    currentSpans = [];
  };

  const regex = new RegExp(INLINE_MEDIA_TOKEN_REGEX.source, 'gi');
  let emittedMedia = false;
  for (const span of block.spans) {
    let lastIndex = 0;
    let m: RegExpExecArray | null;
    regex.lastIndex = 0;
    while ((m = regex.exec(span.text)) !== null) {
      const before = span.text.slice(lastIndex, m.index);
      if (before) {
        appendSpan(currentSpans, before, span);
      }
      flushCurrent();
      emittedMedia = true;
      result.push({
        kind: 'inlineMedia',
        mediaKind: (m[1] || 'image').toLowerCase(),
        index: Number(m[2]),
      });
      lastIndex = regex.lastIndex;
    }
    const after = span.text.slice(lastIndex);
    if (after) {
      appendSpan(currentSpans, after, span);
    }
  }
  flushCurrent();

  if (!emittedMedia && block.spans.length > 0) {
    const fallbackResult: RichTextBlock[] = [];
    const baseStyle = block.spans[0]!;
    let lastIdx = 0;
    let m: RegExpExecArray | null;
    regex.lastIndex = 0;
    while ((m = regex.exec(fullText)) !== null) {
      const before = fullText.slice(lastIdx, m.index).trim();
      if (before) {
        fallbackResult.push({
          kind: 'paragraph',
          align: 'align' in block ? block.align : undefined,
          spans: [{ ...baseStyle, text: before }],
        });
      }
      fallbackResult.push({
        kind: 'inlineMedia',
        mediaKind: (m[1] || 'image').toLowerCase(),
        index: Number(m[2]),
      });
      lastIdx = regex.lastIndex;
    }
    const tail = fullText.slice(lastIdx).trim();
    if (tail) {
      fallbackResult.push({
        kind: 'paragraph',
        align: 'align' in block ? block.align : undefined,
        spans: [{ ...baseStyle, text: tail }],
      });
    }
    if (fallbackResult.length > 0) return fallbackResult;
  }

  return result;
}

/**
 * Parses sanitized rich-text HTML into structured blocks (`heading`, `paragraph`, `listItem`,
 * `blockquote`, `codeBlock`, `hr`, `table`, `inlineMedia`) preserving inline formatting,
 * colors, highlights, alignments, external/step links, and embedded media placeholders.
 */
export function parseRichTextBlocks(rawHtml: string): RichTextBlock[] {
  const safeContent = normalizeInlineMediaPlaceholders(sanitizeRichTextHtml(rawHtml || ''));
  if (!safeContent) return [];

  if (!safeContent.includes('<') || !safeContent.includes('>')) {
    return splitBlockByInlineMedia({
      kind: 'paragraph',
      spans: [
        {
          text: decodeHtmlEntities(safeContent),
          bold: false,
          italic: false,
          underline: false,
          strikethrough: false,
          code: false,
        },
      ],
    });
  }

  const tokens = safeContent.split(/(<\/?[a-z0-9]+(?:\s+[^>]*)?>)/gi).filter(Boolean);
  const blocks: RichTextBlock[] = [];
  const tagStack: InlineStyleEntry[] = [];
  const listStack: { ordered: boolean; checklist?: boolean; count: number }[] = [];

  let currentBlock: RichTextBlock | null = null;
  let activeTableRows: TableCellBlock[][] | null = null;
  let activeTableRow: TableCellBlock[] | null = null;
  let activeTableCell: TableCellBlock | null = null;
  let codeBuffer: string | null = null;

  const flushBlock = () => {
    if (!currentBlock) return;
    if (
      currentBlock.kind === 'heading' ||
      currentBlock.kind === 'paragraph' ||
      currentBlock.kind === 'listItem' ||
      currentBlock.kind === 'blockquote' ||
      currentBlock.kind === 'callout'
    ) {
      const hasContent = currentBlock.spans.some((s) => s.text.replace(/\n/g, '').length > 0);
      if (hasContent) {
        const first = currentBlock.spans[0];
        const last = currentBlock.spans[currentBlock.spans.length - 1];
        if (first) first.text = first.text.replace(/^\n+/, '');
        if (last) last.text = last.text.replace(/\n+$/, '');
        const nonEmptySpans = currentBlock.spans.filter((s) => s.text.length > 0);
        if (nonEmptySpans.length > 0) {
          currentBlock.spans = nonEmptySpans;
          for (const split of splitBlockByInlineMedia(currentBlock)) {
            blocks.push(split);
          }
        }
      }
    }
    currentBlock = null;
  };

  const ensureParagraphBlock = () => {
    if (!currentBlock) {
      currentBlock = { kind: 'paragraph', spans: [] };
    }
  };

  for (const token of tokens) {
    if (token.startsWith('<') && token.endsWith('>')) {
      const info = parseTagAttributes(token);
      if (!info.tagName) continue;
      const { tagName: tag, isClosing } = info;

      if (tag === 'pre') {
        if (!isClosing) {
          flushBlock();
          codeBuffer = '';
        } else {
          const text = decodeHtmlEntities(codeBuffer ?? '').trim();
          if (text) {
            blocks.push({ kind: 'codeBlock', code: text });
          }
          codeBuffer = null;
          popMatchingTag(tagStack, 'pre');
        }
        continue;
      }

      if (codeBuffer !== null) {
        if (tag === 'br' && !isClosing) {
          codeBuffer += '\n';
        }
        continue;
      }

      if (tag === 'br') {
        if (!isClosing) {
          if (activeTableCell) {
            appendSpan(activeTableCell.spans, '\n', computeSpanStyle(tagStack));
          } else {
            ensureParagraphBlock();
            if (
              currentBlock &&
              (currentBlock.kind === 'paragraph' ||
                currentBlock.kind === 'heading' ||
                currentBlock.kind === 'listItem' ||
                currentBlock.kind === 'blockquote')
            ) {
              appendSpan(currentBlock.spans, '\n', computeSpanStyle(tagStack));
            }
          }
        }
        continue;
      }

      if (tag === 'hr') {
        if (!isClosing) {
          flushBlock();
          blocks.push({ kind: 'hr' });
        }
        continue;
      }

      // Table handling
      if (tag === 'table') {
        if (!isClosing) {
          flushBlock();
          activeTableRows = [];
        } else {
          if (activeTableRows && activeTableRows.length > 0) {
            blocks.push({ kind: 'table', rows: activeTableRows });
          }
          activeTableRows = null;
          activeTableRow = null;
          activeTableCell = null;
        }
        continue;
      }

      if (activeTableRows !== null) {
        if (tag === 'tr') {
          if (!isClosing) {
            activeTableRow = [];
          } else if (activeTableRow) {
            if (activeTableRow.length > 0) {
              activeTableRows.push(activeTableRow);
            }
            activeTableRow = null;
          }
          continue;
        }
        if (tag === 'th' || tag === 'td') {
          if (!isClosing) {
            tagStack.push({
              tag,
              color: info.color,
              backgroundColor: info.backgroundColor,
            });
            activeTableCell = {
              isHeader: tag === 'th',
              align: info.textAlign,
              spans: [],
            };
          } else {
            popMatchingTag(tagStack, tag);
            if (activeTableCell && activeTableRow) {
              activeTableRow.push(activeTableCell);
            }
            activeTableCell = null;
          }
          continue;
        }
      }

      if (isClosing) {
        popMatchingTag(tagStack, tag);
        if (isBlockTag(tag)) {
          flushBlock();
        } else if (tag === 'ul' || tag === 'ol') {
          flushBlock();
          listStack.pop();
        }
        continue;
      }

      if (tag === 'ul' || tag === 'ol') {
        flushBlock();
        listStack.push({ ordered: tag === 'ol', checklist: info.checklist, count: 0 });
        continue;
      }

      if (tag === 'div' && info.videoEmbed) {
        flushBlock();
        blocks.push({ kind: 'videoEmbed', url: info.videoEmbed });
        continue;
      }

      if (isBlockTag(tag)) {
        flushBlock();
        tagStack.push({
          tag,
          color: info.color,
          backgroundColor: info.backgroundColor,
          fontSize: info.fontSize,
          fontFamily: info.fontFamily,
        });
        if (tag === 'div' && info.callout) {
          currentBlock = {
            kind: 'callout',
            tone: info.callout,
            spans: [],
          };
        } else if (tag === 'li') {
          const activeList = listStack[listStack.length - 1];
          if (activeList) {
            activeList.count += 1;
          }
          currentBlock = {
            kind: 'listItem',
            ordered: activeList?.ordered ?? false,
            checklist: activeList?.checklist,
            checked: info.checked,
            index: activeList?.count ?? 1,
            depth: Math.max(0, listStack.length - 1),
            align: info.textAlign,
            spans: [],
          };
        } else if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
          currentBlock = {
            kind: 'heading',
            level: tag,
            align: info.textAlign,
            spans: [],
          };
        } else if (tag === 'blockquote') {
          currentBlock = {
            kind: 'blockquote',
            spans: [],
          };
        } else {
          const indent = info.paddingLeftPx ? Math.min(4, Math.floor(info.paddingLeftPx / 20)) : 0;
          currentBlock = {
            kind: 'paragraph',
            align: info.textAlign,
            indent: indent > 0 ? indent : undefined,
            spans: [],
          };
        }
        continue;
      }

      // Inline formatting tag: b, strong, i, em, u, s, strike, del, sub, sup, span, mark, code, a
      tagStack.push({
        tag,
        color: info.color,
        backgroundColor: info.backgroundColor,
        fontSize: info.fontSize,
        fontFamily: info.fontFamily,
        linkHref: info.href,
        stepId: info.stepId,
      });
      continue;
    }

    const decoded = decodeHtmlEntities(token);
    if (codeBuffer !== null) {
      codeBuffer += decoded;
      continue;
    }
    if (activeTableCell) {
      if (decoded.trim() !== '' || activeTableCell.spans.length > 0) {
        appendSpan(activeTableCell.spans, decoded, computeSpanStyle(tagStack));
      }
      continue;
    }
    if (!currentBlock && decoded.trim() === '') {
      continue;
    }
    ensureParagraphBlock();
    if (
      currentBlock &&
      (currentBlock.kind === 'paragraph' ||
        currentBlock.kind === 'heading' ||
        currentBlock.kind === 'listItem' ||
        currentBlock.kind === 'blockquote' ||
        currentBlock.kind === 'callout')
    ) {
      appendSpan(currentBlock.spans, decoded, computeSpanStyle(tagStack));
    }
  }

  flushBlock();
  return blocks;
}
