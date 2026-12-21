import React from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';

interface MarkdownMessageProps {
  content: string;
}

type InlineToken =
  | { type: 'text'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'italic'; text: string }
  | { type: 'boldItalic'; text: string }
  | { type: 'strike'; text: string }
  | { type: 'code'; text: string }
  | { type: 'link'; label: string; url: string };

const INLINE_REGEX =
  /(\*\*\*[^*\n]+\*\*\*|\*\*[^*\n]+\*\*|~~[^~\n]+~~|`[^`\n]+`|\[[^\]\n]+\]\((https?:\/\/[^\s)]+)\)|\*[^*\n]+\*|_[^_\n]+_)/g;

function tokenizeInline(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  INLINE_REGEX.lastIndex = 0;

  while ((match = INLINE_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', text: text.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('***') && raw.endsWith('***')) {
      tokens.push({ type: 'boldItalic', text: raw.slice(3, -3) });
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push({ type: 'bold', text: raw.slice(2, -2) });
    } else if (raw.startsWith('~~') && raw.endsWith('~~')) {
      tokens.push({ type: 'strike', text: raw.slice(2, -2) });
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ type: 'code', text: raw.slice(1, -1) });
    } else if (raw.startsWith('[')) {
      const m = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(raw);
      if (m?.[1] && m[2]) {
        tokens.push({ type: 'link', label: m[1], url: m[2] });
      } else {
        tokens.push({ type: 'text', text: raw });
      }
    } else if (
      (raw.startsWith('*') && raw.endsWith('*')) ||
      (raw.startsWith('_') && raw.endsWith('_'))
    ) {
      tokens.push({ type: 'italic', text: raw.slice(1, -1) });
    } else {
      tokens.push({ type: 'text', text: raw });
    }
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', text: text.slice(lastIndex) });
  }
  return tokens;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?[\s:-]+\|[\s|:-]*$/.test(trimmed) && trimmed.includes('-');
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

export const MarkdownMessage: React.FC<MarkdownMessageProps> = ({ content }) => {
  const { theme } = useTheme();

  const renderInline = (text: string, keyPrefix: string) => {
    const tokens = tokenizeInline(text);
    return tokens.map((tok, idx) => {
      const key = `${keyPrefix}-${idx}`;
      switch (tok.type) {
        case 'bold':
          return (
            <Text key={key} style={{ fontWeight: '700', color: theme.textPrimary }}>
              {tok.text}
            </Text>
          );
        case 'italic':
          return (
            <Text key={key} style={{ fontStyle: 'italic' }}>
              {tok.text}
            </Text>
          );
        case 'boldItalic':
          return (
            <Text key={key} style={{ fontWeight: '700', fontStyle: 'italic', color: theme.textPrimary }}>
              {tok.text}
            </Text>
          );
        case 'strike':
          return (
            <Text key={key} style={{ textDecorationLine: 'line-through', color: theme.textMuted }}>
              {tok.text}
            </Text>
          );
        case 'code':
          return (
            <Text
              key={key}
              style={[
                styles.inlineCode,
                {
                  backgroundColor: theme.bgSurface,
                  color: theme.primary,
                },
              ]}
            >
              {` ${tok.text} `}
            </Text>
          );
        case 'link':
          return (
            <Text
              key={key}
              style={{ color: theme.primary, textDecorationLine: 'underline', fontWeight: '600' }}
              onPress={() => void Linking.openURL(tok.url)}
            >
              {tok.label}
            </Text>
          );
        default:
          return <React.Fragment key={key}>{tok.text}</React.Fragment>;
      }
    });
  };

  const lines = (content || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]!;
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i]!.trim().startsWith('```')) {
        codeLines.push(lines[i]!);
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing ```
      blocks.push(
        <ScrollView
          key={`code-${i}`}
          horizontal
          style={[styles.codeBlock, { backgroundColor: '#0F172A', borderColor: theme.borderSubtle }]}
        >
          <Text style={styles.codeBlockText}>{codeLines.join('\n')}</Text>
        </ScrollView>,
      );
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(
        <View
          key={`hr-${i}`}
          style={[styles.hr, { backgroundColor: theme.borderDefault }]}
        />,
      );
      i += 1;
      continue;
    }

    // Headings (# to ####)
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch?.[1] && headingMatch[2]) {
      const level = headingMatch[1].length;
      const fontSize = level === 1 ? 17 : level === 2 ? 15.5 : 14.5;
      blocks.push(
        <Text
          key={`h-${i}`}
          style={[
            styles.heading,
            {
              fontSize,
              color: level <= 2 ? theme.textPrimary : theme.primary,
            },
          ]}
        >
          {renderInline(headingMatch[2], `h-${i}`)}
        </Text>,
      );
      i += 1;
      continue;
    }

    // Markdown table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1]!)
    ) {
      const headers = parseTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i]!.trim().includes('|')) {
        rows.push(parseTableRow(lines[i]!));
        i += 1;
      }
      blocks.push(
        <ScrollView key={`tbl-${i}`} horizontal style={{ marginVertical: 4 }}>
          <View style={[styles.table, { borderColor: theme.borderDefault }]}>
            <View style={[styles.tableRow, { backgroundColor: theme.bgSurface }]}>
              {headers.map((h, hIdx) => (
                <View
                  key={`th-${hIdx}`}
                  style={[styles.tableCell, { borderColor: theme.borderSubtle }]}
                >
                  <Text style={{ fontWeight: '700', fontSize: 12.5, color: theme.textPrimary }}>
                    {renderInline(h, `th-${i}-${hIdx}`)}
                  </Text>
                </View>
              ))}
            </View>
            {rows.map((r, rIdx) => (
              <View key={`tr-${rIdx}`} style={styles.tableRow}>
                {headers.map((_, cIdx) => (
                  <View
                    key={`td-${rIdx}-${cIdx}`}
                    style={[styles.tableCell, { borderColor: theme.borderSubtle }]}
                  >
                    <Text style={{ fontSize: 12.5, color: theme.textSecondary }}>
                      {renderInline(r[cIdx] ?? '', `td-${i}-${rIdx}-${cIdx}`)}
                    </Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>,
      );
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i]!.trim().startsWith('>')) {
        quoteLines.push(lines[i]!.trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <View
          key={`bq-${i}`}
          style={[
            styles.blockquote,
            {
              backgroundColor: theme.bgSurface,
              borderLeftColor: theme.primary,
            },
          ]}
        >
          <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
            {renderInline(quoteLines.join('\n'), `bq-${i}`)}
          </Text>
        </View>,
      );
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i]!.trim())) {
        items.push(lines[i]!.trim().replace(/^[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <View key={`ul-${i}`} style={styles.list}>
          {items.map((item, idx) => (
            <View key={`li-${idx}`} style={styles.listItem}>
              <Text style={[styles.bullet, { color: theme.primary }]}>•</Text>
              <Text style={[styles.listText, { color: theme.textPrimary }]}>
                {renderInline(item, `ul-${i}-${idx}`)}
              </Text>
            </View>
          ))}
        </View>,
      );
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: Array<{ num: string; text: string }> = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i]!.trim())) {
        const m = /^(\d+)[.)]\s+(.+)$/.exec(lines[i]!.trim());
        if (m?.[1] && m[2]) {
          items.push({ num: m[1], text: m[2] });
        }
        i += 1;
      }
      blocks.push(
        <View key={`ol-${i}`} style={styles.list}>
          {items.map((item, idx) => (
            <View key={`oli-${idx}`} style={styles.listItem}>
              <Text style={[styles.bullet, { color: theme.primary, minWidth: 20 }]}>
                {item.num}.
              </Text>
              <Text style={[styles.listText, { color: theme.textPrimary }]}>
                {renderInline(item.text, `ol-${i}-${idx}`)}
              </Text>
            </View>
          ))}
        </View>,
      );
      continue;
    }

    // Normal paragraph (merge consecutive plain lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i]!.trim() !== '' &&
      !lines[i]!.trim().startsWith('```') &&
      !lines[i]!.trim().startsWith('#') &&
      !lines[i]!.trim().startsWith('>') &&
      !/^[-*•]\s+/.test(lines[i]!.trim()) &&
      !/^\d+[.)]\s+/.test(lines[i]!.trim()) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i]!.trim())
    ) {
      paraLines.push(lines[i]!.trim());
      i += 1;
    }
    blocks.push(
      <Text key={`p-${i}`} style={[styles.paragraph, { color: theme.textPrimary }]}>
        {renderInline(paraLines.join(' '), `p-${i}`)}
      </Text>,
    );
  }

  return <View style={styles.root}>{blocks}</View>;
};

const styles = StyleSheet.create({
  root: { gap: 8 },
  paragraph: { fontSize: 14, lineHeight: 21 },
  heading: { fontWeight: '700', marginTop: 4, lineHeight: 22 },
  inlineCode: {
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
    fontSize: 12.5,
    borderRadius: 4,
  },
  codeBlock: {
    borderRadius: 6,
    borderWidth: 1,
    padding: 10,
  },
  codeBlockText: {
    color: '#E2E8F0',
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
    fontSize: 12.5,
    lineHeight: 18,
  },
  blockquote: {
    borderLeftWidth: 3,
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  list: { gap: 4 },
  listItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  bullet: { fontSize: 14, fontWeight: '700', lineHeight: 21 },
  listText: { flex: 1, fontSize: 14, lineHeight: 21 },
  hr: { height: 1, marginVertical: 4 },
  table: { borderWidth: 1, borderRadius: 6, overflow: 'hidden' },
  tableRow: { flexDirection: 'row' },
  tableCell: {
    minWidth: 110,
    maxWidth: 220,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRightWidth: 1,
    borderBottomWidth: 1,
  },
});
