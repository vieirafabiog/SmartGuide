// ==============================================================================
// Componente: RichTextViewer (Visualizador de Texto Rico)
// Renderiza blocos HTML sanitizados mantendo formatações aninhadas (ex: b + u),
// títulos (h1-h3) e listas ordenadas/não ordenadas fielmente ao RichTextEditor.
// ==============================================================================

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors } from '../constants/colors';
import { parseRichTextBlocks, type RichTextSpan } from '../utils/richTextParser';

interface RichTextViewerProps {
  content?: string | null;
}

function renderSpans(spans: RichTextSpan[], blockKey: string, isHeading = false) {
  return spans.map((span, idx) => (
    <Text
      key={`${blockKey}-s-${idx}`}
      style={[
        !isHeading && span.bold ? styles.bold : null,
        span.italic ? styles.italic : null,
        span.underline ? styles.underline : null,
      ]}
    >
      {span.text}
    </Text>
  ));
}

export const RichTextViewer: React.FC<RichTextViewerProps> = ({ content }) => {
  const { t } = useTranslation();
  const blocks = parseRichTextBlocks(content || '');

  if (blocks.length === 0) {
    return <Text style={styles.emptyText}>{t('player.noContent')}</Text>;
  }

  return (
    <View style={styles.container}>
      {blocks.map((block, index) => {
        const blockKey = `rtb-${index}`;

        if (block.kind === 'heading') {
          return (
            <Text key={blockKey} style={styles[block.level]}>
              {renderSpans(block.spans, blockKey, true)}
            </Text>
          );
        }

        if (block.kind === 'listItem') {
          const marker = block.ordered ? `${block.index}.` : '•';
          return (
            <View
              key={blockKey}
              style={[styles.listRow, { paddingLeft: 6 + block.depth * 16 }]}
            >
              <Text style={styles.listMarker}>{marker}</Text>
              <Text style={styles.listContent}>
                {renderSpans(block.spans, blockKey)}
              </Text>
            </View>
          );
        }

        return (
          <Text key={blockKey} style={styles.paragraph}>
            {renderSpans(block.spans, blockKey)}
          </Text>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: 4,
    gap: 8,
  },
  emptyText: {
    fontSize: 14,
    color: colors.textSecondary,
    fontStyle: 'italic',
  },
  paragraph: {
    fontSize: 14,
    color: colors.text,
    lineHeight: 22,
  },
  h1: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.text,
    lineHeight: 28,
    marginTop: 4,
    marginBottom: 2,
  },
  h2: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
    lineHeight: 26,
    marginTop: 4,
    marginBottom: 2,
  },
  h3: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.primaryHover,
    lineHeight: 24,
    marginTop: 2,
  },
  bold: {
    fontWeight: 'bold',
  },
  italic: {
    fontStyle: 'italic',
  },
  underline: {
    textDecorationLine: 'underline',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  listMarker: {
    fontSize: 14,
    lineHeight: 22,
    fontWeight: 'bold',
    color: colors.primary,
    minWidth: 16,
  },
  listContent: {
    flex: 1,
    fontSize: 14,
    color: colors.text,
    lineHeight: 22,
  },
});
