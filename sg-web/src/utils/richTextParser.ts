import { sanitizeRichTextHtml } from './htmlSanitizer';

export type HeadingLevel = 'h1' | 'h2' | 'h3';

export interface RichTextSpan {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

export type RichTextBlock =
  | {
      kind: 'heading';
      level: HeadingLevel;
      spans: RichTextSpan[];
    }
  | {
      kind: 'paragraph';
      spans: RichTextSpan[];
    }
  | {
      kind: 'listItem';
      ordered: boolean;
      index: number;
      depth: number;
      spans: RichTextSpan[];
    };

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function popMatchingTag(stack: string[], tagName: string): void {
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    if (stack[i] === tagName) {
      stack.splice(i, 1);
      return;
    }
  }
}

function getHeadingLevel(stack: readonly string[]): HeadingLevel | null {
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    const t = stack[i];
    if (t === 'h1' || t === 'h2' || t === 'h3') {
      return t;
    }
  }
  return null;
}

function computeSpanStyle(stack: readonly string[]): Omit<RichTextSpan, 'text'> {
  const heading = getHeadingLevel(stack);
  return {
    bold: heading !== null || stack.includes('b') || stack.includes('strong'),
    italic: stack.includes('i') || stack.includes('em'),
    underline: stack.includes('u'),
  };
}

function appendSpan(spans: RichTextSpan[], text: string, style: Omit<RichTextSpan, 'text'>): void {
  if (!text) return;
  const last = spans[spans.length - 1];
  if (
    last &&
    last.bold === style.bold &&
    last.italic === style.italic &&
    last.underline === style.underline
  ) {
    last.text += text;
    return;
  }
  spans.push({ text, ...style });
}

function isBlockTag(tag: string): boolean {
  return tag === 'p' || tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'li';
}

/**
 * Parses sanitized rich-text HTML into structured blocks (`heading`, `paragraph`, `listItem`)
 * preserving nested inline styles (`<b><u>...</u></b>`, `<b><i>...</i></b>`, etc.)
 * and ordered vs unordered list numbering.
 */
export function parseRichTextBlocks(rawHtml: string): RichTextBlock[] {
  const safeContent = sanitizeRichTextHtml(rawHtml || '');
  if (!safeContent) return [];

  if (!safeContent.includes('<') || !safeContent.includes('>')) {
    return [
      {
        kind: 'paragraph',
        spans: [
          {
            text: decodeHtmlEntities(safeContent),
            bold: false,
            italic: false,
            underline: false,
          },
        ],
      },
    ];
  }

  const tokens = safeContent.split(/(<\/?[a-z0-9]+[^>]*>)/gi).filter(Boolean);
  const blocks: RichTextBlock[] = [];
  const tagStack: string[] = [];
  const listStack: { ordered: boolean; count: number }[] = [];

  let currentBlock: RichTextBlock | null = null;

  const flushBlock = () => {
    if (!currentBlock) return;
    const hasContent = currentBlock.spans.some((s) => s.text.replace(/\n/g, '').length > 0);
    if (hasContent) {
      // Trim trailing/leading newlines inside a single block cleanly
      const first = currentBlock.spans[0];
      const last = currentBlock.spans[currentBlock.spans.length - 1];
      if (first) first.text = first.text.replace(/^\n+/, '');
      if (last) last.text = last.text.replace(/\n+$/, '');
      const nonEmptySpans = currentBlock.spans.filter((s) => s.text.length > 0);
      if (nonEmptySpans.length > 0) {
        currentBlock.spans = nonEmptySpans;
        blocks.push(currentBlock);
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
      const match = /^<\s*(\/?)\s*([a-z0-9]+)/i.exec(token);
      if (!match || !match[2]) continue;
      const isClosing = match[1] === '/';
      const tag = match[2].toLowerCase();

      if (tag === 'br') {
        if (!isClosing) {
          ensureParagraphBlock();
          appendSpan(currentBlock!.spans, '\n', computeSpanStyle(tagStack));
        }
        continue;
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
        listStack.push({ ordered: tag === 'ol', count: 0 });
        continue;
      }

      if (isBlockTag(tag)) {
        flushBlock();
        tagStack.push(tag);
        if (tag === 'li') {
          const activeList = listStack[listStack.length - 1];
          if (activeList) {
            activeList.count += 1;
          }
          currentBlock = {
            kind: 'listItem',
            ordered: activeList?.ordered ?? false,
            index: activeList?.count ?? 1,
            depth: Math.max(0, listStack.length - 1),
            spans: [],
          };
        } else if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
          currentBlock = {
            kind: 'heading',
            level: tag,
            spans: [],
          };
        } else {
          currentBlock = {
            kind: 'paragraph',
            spans: [],
          };
        }
        continue;
      }

      // Inline formatting tag: b, strong, i, em, u
      tagStack.push(tag);
      continue;
    }

    const decoded = decodeHtmlEntities(token);
    // Ignore pure formatting whitespace between block elements
    if (!currentBlock && decoded.trim() === '') {
      continue;
    }
    ensureParagraphBlock();
    appendSpan(currentBlock!.spans, decoded, computeSpanStyle(tagStack));
  }

  flushBlock();
  return blocks;
}
