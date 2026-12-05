// ==============================================================================
// Componente: RichTextEditor (Editor WYSIWYG completo inspirado no GLPI)
// Suporta estilos (P, H1-H3), formatação inline, cores, destaques, listas,
// alinhamento, citação, código, tabelas, emojis, links externos, links de etapa
// e inserção de placeholders de mídia inline ({{ image1 }}, {{ video1 }}).
// ==============================================================================

import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { colors } from '../constants/colors';
import type { StepAttachment } from '../types/database';
import { sanitizeRichTextHtml } from '../utils/htmlSanitizer';
import { buildInlineMediaCatalog } from '../utils/inlineMedia';

export interface StepLinkOption {
  id: string;
  title: string;
  orderIndex: number;
}

interface RichTextEditorProps {
  value: string;
  onChangeText: (html: string) => void;
  placeholder?: string;
  label?: string;
  minHeight?: number;
  attachments?: StepAttachment[];
  steps?: StepLinkOption[];
  currentStepId?: string | null;
}

const TEXT_COLOR_SWATCHES = [
  '#1E293B',
  '#475569',
  '#DC2626',
  '#EA580C',
  '#CA8A04',
  '#16A34A',
  '#2563EB',
  '#7C3AED',
];

const HIGHLIGHT_SWATCHES = [
  '#FEF08A',
  '#BBF7D0',
  '#BFDBFE',
  '#FBCFE8',
  '#FED7AA',
  '#E2E8F0',
];

const QUICK_EMOJIS = [
  '✅',
  '⚠️',
  '❗',
  '💡',
  '📌',
  '👉',
  '🔧',
  '🛠️',
  '📋',
  '📄',
  '🔍',
  '🚀',
  '🔒',
  '👍',
  '🎯',
  '⏱️',
];

const TABLE_PRESETS = [
  { rows: 2, cols: 2, label: '2 × 2' },
  { rows: 3, cols: 2, label: '3 × 2' },
  { rows: 3, cols: 3, label: '3 × 3' },
  { rows: 4, cols: 3, label: '4 × 3' },
  { rows: 4, cols: 4, label: '4 × 4' },
];

type ActivePopover =
  | 'style'
  | 'textColor'
  | 'highlight'
  | 'emoji'
  | 'table'
  | 'externalLink'
  | 'stepLink'
  | 'inlineMedia'
  | null;

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value,
  onChangeText,
  placeholder,
  label,
  minHeight = 220,
  attachments = [],
  steps = [],
  currentStepId = null,
}) => {
  const { t } = useTranslation();
  const editorRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);

  const [activePopover, setActivePopover] = useState<ActivePopover>(null);
  const [linkUrlInput, setLinkUrlInput] = useState('https://');
  const [linkTextInput, setLinkTextInput] = useState('');
  const [stepLinkTextInput, setStepLinkTextInput] = useState('');

  const mediaCatalog = buildInlineMediaCatalog(attachments);

  useEffect(() => {
    if (Platform.OS === 'web' && editorRef.current) {
      const isFocused =
        typeof document !== 'undefined' && document.activeElement === editorRef.current;
      if (isFocused) return;
      const sanitized = sanitizeRichTextHtml(value || '');
      if (editorRef.current.innerHTML !== sanitized) {
        editorRef.current.innerHTML = sanitized;
      }
    }
  }, [value]);

  const saveSelection = () => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current) {
      const range = sel.getRangeAt(0);
      if (editorRef.current.contains(range.commonAncestorContainer)) {
        savedRangeRef.current = range.cloneRange();
      }
    }
  };

  const restoreSelection = () => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    editorRef.current?.focus();
    const sel = window.getSelection();
    if (sel && savedRangeRef.current) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  };

  const syncHtml = () => {
    if (Platform.OS === 'web' && editorRef.current) {
      onChangeText(sanitizeRichTextHtml(editorRef.current.innerHTML));
    }
  };

  const executeCommand = (command: string, arg: string | undefined = undefined) => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      restoreSelection();
      if (command === 'hiliteColor') {
        try {
          document.execCommand('hiliteColor', false, arg);
        } catch {
          document.execCommand('backColor', false, arg);
        }
      } else {
        document.execCommand(command, false, arg);
      }
      syncHtml();
    }
  };

  const insertHtmlAtCursor = (htmlSnippet: string) => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      restoreSelection();
      document.execCommand('insertHTML', false, htmlSnippet);
      syncHtml();
    } else {
      const prefix = value ? `${value}\n` : '';
      onChangeText(`${prefix}${htmlSnippet}`);
    }
  };

  const openPopover = (next: ActivePopover) => {
    saveSelection();
    if (next === 'externalLink') {
      setLinkUrlInput('https://');
      setLinkTextInput('');
    } else if (next === 'stepLink') {
      setStepLinkTextInput('');
    }
    setActivePopover((prev) => (prev === next ? null : next));
  };

  const handleInsertTable = (rows: number, cols: number) => {
    const headerCells = Array.from({ length: cols }, (_, c) => `<th>Coluna ${c + 1}</th>`).join('');
    const bodyRows = Array.from({ length: Math.max(1, rows - 1) }, () => {
      const cells = Array.from({ length: cols }, () => '<td>Texto</td>').join('');
      return `<tr>${cells}</tr>`;
    }).join('');
    const tableHtml = `<table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table><p><br></p>`;
    insertHtmlAtCursor(tableHtml);
    setActivePopover(null);
  };

  const handleInsertExternalLink = () => {
    const url = linkUrlInput.trim();
    if (!/^https?:\/\/[^\s"'<>]+$/i.test(url)) {
      alert(t('training.editor.invalidExternalUrl'));
      return;
    }
    const labelText = (linkTextInput.trim() || url).replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const safeHref = url.replace(/"/g, '&quot;');
    insertHtmlAtCursor(`<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${labelText}</a>`);
    setActivePopover(null);
  };

  const handleInsertStepLink = (step: StepLinkOption) => {
    const fallbackLabel = t('training.editor.stepLinkDefaultText', {
      num: step.orderIndex + 1,
      title: step.title,
    });
    const labelText = (stepLinkTextInput.trim() || fallbackLabel)
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    insertHtmlAtCursor(
      `<a href="#step-${step.id}" data-step-id="${step.id}">${labelText}</a> `,
    );
    setActivePopover(null);
  };

  const handleInsertInlineMedia = (token: string) => {
    insertHtmlAtCursor(`<p>${token}</p>`);
    setActivePopover(null);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (Platform.OS !== 'web') return;
    const html = e.clipboardData?.getData('text/html');
    if (html) {
      e.preventDefault();
      const safe = sanitizeRichTextHtml(html);
      document.execCommand('insertHTML', false, safe);
      syncHtml();
    }
  };

  const availableTargetSteps = steps.filter((s) => s.id !== currentStepId);

  return (
    <View style={styles.container}>
      {label && <Text style={styles.label}>{label}</Text>}

      {/* Barra de Ferramentas estilo GLPI */}
      <View style={styles.toolbar}>
        {/* Dropdown de Estilo / Cabeçalho */}
        <TouchableOpacity
          style={[styles.dropdownBtn, activePopover === 'style' && styles.toolBtnActive]}
          onPress={() => openPopover('style')}
          accessibilityLabel={t('training.editor.styleHeading')}
        >
          <Text style={styles.toolBtnText}>{t('training.editor.styleNormal')}</Text>
          <Ionicons name="chevron-down" size={12} color={colors.textSecondary} />
        </TouchableOpacity>

        <View style={styles.separator} />

        {/* B / I / U / S */}
        <TouchableOpacity style={styles.toolBtn} onPress={() => executeCommand('bold')}>
          <Text style={[styles.toolBtnText, { fontWeight: '800' }]}>B</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.toolBtn} onPress={() => executeCommand('italic')}>
          <Text style={[styles.toolBtnText, { fontStyle: 'italic', fontWeight: '700' }]}>I</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.toolBtn} onPress={() => executeCommand('underline')}>
          <Text style={[styles.toolBtnText, { textDecorationLine: 'underline', fontWeight: '700' }]}>
            U
          </Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.toolBtn} onPress={() => executeCommand('strikeThrough')}>
          <Text style={[styles.toolBtnText, { textDecorationLine: 'line-through', fontWeight: '700' }]}>
            S
          </Text>
        </TouchableOpacity>

        <View style={styles.separator} />

        {/* Cor do texto e Destaque */}
        <TouchableOpacity
          style={[styles.toolBtn, activePopover === 'textColor' && styles.toolBtnActive]}
          onPress={() => openPopover('textColor')}
          accessibilityLabel={t('training.editor.textColor')}
        >
          <Text style={[styles.toolBtnText, { fontWeight: '700', textDecorationLine: 'underline' }]}>
            A
          </Text>
          <Ionicons name="chevron-down" size={11} color={colors.textSecondary} />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.toolBtn, activePopover === 'highlight' && styles.toolBtnActive]}
          onPress={() => openPopover('highlight')}
          accessibilityLabel={t('training.editor.highlightColor')}
        >
          <Ionicons name="color-fill-outline" size={15} color={colors.text} />
          <Ionicons name="chevron-down" size={11} color={colors.textSecondary} />
        </TouchableOpacity>

        <View style={styles.separator} />

        {/* Listas e Alinhamentos */}
        <TouchableOpacity style={styles.toolBtn} onPress={() => executeCommand('insertUnorderedList')}>
          <Ionicons name="list-outline" size={16} color={colors.text} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.toolBtn} onPress={() => executeCommand('insertOrderedList')}>
          <Text style={[styles.toolBtnText, { fontWeight: '700' }]}>1.</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.toolBtn} onPress={() => executeCommand('justifyLeft')}>
          <Ionicons name="reorder-three-outline" size={16} color={colors.text} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.toolBtn} onPress={() => executeCommand('justifyCenter')}>
          <Ionicons name="menu-outline" size={16} color={colors.text} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.toolBtn} onPress={() => executeCommand('justifyRight')}>
          <Ionicons name="filter-outline" size={15} color={colors.text} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.toolBtn} onPress={() => executeCommand('outdent')}>
          <Ionicons name="return-up-back-outline" size={15} color={colors.text} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.toolBtn} onPress={() => executeCommand('indent')}>
          <Ionicons name="return-down-forward-outline" size={15} color={colors.text} />
        </TouchableOpacity>

        <View style={styles.separator} />

        {/* Blocos ricos: Citação, Código, Emoji, Tabela, Linha */}
        <TouchableOpacity
          style={styles.toolBtn}
          onPress={() => executeCommand('formatBlock', '<blockquote>')}
          accessibilityLabel={t('training.editor.quote')}
        >
          <Ionicons name="chatbox-ellipses-outline" size={15} color={colors.text} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.toolBtn}
          onPress={() => executeCommand('formatBlock', '<pre>')}
          accessibilityLabel={t('training.editor.codeBlock')}
        >
          <Ionicons name="code-slash-outline" size={15} color={colors.text} />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.toolBtn, activePopover === 'emoji' && styles.toolBtnActive]}
          onPress={() => openPopover('emoji')}
          accessibilityLabel={t('training.editor.emoji')}
        >
          <Ionicons name="happy-outline" size={16} color={colors.text} />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.toolBtn, activePopover === 'table' && styles.toolBtnActive]}
          onPress={() => openPopover('table')}
          accessibilityLabel={t('training.editor.table')}
        >
          <Ionicons name="grid-outline" size={15} color={colors.text} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.toolBtn}
          onPress={() => insertHtmlAtCursor('<hr><p><br></p>')}
          accessibilityLabel={t('training.editor.divider')}
        >
          <Ionicons name="remove-outline" size={16} color={colors.text} />
        </TouchableOpacity>

        <View style={styles.separator} />

        {/* Link Externo / Link de Etapa / Inserir Mídia no Texto */}
        <TouchableOpacity
          style={[styles.toolBtn, activePopover === 'externalLink' && styles.toolBtnActive]}
          onPress={() => openPopover('externalLink')}
          accessibilityLabel={t('training.editor.externalLink')}
        >
          <Ionicons name="link-outline" size={16} color={colors.primaryHover} />
        </TouchableOpacity>

        {steps.length > 0 && (
          <TouchableOpacity
            style={[styles.toolBtnLabeled, activePopover === 'stepLink' && styles.toolBtnActive]}
            onPress={() => openPopover('stepLink')}
            accessibilityLabel={t('training.editor.stepLink')}
          >
            <Ionicons name="git-branch-outline" size={15} color={colors.primaryHover} />
            <Text style={styles.toolBtnLabeledText}>{t('training.editor.stepLinkShort')}</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={[styles.toolBtnLabeled, activePopover === 'inlineMedia' && styles.toolBtnActive]}
          onPress={() => openPopover('inlineMedia')}
          accessibilityLabel={t('training.editor.insertInlineMedia')}
        >
          <Ionicons name="image-outline" size={15} color={colors.primaryHover} />
          <Text style={styles.toolBtnLabeledText}>{t('training.editor.inlineMediaShort')}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.toolBtn}
          onPress={() => executeCommand('removeFormat')}
          accessibilityLabel={t('training.editor.clearFormat')}
        >
          <Ionicons name="refresh-outline" size={15} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* Popovers Inline de Estilo / Cores / Emojis / Tabela */}
      {activePopover === 'style' && (
        <View style={styles.inlinePopover}>
          {(
            [
              { tag: '<p>', label: t('training.editor.styleNormal') },
              { tag: '<h1>', label: t('training.editor.styleH1') },
              { tag: '<h2>', label: t('training.editor.styleH2') },
              { tag: '<h3>', label: t('training.editor.styleH3') },
              { tag: '<blockquote>', label: t('training.editor.quote') },
              { tag: '<pre>', label: t('training.editor.codeBlock') },
            ] as const
          ).map((item) => (
            <TouchableOpacity
              key={item.tag}
              style={styles.popoverOptionBtn}
              onPress={() => {
                executeCommand('formatBlock', item.tag);
                setActivePopover(null);
              }}
            >
              <Text style={styles.popoverOptionText}>{item.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {activePopover === 'textColor' && (
        <View style={styles.inlinePopover}>
          {TEXT_COLOR_SWATCHES.map((hex) => (
            <TouchableOpacity
              key={hex}
              style={[styles.swatchBtn, { backgroundColor: hex }]}
              onPress={() => {
                executeCommand('foreColor', hex);
                setActivePopover(null);
              }}
            />
          ))}
        </View>
      )}

      {activePopover === 'highlight' && (
        <View style={styles.inlinePopover}>
          {HIGHLIGHT_SWATCHES.map((hex) => (
            <TouchableOpacity
              key={hex}
              style={[styles.swatchBtn, { backgroundColor: hex }]}
              onPress={() => {
                executeCommand('hiliteColor', hex);
                setActivePopover(null);
              }}
            />
          ))}
          <TouchableOpacity
            style={styles.popoverOptionBtn}
            onPress={() => {
              executeCommand('hiliteColor', 'transparent');
              setActivePopover(null);
            }}
          >
            <Text style={styles.popoverOptionText}>{t('training.editor.clearHighlight')}</Text>
          </TouchableOpacity>
        </View>
      )}

      {activePopover === 'emoji' && (
        <View style={styles.inlinePopover}>
          {QUICK_EMOJIS.map((emoji) => (
            <TouchableOpacity
              key={emoji}
              style={styles.emojiBtn}
              onPress={() => {
                insertHtmlAtCursor(emoji);
                setActivePopover(null);
              }}
            >
              <Text style={styles.emojiText}>{emoji}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {activePopover === 'table' && (
        <View style={styles.inlinePopover}>
          <Text style={styles.popoverLabel}>{t('training.editor.selectTableSize')}:</Text>
          {TABLE_PRESETS.map((preset) => (
            <TouchableOpacity
              key={preset.label}
              style={styles.popoverOptionBtn}
              onPress={() => handleInsertTable(preset.rows, preset.cols)}
            >
              <Text style={styles.popoverOptionText}>{preset.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Área WYSIWYG (Web) / Input Multimodal (Mobile) */}
      {Platform.OS === 'web' ? (
        <div
          ref={editorRef as React.RefObject<HTMLDivElement>}
          contentEditable
          suppressContentEditableWarning
          onInput={syncHtml}
          onBlur={saveSelection}
          onKeyUp={saveSelection}
          onMouseUp={saveSelection}
          onPaste={handlePaste}
          data-placeholder={placeholder || t('training.editor.placeholder')}
          className="sg-rich-editor"
          style={{
            minHeight,
            maxHeight: 520,
            padding: 16,
            outline: 'none',
            backgroundColor: colors.surface,
            border: `1px solid ${colors.border}`,
            borderBottomLeftRadius: 6,
            borderBottomRightRadius: 6,
            color: colors.text,
            fontSize: 14,
            lineHeight: 1.65,
            fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
            overflowY: 'auto',
          }}
        />
      ) : (
        <TextInput
          style={[styles.mobileInput, { minHeight }]}
          multiline
          textAlignVertical="top"
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder || t('training.editor.placeholder')}
          placeholderTextColor={colors.textMuted}
        />
      )}

      {/* Dica rápida sobre mídias inline quando há anexos visuais */}
      {mediaCatalog.length > 0 && (
        <View style={styles.mediaHintBar}>
          <Ionicons name="sparkles-outline" size={14} color={colors.primaryHover} />
          <Text style={styles.mediaHintText}>
            {t('training.editor.inlineMediaHint', {
              tokens: mediaCatalog.map((m) => m.token).join(', '),
            })}
          </Text>
        </View>
      )}

      {/* Modal: Link Externo */}
      <Modal
        visible={activePopover === 'externalLink'}
        transparent
        animationType="fade"
        onRequestClose={() => setActivePopover(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('training.editor.externalLinkTitle')}</Text>
            <Text style={styles.modalDesc}>{t('training.editor.externalLinkDesc')}</Text>

            <Text style={styles.fieldLabel}>{t('training.editor.linkUrlLabel')}</Text>
            <TextInput
              style={styles.modalInput}
              value={linkUrlInput}
              onChangeText={setLinkUrlInput}
              placeholder="https://exemplo.com"
              autoCapitalize="none"
              keyboardType="url"
            />

            <Text style={styles.fieldLabel}>{t('training.editor.linkLabelOptional')}</Text>
            <TextInput
              style={styles.modalInput}
              value={linkTextInput}
              onChangeText={setLinkTextInput}
              placeholder={t('training.editor.linkLabelPlaceholder')}
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setActivePopover(null)}
              >
                <Text style={styles.modalCancelText}>{t('common.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalConfirmBtn} onPress={handleInsertExternalLink}>
                <Text style={styles.modalConfirmText}>{t('training.editor.insertAction')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal: Link para Etapa */}
      <Modal
        visible={activePopover === 'stepLink'}
        transparent
        animationType="fade"
        onRequestClose={() => setActivePopover(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('training.editor.stepLinkTitle')}</Text>
            <Text style={styles.modalDesc}>{t('training.editor.stepLinkDesc')}</Text>

            <Text style={styles.fieldLabel}>{t('training.editor.linkLabelOptional')}</Text>
            <TextInput
              style={styles.modalInput}
              value={stepLinkTextInput}
              onChangeText={setStepLinkTextInput}
              placeholder={t('training.editor.stepLinkLabelPlaceholder')}
            />

            <ScrollView style={styles.modalScroll}>
              {availableTargetSteps.length === 0 ? (
                <Text style={styles.emptyModalText}>{t('training.editor.noOtherSteps')}</Text>
              ) : (
                availableTargetSteps.map((step) => (
                  <TouchableOpacity
                    key={step.id}
                    style={styles.pickRow}
                    onPress={() => handleInsertStepLink(step)}
                  >
                    <View style={styles.pickBadge}>
                      <Text style={styles.pickBadgeText}>{step.orderIndex + 1}</Text>
                    </View>
                    <Text style={styles.pickRowTitle} numberOfLines={2}>
                      {step.title}
                    </Text>
                    <Ionicons name="arrow-forward-circle-outline" size={18} color={colors.primary} />
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setActivePopover(null)}
              >
                <Text style={styles.modalCancelText}>{t('common.close')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal: Inserir Mídia da Etapa no Texto */}
      <Modal
        visible={activePopover === 'inlineMedia'}
        transparent
        animationType="fade"
        onRequestClose={() => setActivePopover(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('training.editor.inlineMediaTitle')}</Text>
            <Text style={styles.modalDesc}>{t('training.editor.inlineMediaDesc')}</Text>

            <ScrollView style={styles.modalScroll}>
              {mediaCatalog.length === 0 ? (
                <Text style={styles.emptyModalText}>{t('training.editor.noVisualMediaYet')}</Text>
              ) : (
                mediaCatalog.map((entry) => (
                  <TouchableOpacity
                    key={entry.attachment.id}
                    style={styles.pickRow}
                    onPress={() => handleInsertInlineMedia(entry.token)}
                  >
                    <Ionicons
                      name={entry.attachment.file_type === 'video' ? 'videocam-outline' : 'image-outline'}
                      size={20}
                      color={colors.primaryHover}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.pickRowTitle} numberOfLines={1}>
                        {entry.attachment.file_name}
                      </Text>
                      <Text style={styles.tokenPreview}>{entry.token}</Text>
                    </View>
                    <Ionicons name="add-circle-outline" size={20} color={colors.primary} />
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setActivePopover(null)}
              >
                <Text style={styles.modalCancelText}>{t('common.close')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: 8,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 6,
  },
  toolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: '#F3F4F6',
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: colors.border,
    padding: 6,
    gap: 4,
    alignItems: 'center',
  },
  dropdownBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    minWidth: 30,
    justifyContent: 'center',
  },
  toolBtnLabeled: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FCD34D',
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  toolBtnLabeledText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryHover,
  },
  toolBtnActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  toolBtnText: {
    fontSize: 13,
    color: colors.text,
  },
  separator: {
    width: 1,
    height: 20,
    backgroundColor: colors.border,
    marginHorizontal: 3,
  },
  inlinePopover: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    padding: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: colors.border,
  },
  popoverLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    marginRight: 4,
  },
  popoverOptionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 4,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  popoverOptionText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text,
  },
  swatchBtn: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  emojiBtn: {
    padding: 4,
    borderRadius: 4,
    backgroundColor: '#F8FAFC',
  },
  emojiText: {
    fontSize: 17,
  },
  mobileInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
    padding: 12,
    fontSize: 14,
    color: colors.text,
    lineHeight: 20,
  },
  mediaHintBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: 6,
  },
  mediaHintText: {
    flex: 1,
    fontSize: 12,
    color: colors.primaryHover,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: colors.surface,
    borderRadius: 8,
    padding: 18,
    gap: 10,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
  },
  modalDesc: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text,
    marginTop: 4,
  },
  modalInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 5,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    color: colors.text,
  },
  modalScroll: {
    maxHeight: 240,
  },
  emptyModalText: {
    fontSize: 13,
    color: colors.textSecondary,
    fontStyle: 'italic',
    paddingVertical: 12,
  },
  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 6,
    marginBottom: 8,
    backgroundColor: '#F8FAFC',
  },
  pickBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryHover,
  },
  pickRowTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  tokenPreview: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryHover,
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 6,
  },
  modalCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modalCancelText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  modalConfirmBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },
  modalConfirmText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textInverse,
  },
});
