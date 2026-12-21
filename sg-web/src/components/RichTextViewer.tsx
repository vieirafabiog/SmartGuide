// ==============================================================================
// Componente: RichTextViewer (Visualizador de Texto Rico Corporativo)
// Renderiza blocos HTML sanitizados (tipografia, cores, destaque, callouts,
// checklists, tabelas, citações, código, embeds YouTube/Vimeo, links externos,
// links entre etapas e mídia inline via {{ image1 }}).
// ==============================================================================

import React, { useMemo } from 'react';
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
import { useTheme } from '../context/ThemeContext';
import type { AppTheme } from '../constants/theme';
import type { StepAttachment } from '../types/database';
import { resolveInlineMediaToken } from '../utils/inlineMedia';
import {
  parseRichTextBlocks,
  type CalloutTone,
  type RichTextSpan,
  type TextAlign,
} from '../utils/richTextParser';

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
      style={{ width: '100%', height: 220, borderRadius: 8, backgroundColor: '#000' }}
      nativeControls
      contentFit="contain"
    />
  );
}

function textAlignStyle(align?: TextAlign) {
  if (!align) return null;
  return { textAlign: align } as const;
}

function toEmbedIframeUrl(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.toLowerCase();
    if (/^(www\.|m\.)?youtube\.com$/.test(host)) {
      const v = u.searchParams.get('v');
      if (v) return `https://www.youtube.com/embed/${encodeURIComponent(v)}`;
      const embedMatch = /^\/embed\/([a-zA-Z0-9_-]+)/.exec(u.pathname);
      if (embedMatch?.[1]) return `https://www.youtube.com/embed/${encodeURIComponent(embedMatch[1])}`;
    }
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (id) return `https://www.youtube.com/embed/${encodeURIComponent(id)}`;
    }
    if (/^(www\.|player\.)?vimeo\.com$/.test(host)) {
      const segs = u.pathname.replace(/^\/+/, '').split('/').filter(Boolean);
      const id = segs[segs.length - 1];
      if (id && /^\d+$/.test(id)) return `https://player.vimeo.com/video/${id}`;
    }
  } catch {
    return null;
  }
  return null;
}

export const RichTextViewer: React.FC<RichTextViewerProps> = ({
  content,
  attachments = [],
  resolvedMediaUrls = {},
  onNavigateToStep,
  onExpandMedia,
}) => {
  const { theme: colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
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
        span.sub || span.sup ? { fontSize: 11 } : null,
        span.fontSize ? { fontSize: span.fontSize, lineHeight: Math.round(span.fontSize * 1.48) } : null,
        span.fontFamily ? { fontFamily: span.fontFamily } : null,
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

  const calloutTheme = (tone: CalloutTone) => {
    switch (tone) {
      case 'success':
        return { bg: colors.okBg, border: colors.okBorder, text: colors.okText, icon: 'checkmark-circle-outline' as const };
      case 'warning':
        return { bg: colors.warnBg, border: colors.warnBorder, text: colors.warnText, icon: 'warning-outline' as const };
      case 'danger':
        return { bg: colors.dangerBg, border: colors.dangerBorder, text: colors.dangerText, icon: 'alert-circle-outline' as const };
      default:
        return { bg: colors.infoLight, border: colors.infoBorder, text: colors.infoText, icon: 'information-circle-outline' as const };
    }
  };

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

        if (block.kind === 'callout') {
          const ct = calloutTheme(block.tone);
          return (
            <View
              key={blockKey}
              style={[
                styles.calloutBox,
                { backgroundColor: ct.bg, borderColor: ct.border, borderLeftColor: ct.text },
              ]}
            >
              <Ionicons name={ct.icon} size={18} color={ct.text} style={{ marginTop: 2 }} />
              <Text style={[styles.calloutText, { color: colors.textPrimary }]}>
                {renderSpans(block.spans, blockKey)}
              </Text>
            </View>
          );
        }

        if (block.kind === 'videoEmbed') {
          const embedSrc = toEmbedIframeUrl(block.url);
          return (
            <View key={blockKey} style={styles.inlineMediaCard}>
              {Platform.OS === 'web' && embedSrc ? (
                <iframe
                  src={embedSrc}
                  title="Video"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  style={{
                    width: '100%',
                    height: 360,
                    border: 'none',
                    borderRadius: 6,
                    backgroundColor: '#0F172A',
                  }}
                />
              ) : (
                <TouchableOpacity
                  onPress={() => void Linking.openURL(block.url)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10 }}
                >
                  <Ionicons name="logo-youtube" size={20} color={colors.danger} />
                  <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 13.5 }}>
                    {block.url}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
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
          if (block.checklist) {
            return (
              <View
                key={blockKey}
                style={[styles.listRow, { paddingLeft: 6 + block.depth * 18, alignItems: 'center' }]}
              >
                <Ionicons
                  name={block.checked ? 'checkbox' : 'square-outline'}
                  size={17}
                  color={block.checked ? colors.success : colors.primary}
                />
                <Text style={[styles.listContent, textAlignStyle(block.align)]}>
                  {renderSpans(block.spans, blockKey)}
                </Text>
              </View>
            );
          }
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

const createStyles = (colors: AppTheme) =>
  StyleSheet.create({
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
      fontSize: 23,
      fontWeight: 'bold',
      color: colors.text,
      lineHeight: 31,
      marginTop: 6,
      marginBottom: 2,
    },
    h2: {
      fontSize: 19,
      fontWeight: '700',
      color: colors.text,
      lineHeight: 27,
      marginTop: 4,
      marginBottom: 2,
    },
    h3: {
      fontSize: 16.5,
      fontWeight: '700',
      color: colors.primaryHover,
      lineHeight: 24,
      marginTop: 2,
    },
    h4: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textSecondary,
      lineHeight: 22,
      marginTop: 2,
    },
    bold: { fontWeight: 'bold' },
    italic: { fontStyle: 'italic' },
    inlineCode: {
      fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
      backgroundColor: colors.surfaceHigh,
      color: colors.textPrimary,
      fontSize: 13,
    },
    hrLine: {
      height: 1,
      backgroundColor: colors.borderLight,
      marginVertical: 8,
    },
    calloutBox: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      borderWidth: 1,
      borderLeftWidth: 4,
      borderRadius: 6,
      paddingVertical: 10,
      paddingHorizontal: 14,
    },
    calloutText: {
      flex: 1,
      fontSize: 14,
      lineHeight: 21,
    },
    blockquoteBox: {
      borderLeftWidth: 3,
      borderLeftColor: colors.primary,
      backgroundColor: colors.warnBg,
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
    tableRow: { flexDirection: 'row' },
    tableHeaderRow: { backgroundColor: colors.surfaceHigh },
    tableCell: { flex: 1, paddingHorizontal: 10, paddingVertical: 8 },
    tableCellBorderRight: { borderRightWidth: 1, borderRightColor: colors.borderLight },
    tableCellBorderBottom: { borderBottomWidth: 1, borderBottomColor: colors.borderLight },
    tableCellText: { fontSize: 13, color: colors.text, lineHeight: 19 },
    tableHeaderText: { fontWeight: '700' },
    listRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
    listMarker: {
      fontSize: 15,
      fontWeight: 'bold',
      color: colors.primary,
      lineHeight: 23,
      minWidth: 18,
    },
    listContent: { flex: 1, fontSize: 15, color: colors.text, lineHeight: 23 },
    inlineMediaCard: {
      backgroundColor: colors.surfaceSubtle,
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
      backgroundColor: colors.surfaceHigh,
    },
    inlineCaption: { fontSize: 12, color: colors.textSecondary, textAlign: 'center' },
    missingMediaBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.surfaceHigh,
      borderRadius: 4,
      paddingHorizontal: 8,
      paddingVertical: 4,
      alignSelf: 'flex-start',
    },
    missingMediaText: { fontSize: 12, color: colors.textMuted },
  });
