// ==============================================================================
// Componente: RichTextViewer (Visualizador de Texto Rico)
// Renderiza blocos HTML sanitizados (cores, destaque, tabelas, citações, código,
// links externos, links internos entre etapas e mídia inline via {{ image1 }}).
// ==============================================================================

import React from 'react';
import {
  Image,
  Linking,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useTranslation } from 'react-i18next';
import { colors } from '../constants/colors';
import type { StepAttachment } from '../types/database';
import { resolveInlineMediaToken } from '../utils/inlineMedia';
import { parseRichTextBlocks, type RichTextSpan, type TextAlign } from '../utils/richTextParser';

interface RichTextViewerProps {
  content?: string | null;
  attachments?: StepAttachment[];
  resolvedMediaUrls?: Record<string, string>;
  onNavigateToStep?: (stepId: string) => void;
  onExpandMedia?: (att: StepAttachment) => void;
}

function InlineNativeVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = false;
  });

  return (
    <VideoView
      player={player}
      style={styles.inlineVideoNative}
      nativeControls
      contentFit="contain"
    />
  );
}

function textAlignStyle(align?: TextAlign) {
  if (!align) return null;
  return { textAlign: align } as const;
}

export const RichTextViewer: React.FC<RichTextViewerProps> = ({
  content,
  attachments = [],
  resolvedMediaUrls = {},
  onNavigateToStep,
  onExpandMedia,
}) => {
  const { t } = useTranslation();
  const blocks = parseRichTextBlocks(content || '');

  const handleLinkPress = (span: RichTextSpan) => {
    if (span.stepId && onNavigateToStep) {
      onNavigateToStep(span.stepId);
      return;
    }
    if (span.linkHref) {
      if (span.linkHref.startsWith('#step-') && onNavigateToStep) {
        onNavigateToStep(span.linkHref.slice('#step-'.length));
        return;
      }
      if (/^https?:\/\//i.test(span.linkHref)) {
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          window.open(span.linkHref, '_blank', 'noopener,noreferrer');
        } else {
          void Linking.openURL(span.linkHref);
        }
      }
    }
  };

  const renderSpans = (spans: RichTextSpan[], blockKey: string, isHeading = false) =>
    spans.map((span, idx) => {
      const isInteractiveLink = Boolean(span.stepId || span.linkHref);
      const decorations = [
        span.underline || isInteractiveLink ? 'underline' : '',
        span.strikethrough ? 'line-through' : '',
      ]
        .filter(Boolean)
        .join(' ') as 'none' | 'underline' | 'line-through' | 'underline line-through';

      const customStyle = [
        !isHeading && span.bold ? styles.bold : null,
        span.italic ? styles.italic : null,
        decorations ? { textDecorationLine: decorations } : null,
        span.code ? styles.inlineCode : null,
        span.color ? { color: span.color } : null,
        span.backgroundColor ? { backgroundColor: span.backgroundColor } : null,
        isInteractiveLink
          ? { color: span.color || colors.primaryHover, fontWeight: '700' as const }
          : null,
      ];

      if (isInteractiveLink) {
        return (
          <Text
            key={`${blockKey}-s-${idx}`}
            style={customStyle}
            onPress={() => handleLinkPress(span)}
          >
            {span.stepId ? '↗ ' : ''}
            {span.text}
          </Text>
        );
      }

      return (
        <Text key={`${blockKey}-s-${idx}`} style={customStyle}>
          {span.text}
        </Text>
      );
    });

  if (blocks.length === 0) {
    return <Text style={styles.emptyText}>{t('training.player.noContent')}</Text>;
  }

  return (
    <View style={styles.container}>
      {blocks.map((block, index) => {
        const blockKey = `rtb-${index}`;

        if (block.kind === 'hr') {
          return <View key={blockKey} style={styles.hrLine} />;
        }

        if (block.kind === 'heading') {
          return (
            <Text key={blockKey} style={[styles[block.level], textAlignStyle(block.align)]}>
              {renderSpans(block.spans, blockKey, true)}
            </Text>
          );
        }

        if (block.kind === 'blockquote') {
          return (
            <View key={blockKey} style={styles.blockquoteBox}>
              <Text style={styles.blockquoteText}>
                {renderSpans(block.spans, blockKey)}
              </Text>
            </View>
          );
        }

        if (block.kind === 'codeBlock') {
          return (
            <View key={blockKey} style={styles.codeBlockBox}>
              <Text style={styles.codeBlockText}>{block.code}</Text>
            </View>
          );
        }

        if (block.kind === 'table') {
          return (
            <View key={blockKey} style={styles.tableWrapper}>
              {block.rows.map((row, rIdx) => (
                <View
                  key={`${blockKey}-r-${rIdx}`}
                  style={[styles.tableRow, rIdx === 0 && styles.tableHeaderRow]}
                >
                  {row.map((cell, cIdx) => (
                    <View
                      key={`${blockKey}-c-${rIdx}-${cIdx}`}
                      style={[
                        styles.tableCell,
                        cIdx < row.length - 1 && styles.tableCellBorderRight,
                        rIdx < block.rows.length - 1 && styles.tableCellBorderBottom,
                      ]}
                    >
                      <Text
                        style={[
                          styles.tableCellText,
                          cell.isHeader && styles.tableHeaderText,
                          textAlignStyle(cell.align),
                        ]}
                      >
                        {renderSpans(cell.spans, `${blockKey}-${rIdx}-${cIdx}`, cell.isHeader)}
                      </Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          );
        }

        if (block.kind === 'inlineMedia') {
          const att = resolveInlineMediaToken(block.mediaKind, block.index, attachments);
          if (!att) {
            return (
              <View key={blockKey} style={styles.missingMediaBadge}>
                <Ionicons name="image-outline" size={14} color={colors.textMuted} />
                <Text style={styles.missingMediaText}>
                  {`{{ ${block.mediaKind}${block.index} }}`}
                </Text>
              </View>
            );
          }
          const mediaUri = resolvedMediaUrls[att.id] || att.file_url;

          if (att.file_type === 'video') {
            return (
              <View key={blockKey} style={styles.inlineMediaCard}>
                {Platform.OS === 'web' ? (
                  <video
                    src={mediaUri}
                    controls
                    style={{
                      width: '100%',
                      maxHeight: 380,
                      borderRadius: 6,
                      backgroundColor: '#0F172A',
                    }}
                  />
                ) : (
                  <InlineNativeVideo uri={mediaUri} />
                )}
                <Text style={styles.inlineCaption}>{att.file_name}</Text>
              </View>
            );
          }

          return (
            <View key={blockKey} style={styles.inlineMediaCard}>
              <TouchableOpacity
                activeOpacity={0.88}
                disabled={!onExpandMedia}
                onPress={() => onExpandMedia?.(att)}
              >
                <Image
                  source={{ uri: mediaUri }}
                  style={styles.inlineImage}
                  resizeMode="contain"
                />
              </TouchableOpacity>
              <Text style={styles.inlineCaption}>{att.file_name}</Text>
            </View>
          );
        }

        if (block.kind === 'listItem') {
          const marker = block.ordered ? `${block.index}.` : '•';
          return (
            <View
              key={blockKey}
              style={[styles.listRow, { paddingLeft: 6 + block.depth * 18 }]}
            >
              <Text style={styles.listMarker}>{marker}</Text>
              <Text style={[styles.listContent, textAlignStyle(block.align)]}>
                {renderSpans(block.spans, blockKey)}
              </Text>
            </View>
          );
        }

        return (
          <Text
            key={blockKey}
            style={[
              styles.paragraph,
              textAlignStyle(block.align),
              block.indent ? { paddingLeft: block.indent * 18 } : null,
            ]}
          >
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
    gap: 10,
  },
  emptyText: {
    fontSize: 14,
    color: colors.textSecondary,
    fontStyle: 'italic',
  },
  paragraph: {
    fontSize: 15,
    color: colors.text,
    lineHeight: 23,
  },
  h1: {
    fontSize: 21,
    fontWeight: 'bold',
    color: colors.text,
    lineHeight: 29,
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
  inlineCode: {
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
    backgroundColor: '#F1F5F9',
    color: '#0F172A',
    fontSize: 13,
  },
  hrLine: {
    height: 1,
    backgroundColor: colors.borderLight,
    marginVertical: 6,
  },
  blockquoteBox: {
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
    backgroundColor: '#FFFBEB',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 4,
  },
  blockquoteText: {
    fontSize: 14,
    color: colors.text,
    lineHeight: 21,
  },
  codeBlockBox: {
    backgroundColor: '#0F172A',
    borderRadius: 6,
    padding: 12,
  },
  codeBlockText: {
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
    fontSize: 13,
    color: '#E2E8F0',
    lineHeight: 20,
  },
  tableWrapper: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  tableRow: {
    flexDirection: 'row',
  },
  tableHeaderRow: {
    backgroundColor: '#F1F5F9',
  },
  tableCell: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  tableCellBorderRight: {
    borderRightWidth: 1,
    borderRightColor: colors.borderLight,
  },
  tableCellBorderBottom: {
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  tableCellText: {
    fontSize: 13,
    color: colors.text,
    lineHeight: 19,
  },
  tableHeaderText: {
    fontWeight: '700',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  listMarker: {
    fontSize: 15,
    fontWeight: 'bold',
    color: colors.primary,
    lineHeight: 23,
    minWidth: 18,
  },
  listContent: {
    flex: 1,
    fontSize: 15,
    color: colors.text,
    lineHeight: 23,
  },
  inlineMediaCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 8,
    padding: 8,
    gap: 6,
  },
  inlineImage: {
    width: '100%',
    height: 280,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
  },
  inlineVideoNative: {
    width: '100%',
    height: 240,
    borderRadius: 6,
    backgroundColor: '#0F172A',
  },
  inlineCaption: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  missingMediaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F1F5F9',
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  missingMediaText: {
    fontSize: 12,
    color: colors.textMuted,
  },
});
