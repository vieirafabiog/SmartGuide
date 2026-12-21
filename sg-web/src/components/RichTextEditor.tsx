// ==============================================================================
// Componente: RichTextEditor (Editor de Documentos Corporativo estilo Word)
// Suporta família/tamanho de fonte, H1-H4, negrito/itálico/sublinhado/tachado/
// subscrito/sobrescrito, paletas de cor e marca-texto, alinhamento e recuo,
// listas, checklists, caixas de destaque (callouts), tabelas customizadas +
// adicionar linha/coluna, código, citações, YouTube/Vimeo embed, mídia inline,
// links externos e entre etapas, localizar/substituir, preview ao vivo,
// modo foco tela cheia e estatísticas de palavras/leitura.
// ==============================================================================

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../context/ThemeContext';
import type { AppTheme } from '../constants/theme';
import { showAlert } from '../utils/dialog';
import type { StepAttachment } from '../types/database';
import { sanitizeRichTextHtml } from '../utils/htmlSanitizer';
import { buildInlineMediaCatalog } from '../utils/inlineMedia';
import { RichTextViewer } from './RichTextViewer';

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

const FONT_FAMILIES = [
  { label: 'Padrão (Roboto)', value: 'Roboto, sans-serif' },
  { label: 'Sans-Serif', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Serif (Editorial)', value: 'Georgia, serif' },
  { label: 'Monospace', value: 'Courier New, monospace' },
];

const FONT_SIZES = [
  { label: '12 px', execVal: '2', px: '12px' },
  { label: '14 px', execVal: '3', px: '14px' },
  { label: '16 px', execVal: '4', px: '16px' },
  { label: '18 px', execVal: '4', px: '18px' },
  { label: '22 px', execVal: '5', px: '22px' },
  { label: '28 px', execVal: '6', px: '28px' },
  { label: '34 px', execVal: '7', px: '34px' },
];

const TEXT_COLOR_SWATCHES = [
  '#111C2A',
  '#334155',
  '#64748B',
  '#DC2626',
  '#EA580C',
  '#D97706',
  '#CA8A04',
  '#16A34A',
  '#0D9488',
  '#2563EB',
  '#4F46E5',
  '#7C3AED',
  '#DB2777',
  '#FFFFFF',
];

const HIGHLIGHT_SWATCHES = [
  '#FEF08A',
  '#FDE68A',
  '#FED7AA',
  '#BBF7D0',
  '#BFDBFE',
  '#DDD6FE',
  '#FBCFE8',
  '#E2E8F0',
];

const QUICK_EMOJIS = [
  '✅', '⚠️', '❗', '💡', '📌', '👉', '🔧', '🛠️',
  '📋', '📄', '🔍', '🚀', '🔒', '👍', '🎯', '⏱️',
];

type ActivePopover =
  | 'style'
  | 'fontFamily'
  | 'fontSize'
  | 'textColor'
  | 'highlight'
  | 'callout'
  | 'table'
  | 'externalLink'
  | 'stepLink'
  | 'inlineMedia'
  | 'videoEmbed'
  | 'emoji'
  | null;

function stripHtmlForStats(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value,
  onChangeText,
  placeholder,
  label,
  minHeight = 320,
  attachments = [],
  steps = [],
  currentStepId = null,
}) => {
  const { theme: colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { t } = useTranslation();

  const editorRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);

  const [activePopover, setActivePopover] = useState<ActivePopover>(null);
  const [linkUrlInput, setLinkUrlInput] = useState('https://');
  const [linkTextInput, setLinkTextInput] = useState('');
  const [stepLinkTextInput, setStepLinkTextInput] = useState('');
  const [videoEmbedUrl, setVideoEmbedUrl] = useState('');
  const [customRows, setCustomRows] = useState('3');
  const [customCols, setCustomCols] = useState('3');

  const [showFindReplace, setShowFindReplace] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [previewMode, setPreviewMode] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  const mediaCatalog = buildInlineMediaCatalog(attachments);

  const stats = useMemo(() => {
    const plain = stripHtmlForStats(value || '');
    const words = plain ? plain.split(' ').filter(Boolean).length : 0;
    const chars = plain.length;
    const minutes = Math.max(1, Math.ceil(words / 200));
    return { words, chars, minutes };
  }, [value]);

  useEffect(() => {
    if (Platform.OS === 'web' && editorRef.current && !previewMode) {
      const isFocused =
        typeof document !== 'undefined' && document.activeElement === editorRef.current;
      if (isFocused) return;
      const sanitized = sanitizeRichTextHtml(value || '');
      if (editorRef.current.innerHTML !== sanitized) {
        editorRef.current.innerHTML = sanitized;
      }
    }
  }, [value, previewMode, fullscreen]);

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
      const raw = editorRef.current.innerHTML;
      const clean = sanitizeRichTextHtml(raw);
      onChangeText(clean);
    }
  };

  const runCommand = (cmd: string, arg?: string) => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    restoreSelection();
    document.execCommand(cmd, false, arg);
    saveSelection();
    syncHtml();
  };

  const insertHtmlAtCursor = (html: string) => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      onChangeText((value || '') + html);
      return;
    }
    restoreSelection();
    document.execCommand('insertHTML', false, html);
    saveSelection();
    syncHtml();
  };

  const applyInlineStyle = (styleRule: string) => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const selectedText = sel.toString();
    if (!selectedText) {
      insertHtmlAtCursor(`<span style="${styleRule}">&nbsp;</span>`);
      return;
    }
    const escaped = selectedText.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    insertHtmlAtCursor(`<span style="${styleRule}">${escaped}</span>`);
  };

  const handleInsertCallout = (tone: 'info' | 'warning' | 'success' | 'danger') => {
    const titles: Record<typeof tone, string> = {
      info: 'Informação:',
      warning: 'Atenção:',
      success: 'Boa prática:',
      danger: 'Importante / Risco:',
    };
    insertHtmlAtCursor(
      `<div data-callout="${tone}"><strong>${titles[tone]}</strong> Digite o destaque aqui...</div><p><br></p>`,
    );
    setActivePopover(null);
  };

  const handleInsertChecklist = () => {
    insertHtmlAtCursor(
      `<ul data-checklist="true"><li data-checked="false">Item de verificação 1</li><li data-checked="false">Item de verificação 2</li></ul><p><br></p>`,
    );
  };

  const handleInsertTable = (rows: number, cols: number) => {
    const safeR = Math.min(20, Math.max(1, rows));
    const safeC = Math.min(10, Math.max(1, cols));
    const headerCells = Array.from({ length: safeC }, (_, c) => `<th>Coluna ${c + 1}</th>`).join('');
    const bodyRows = Array.from({ length: Math.max(1, safeR - 1) }, () => {
      const cells = Array.from({ length: safeC }, () => '<td>Texto</td>').join('');
      return `<tr>${cells}</tr>`;
    }).join('');
    insertHtmlAtCursor(
      `<table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table><p><br></p>`,
    );
    setActivePopover(null);
  };

  const handleAddTableRow = () => {
    if (Platform.OS !== 'web' || !editorRef.current) return;
    const tables = editorRef.current.querySelectorAll('table');
    const table = tables[tables.length - 1];
    if (!table) return;
    const tbody = table.querySelector('tbody') || table;
    const colCount = table.querySelector('tr')?.children.length || 2;
    const tr = document.createElement('tr');
    for (let i = 0; i < colCount; i += 1) {
      const td = document.createElement('td');
      td.textContent = 'Texto';
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
    syncHtml();
  };

  const handleAddTableCol = () => {
    if (Platform.OS !== 'web' || !editorRef.current) return;
    const tables = editorRef.current.querySelectorAll('table');
    const table = tables[tables.length - 1];
    if (!table) return;
    table.querySelectorAll('tr').forEach((tr, rIdx) => {
      const cell = document.createElement(rIdx === 0 ? 'th' : 'td');
      cell.textContent = rIdx === 0 ? `Coluna ${tr.children.length + 1}` : 'Texto';
      tr.appendChild(cell);
    });
    syncHtml();
  };

  const handleInsertExternalLink = () => {
    const url = linkUrlInput.trim();
    if (!/^https?:\/\/[^\s"'<>]+$/i.test(url)) {
      showAlert(t('common.error'), t('training.editor.invalidExternalUrl'));
      return;
    }
    const labelText = (linkTextInput.trim() || url).replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const safeHref = url.replace(/"/g, '&quot;');
    insertHtmlAtCursor(`<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${labelText}</a> `);
    setActivePopover(null);
  };

  const handleInsertVideoEmbed = () => {
    const url = videoEmbedUrl.trim();
    if (!/^https?:\/\/(www\.)?(youtube\.com|youtu\.be|vimeo\.com)\//i.test(url)) {
      showAlert(t('common.error'), t('editor.invalidVideoUrl'));
      return;
    }
    const safeUrl = url.replace(/"/g, '&quot;');
    insertHtmlAtCursor(`<div data-video-embed="${safeUrl}">Vídeo: ${safeUrl}</div><p><br></p>`);
    setVideoEmbedUrl('');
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
    insertHtmlAtCursor(`<a href="#step-${step.id}" data-step-id="${step.id}">${labelText}</a> `);
    setActivePopover(null);
  };

  const handleReplaceAll = () => {
    if (!findText) return;
    const escaped = findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const updated = (value || '').replace(new RegExp(escaped, 'gi'), replaceText);
    onChangeText(sanitizeRichTextHtml(updated));
    if (editorRef.current) {
      editorRef.current.innerHTML = sanitizeRichTextHtml(updated);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (Platform.OS !== 'web') return;
    const html = e.clipboardData?.getData('text/html');
    if (html) {
      e.preventDefault();
      document.execCommand('insertHTML', false, sanitizeRichTextHtml(html));
      syncHtml();
    }
  };

  const togglePopover = (next: ActivePopover) => {
    saveSelection();
    setActivePopover((prev) => (prev === next ? null : next));
  };

  const otherSteps = steps.filter((s) => s.id !== currentStepId);

  const ToolBtn = ({
    icon,
    text,
    active,
    onPress,
    title,
  }: {
    icon?: keyof typeof Ionicons.glyphMap;
    text?: string;
    active?: boolean;
    onPress: () => void;
    title?: string;
  }) => (
    <TouchableOpacity
      onPress={onPress}
      accessibilityLabel={title || text}
      style={[
        styles.tBtn,
        active && { backgroundColor: colors.primaryContainer, borderColor: colors.primary },
      ]}
    >
      {icon ? (
        <Ionicons
          name={icon}
          size={15}
          color={active ? colors.onPrimaryContainer : colors.textPrimary}
        />
      ) : null}
      {text ? (
        <Text
          style={[
            styles.tBtnText,
            { color: active ? colors.onPrimaryContainer : colors.textPrimary },
          ]}
        >
          {text}
        </Text>
      ) : null}
    </TouchableOpacity>
  );

  const editorBody = (
    <View style={[styles.shell, fullscreen && styles.shellFullscreen]}>
      {/* Ribbon Row 1: History, Typography, Inline styles */}
      <View style={styles.toolbarRow}>
        <ToolBtn icon="arrow-undo-outline" title="Desfazer" onPress={() => runCommand('undo')} />
        <ToolBtn icon="arrow-redo-outline" title="Refazer" onPress={() => runCommand('redo')} />
        <View style={styles.sep} />

        <ToolBtn
          text="Estilo ▾"
          active={activePopover === 'style'}
          onPress={() => togglePopover('style')}
        />
        <ToolBtn
          text="Fonte ▾"
          active={activePopover === 'fontFamily'}
          onPress={() => togglePopover('fontFamily')}
        />
        <ToolBtn
          text="Tam. ▾"
          active={activePopover === 'fontSize'}
          onPress={() => togglePopover('fontSize')}
        />
        <View style={styles.sep} />

        <ToolBtn text="B" title="Negrito" onPress={() => runCommand('bold')} />
        <ToolBtn text="I" title="Itálico" onPress={() => runCommand('italic')} />
        <ToolBtn text="U" title="Sublinhado" onPress={() => runCommand('underline')} />
        <ToolBtn text="S" title="Tachado" onPress={() => runCommand('strikeThrough')} />
        <ToolBtn text="x₂" title="Subscrito" onPress={() => runCommand('subscript')} />
        <ToolBtn text="x²" title="Sobrescrito" onPress={() => runCommand('superscript')} />
        <ToolBtn
          icon="code-slash-outline"
          title="Código inline"
          onPress={() => {
            const sel = typeof window !== 'undefined' ? window.getSelection()?.toString() : '';
            const safe = (sel || 'código')
              .replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;');
            insertHtmlAtCursor(`<code>${safe}</code>`);
          }}
        />
        <ToolBtn
          icon="color-wand-outline"
          title="Limpar formatação"
          onPress={() => runCommand('removeFormat')}
        />
      </View>

      {/* Ribbon Row 2: Colors, Alignment, Indentation, Lists */}
      <View style={styles.toolbarRow}>
        <ToolBtn
          text="A ▾"
          title="Cor do texto"
          active={activePopover === 'textColor'}
          onPress={() => togglePopover('textColor')}
        />
        <ToolBtn
          icon="color-fill-outline"
          title="Marca-texto"
          active={activePopover === 'highlight'}
          onPress={() => togglePopover('highlight')}
        />
        <View style={styles.sep} />

        <ToolBtn icon="reorder-three-outline" title="Esquerda" onPress={() => runCommand('justifyLeft')} />
        <ToolBtn icon="menu-outline" title="Centro" onPress={() => runCommand('justifyCenter')} />
        <ToolBtn icon="filter-outline" title="Direita" onPress={() => runCommand('justifyRight')} />
        <ToolBtn icon="reorder-four-outline" title="Justificar" onPress={() => runCommand('justifyFull')} />
        <View style={styles.sep} />

        <ToolBtn icon="return-up-back-outline" title="Diminuir recuo" onPress={() => runCommand('outdent')} />
        <ToolBtn icon="return-down-forward-outline" title="Aumentar recuo" onPress={() => runCommand('indent')} />
        <ToolBtn icon="list-outline" title="Lista" onPress={() => runCommand('insertUnorderedList')} />
        <ToolBtn text="1." title="Lista numerada" onPress={() => runCommand('insertOrderedList')} />
        <ToolBtn icon="checkbox-outline" title="Checklist" onPress={handleInsertChecklist} />
        <ToolBtn
          icon="chatbox-outline"
          title="Citação"
          onPress={() => runCommand('formatBlock', 'blockquote')}
        />
        <ToolBtn
          icon="terminal-outline"
          title="Bloco de código"
          onPress={() => insertHtmlAtCursor('<pre><code>// Código aqui</code></pre><p><br></p>')}
        />
        <ToolBtn icon="remove-outline" title="Linha divisória" onPress={() => runCommand('insertHorizontalRule')} />
      </View>

      {/* Ribbon Row 3: Rich blocks, Media, Find & Replace, Preview, Fullscreen */}
      <View style={styles.toolbarRow}>
        <ToolBtn
          icon="alert-circle-outline"
          text="Destaque"
          active={activePopover === 'callout'}
          onPress={() => togglePopover('callout')}
        />
        <ToolBtn
          icon="grid-outline"
          text="Tabela"
          active={activePopover === 'table'}
          onPress={() => togglePopover('table')}
        />
        <ToolBtn
          icon="link-outline"
          text="Link"
          active={activePopover === 'externalLink'}
          onPress={() => {
            setLinkUrlInput('https://');
            setLinkTextInput('');
            togglePopover('externalLink');
          }}
        />
        {otherSteps.length > 0 ? (
          <ToolBtn
            icon="git-branch-outline"
            text="Etapa"
            active={activePopover === 'stepLink'}
            onPress={() => {
              setStepLinkTextInput('');
              togglePopover('stepLink');
            }}
          />
        ) : null}
        <ToolBtn
          icon="images-outline"
          text={`Mídia (${mediaCatalog.length})`}
          active={activePopover === 'inlineMedia'}
          onPress={() => togglePopover('inlineMedia')}
        />
        <ToolBtn
          icon="logo-youtube"
          text="Vídeo"
          active={activePopover === 'videoEmbed'}
          onPress={() => togglePopover('videoEmbed')}
        />
        <ToolBtn
          icon="happy-outline"
          active={activePopover === 'emoji'}
          onPress={() => togglePopover('emoji')}
        />

        <View style={{ flex: 1 }} />

        <ToolBtn
          icon="search-outline"
          active={showFindReplace}
          onPress={() => setShowFindReplace((v) => !v)}
        />
        <ToolBtn
          icon={previewMode ? 'create-outline' : 'eye-outline'}
          text={previewMode ? 'Editar' : 'Preview'}
          active={previewMode}
          onPress={() => setPreviewMode((v) => !v)}
        />
        <ToolBtn
          icon={fullscreen ? 'contract-outline' : 'expand-outline'}
          active={fullscreen}
          onPress={() => setFullscreen((v) => !v)}
        />
      </View>

      {/* Contextual Popovers */}
      {activePopover === 'style' ? (
        <View style={styles.popoverBar}>
          {[
            { label: 'Parágrafo', tag: 'p' },
            { label: 'Título 1 (H1)', tag: 'h1' },
            { label: 'Título 2 (H2)', tag: 'h2' },
            { label: 'Título 3 (H3)', tag: 'h3' },
            { label: 'Subtítulo (H4)', tag: 'h4' },
          ].map((item) => (
            <Pressable
              key={item.tag}
              style={styles.popChip}
              onPress={() => {
                runCommand('formatBlock', item.tag);
                setActivePopover(null);
              }}
            >
              <Text style={styles.popChipText}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {activePopover === 'fontFamily' ? (
        <View style={styles.popoverBar}>
          {FONT_FAMILIES.map((f) => (
            <Pressable
              key={f.value}
              style={styles.popChip}
              onPress={() => {
                applyInlineStyle(`font-family:${f.value}`);
                setActivePopover(null);
              }}
            >
              <Text style={[styles.popChipText, { fontFamily: f.value }]}>{f.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {activePopover === 'fontSize' ? (
        <View style={styles.popoverBar}>
          {FONT_SIZES.map((s) => (
            <Pressable
              key={s.px}
              style={styles.popChip}
              onPress={() => {
                applyInlineStyle(`font-size:${s.px}`);
                setActivePopover(null);
              }}
            >
              <Text style={styles.popChipText}>{s.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {activePopover === 'textColor' ? (
        <View style={styles.popoverBar}>
          {TEXT_COLOR_SWATCHES.map((c) => (
            <Pressable
              key={c}
              style={[styles.swatch, { backgroundColor: c }]}
              onPress={() => {
                runCommand('foreColor', c);
                setActivePopover(null);
              }}
            />
          ))}
        </View>
      ) : null}

      {activePopover === 'highlight' ? (
        <View style={styles.popoverBar}>
          {HIGHLIGHT_SWATCHES.map((c) => (
            <Pressable
              key={c}
              style={[styles.swatch, { backgroundColor: c }]}
              onPress={() => {
                runCommand('hiliteColor', c);
                setActivePopover(null);
              }}
            />
          ))}
        </View>
      ) : null}

      {activePopover === 'callout' ? (
        <View style={styles.popoverBar}>
          {(
            [
              { tone: 'info', label: 'Informação' },
              { tone: 'warning', label: 'Atenção' },
              { tone: 'success', label: 'Boa prática' },
              { tone: 'danger', label: 'Crítico / Risco' },
            ] as const
          ).map((item) => (
            <Pressable
              key={item.tone}
              style={styles.popChip}
              onPress={() => handleInsertCallout(item.tone)}
            >
              <Text style={styles.popChipText}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {activePopover === 'table' ? (
        <View style={styles.popoverBar}>
          <Text style={styles.popLabel}>Linhas:</Text>
          <TextInput
            value={customRows}
            onChangeText={setCustomRows}
            keyboardType="numeric"
            style={[styles.miniInput, { width: 48 }]}
          />
          <Text style={styles.popLabel}>Colunas:</Text>
          <TextInput
            value={customCols}
            onChangeText={setCustomCols}
            keyboardType="numeric"
            style={[styles.miniInput, { width: 48 }]}
          />
          <Pressable
            style={[styles.popChip, { backgroundColor: colors.primary, borderColor: colors.primary }]}
            onPress={() => handleInsertTable(Number(customRows) || 3, Number(customCols) || 3)}
          >
            <Text style={[styles.popChipText, { color: colors.onPrimary }]}>Inserir</Text>
          </Pressable>
          <Pressable style={styles.popChip} onPress={handleAddTableRow}>
            <Text style={styles.popChipText}>+ Linha</Text>
          </Pressable>
          <Pressable style={styles.popChip} onPress={handleAddTableCol}>
            <Text style={styles.popChipText}>+ Coluna</Text>
          </Pressable>
        </View>
      ) : null}

      {activePopover === 'externalLink' ? (
        <View style={styles.popoverBar}>
          <TextInput
            value={linkTextInput}
            onChangeText={setLinkTextInput}
            placeholder="Texto do link"
            placeholderTextColor={colors.textMuted}
            style={[styles.miniInput, { flex: 1, minWidth: 130 }]}
          />
          <TextInput
            value={linkUrlInput}
            onChangeText={setLinkUrlInput}
            placeholder="https://..."
            placeholderTextColor={colors.textMuted}
            style={[styles.miniInput, { flex: 1.5, minWidth: 180 }]}
          />
          <Pressable
            style={[styles.popChip, { backgroundColor: colors.primary, borderColor: colors.primary }]}
            onPress={handleInsertExternalLink}
          >
            <Text style={[styles.popChipText, { color: colors.onPrimary }]}>Inserir</Text>
          </Pressable>
        </View>
      ) : null}

      {activePopover === 'videoEmbed' ? (
        <View style={styles.popoverBar}>
          <TextInput
            value={videoEmbedUrl}
            onChangeText={setVideoEmbedUrl}
            placeholder="URL do YouTube ou Vimeo (https://...)"
            placeholderTextColor={colors.textMuted}
            style={[styles.miniInput, { flex: 1, minWidth: 240 }]}
          />
          <Pressable
            style={[styles.popChip, { backgroundColor: colors.primary, borderColor: colors.primary }]}
            onPress={handleInsertVideoEmbed}
          >
            <Text style={[styles.popChipText, { color: colors.onPrimary }]}>Incorporar</Text>
          </Pressable>
        </View>
      ) : null}

      {activePopover === 'stepLink' ? (
        <View style={styles.popoverBar}>
          <TextInput
            value={stepLinkTextInput}
            onChangeText={setStepLinkTextInput}
            placeholder="Texto opcional..."
            placeholderTextColor={colors.textMuted}
            style={[styles.miniInput, { minWidth: 150 }]}
          />
          {otherSteps.map((s) => (
            <Pressable key={s.id} style={styles.popChip} onPress={() => handleInsertStepLink(s)}>
              <Text style={styles.popChipText}>
                {s.orderIndex + 1}. {s.title}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {activePopover === 'inlineMedia' ? (
        <View style={styles.popoverBar}>
          {mediaCatalog.length === 0 ? (
            <Text style={styles.popLabel}>
              Envie imagens ou vídeos na seção de anexos abaixo para inserir no texto.
            </Text>
          ) : (
            mediaCatalog.map((m) => (
              <Pressable
                key={m.token}
                style={styles.popChip}
                onPress={() => {
                  insertHtmlAtCursor(`<p>${m.token}</p>`);
                  setActivePopover(null);
                }}
              >
                <Text style={styles.popChipText}>
                  {m.token} — {m.attachment.file_name}
                </Text>
              </Pressable>
            ))
          )}
        </View>
      ) : null}

      {activePopover === 'emoji' ? (
        <View style={styles.popoverBar}>
          {QUICK_EMOJIS.map((em) => (
            <Pressable
              key={em}
              style={styles.popChip}
              onPress={() => {
                insertHtmlAtCursor(em);
                setActivePopover(null);
              }}
            >
              <Text style={{ fontSize: 16 }}>{em}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {/* Find & Replace Bar */}
      {showFindReplace ? (
        <View style={styles.popoverBar}>
          <TextInput
            value={findText}
            onChangeText={setFindText}
            placeholder="Localizar..."
            placeholderTextColor={colors.textMuted}
            style={[styles.miniInput, { flex: 1, minWidth: 130 }]}
          />
          <TextInput
            value={replaceText}
            onChangeText={setReplaceText}
            placeholder="Substituir por..."
            placeholderTextColor={colors.textMuted}
            style={[styles.miniInput, { flex: 1, minWidth: 130 }]}
          />
          <Pressable
            style={[styles.popChip, { backgroundColor: colors.primary, borderColor: colors.primary }]}
            onPress={handleReplaceAll}
          >
            <Text style={[styles.popChipText, { color: colors.onPrimary }]}>Substituir tudo</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Editor Canvas or Live Preview */}
      {previewMode ? (
        <ScrollView style={[styles.previewArea, { minHeight }]}>
          <RichTextViewer content={value} attachments={attachments} />
        </ScrollView>
      ) : Platform.OS === 'web' ? (
        <View style={[styles.docSurface, { minHeight: fullscreen ? 520 : minHeight }]}>
          <style>{`
            .sg-word-editor {
              outline: none;
              min-height: ${fullscreen ? 480 : minHeight - 24}px;
              font-family: Roboto, -apple-system, BlinkMacSystemFont, sans-serif;
              font-size: 14.5px;
              line-height: 1.65;
              color: ${colors.textPrimary};
            }
            .sg-word-editor:empty::before { content: attr(data-placeholder); color: ${colors.textMuted}; pointer-events: none; }
            .sg-word-editor h1 { font-size: 24px; font-weight: 700; margin: 12px 0 6px; }
            .sg-word-editor h2 { font-size: 20px; font-weight: 700; margin: 10px 0 6px; }
            .sg-word-editor h3 { font-size: 17px; font-weight: 700; color: ${colors.primary}; margin: 8px 0 4px; }
            .sg-word-editor h4 { font-size: 15px; font-weight: 700; margin: 8px 0 4px; }
            .sg-word-editor table { width: 100%; border-collapse: collapse; margin: 10px 0; }
            .sg-word-editor th, .sg-word-editor td { border: 1px solid ${colors.borderDefault}; padding: 8px 10px; }
            .sg-word-editor th { background: ${colors.bgElevated}; font-weight: 700; }
            .sg-word-editor blockquote { border-left: 3px solid ${colors.primary}; padding: 8px 12px; margin: 8px 0; background: ${colors.warnBg}; border-radius: 4px; }
            .sg-word-editor pre { background: #0F172A; color: #E2E8F0; padding: 12px; border-radius: 6px; overflow-x: auto; font-family: monospace; }
            .sg-word-editor div[data-callout] { padding: 10px 14px; border-radius: 6px; border-left: 4px solid ${colors.primary}; background: ${colors.infoLight}; margin: 8px 0; }
            .sg-word-editor div[data-callout="warning"] { border-left-color: #D97706; background: ${colors.warnBg}; }
            .sg-word-editor div[data-callout="success"] { border-left-color: #16A34A; background: ${colors.okBg}; }
            .sg-word-editor div[data-callout="danger"] { border-left-color: #DC2626; background: ${colors.dangerBg}; }
            .sg-word-editor div[data-video-embed] { padding: 10px 12px; border: 1px dashed ${colors.primary}; border-radius: 6px; color: ${colors.primary}; margin: 8px 0; font-size: 13px; }
            .sg-word-editor ul[data-checklist="true"] { list-style: none; padding-left: 4px; }
            .sg-word-editor ul[data-checklist="true"] li::before { content: "☐ "; color: ${colors.primary}; font-weight: bold; }
          `}</style>
          <div
            ref={editorRef}
            className="sg-word-editor"
            contentEditable
            suppressContentEditableWarning
            data-placeholder={placeholder || ''}
            onInput={syncHtml}
            onBlur={saveSelection}
            onKeyUp={saveSelection}
            onMouseUp={saveSelection}
            onPaste={handlePaste}
          />
        </View>
      ) : (
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          multiline
          style={[styles.nativeInput, { minHeight }]}
        />
      )}

      {/* Document Status Bar */}
      <View style={styles.statusBar}>
        <Text style={styles.statusText}>
          {stats.words} palavras · {stats.chars} caracteres · ~{stats.minutes} min de leitura
        </Text>
        <Text style={styles.statusText}>
          {previewMode ? 'Modo visualização' : 'Modo edição'}
        </Text>
      </View>
    </View>
  );

  return (
    <View style={styles.wrapper}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      {fullscreen ? (
        <Modal visible animationType="fade" onRequestClose={() => setFullscreen(false)}>
          <View style={[styles.fullscreenOverlay, { backgroundColor: colors.bgCanvas }]}>
            {editorBody}
          </View>
        </Modal>
      ) : (
        editorBody
      )}
    </View>
  );
};

const createStyles = (colors: AppTheme) =>
  StyleSheet.create({
    wrapper: { marginBottom: 14 },
    label: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textSecondary,
      marginBottom: 6,
    },
    fullscreenOverlay: {
      flex: 1,
      padding: 16,
    },
    shell: {
      borderWidth: 1,
      borderColor: colors.borderDefault,
      borderRadius: 8,
      backgroundColor: colors.bgSurface,
      overflow: 'hidden',
    },
    shellFullscreen: {
      flex: 1,
    },
    toolbarRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 6,
      backgroundColor: colors.bgElevated,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderSubtle,
    },
    sep: {
      width: 1,
      height: 18,
      backgroundColor: colors.borderDefault,
      marginHorizontal: 3,
    },
    tBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      minWidth: 28,
      height: 28,
      paddingHorizontal: 7,
      borderRadius: 5,
      borderWidth: 1,
      borderColor: 'transparent',
      justifyContent: 'center',
    },
    tBtnText: {
      fontSize: 12,
      fontWeight: '700',
    },
    popoverBar: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 8,
      backgroundColor: colors.bgSurface,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderSubtle,
    },
    popLabel: {
      fontSize: 12.5,
      color: colors.textSecondary,
    },
    popChip: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 5,
      borderWidth: 1,
      borderColor: colors.borderDefault,
      backgroundColor: colors.bgInput,
    },
    popChipText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    swatch: {
      width: 22,
      height: 22,
      borderRadius: 4,
      borderWidth: 1,
      borderColor: colors.borderStrong,
    },
    miniInput: {
      height: 30,
      borderWidth: 1,
      borderColor: colors.borderDefault,
      borderRadius: 5,
      paddingHorizontal: 8,
      fontSize: 12.5,
      color: colors.textPrimary,
      backgroundColor: colors.bgInput,
    },
    docSurface: {
      padding: 18,
      backgroundColor: colors.bgSurface,
      flex: 1,
    },
    previewArea: {
      padding: 18,
      backgroundColor: colors.bgSurface,
    },
    nativeInput: {
      padding: 12,
      color: colors.textPrimary,
      fontSize: 14,
      textAlignVertical: 'top',
    },
    statusBar: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 12,
      paddingVertical: 6,
      backgroundColor: colors.bgElevated,
      borderTopWidth: 1,
      borderTopColor: colors.borderSubtle,
    },
    statusText: {
      fontSize: 11.5,
      color: colors.textMuted,
    },
  });
