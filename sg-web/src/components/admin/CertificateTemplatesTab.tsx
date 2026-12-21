import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../context/ThemeContext';
import { translateApiError } from '../../i18n/errorMapper';
import {
  certificatesService,
  type CertificateBorderStyle,
  type CertificateLayout,
  type CertificateTemplate,
} from '../../services/certificates.service';
import { buildCertificateHtml } from '../../services/certificatePdf.service';
import { showAlert, showConfirm } from '../../utils/dialog';
import {
  CoreButton,
  CoreField,
  CoreInput,
  DataTable,
  FilterBar,
  PageHeader,
  SectionCard,
  StatusPill,
  SurfaceCard,
  type DataTableColumn,
} from '../ui/CoreUI';

const LAYOUTS: CertificateLayout[] = ['executive', 'classic', 'modern', 'minimal'];
const BORDERS: CertificateBorderStyle[] = ['double', 'frame', 'accent_top', 'accent_left', 'none'];
const COLOR_PRESETS = ['#D97706', '#1E3A5F', '#0F766E', '#7C3AED', '#B91C1C', '#0F172A', '#FFFFFF'];
const PLACEHOLDERS = [
  '{{holderName}}',
  '{{trainingTitle}}',
  '{{completedDate}}',
  '{{duration}}',
  '{{score}}',
  '{{code}}',
];

export function CertificateTemplatesTab() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const isWide = width >= 1060;

  const [viewMode, setViewMode] = useState<'list' | 'editor'>('list');
  const [templates, setTemplates] = useState<CertificateTemplate[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [previewWidth, setPreviewWidth] = useState(520);
  const [saving, setSaving] = useState(false);

  // Editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [layout, setLayout] = useState<CertificateLayout>('executive');
  const [borderStyle, setBorderStyle] = useState<CertificateBorderStyle>('double');
  const [primaryColor, setPrimaryColor] = useState('#D97706');
  const [secondaryColor, setSecondaryColor] = useState('#0F172A');
  const [accentColor, setAccentColor] = useState('#F59E0B');
  const [backgroundColor, setBackgroundColor] = useState('#FFFFFF');
  const [textColor, setTextColor] = useState('#111C2A');
  const [titleText, setTitleText] = useState('Certificado de Conclusão');
  const [subtitleText, setSubtitleText] = useState('Certificamos para os devidos fins que');
  const [bodyTemplate, setBodyTemplate] = useState(
    'concluiu com êxito o treinamento "{{trainingTitle}}" em {{completedDate}}, atendendo integralmente aos requisitos estabelecidos.',
  );
  const [footerText, setFooterText] = useState('Documento digital com validação por QR Code.');
  const [signerName, setSignerName] = useState('');
  const [signerRole, setSignerRole] = useState('');
  const [secondarySignerName, setSecondarySignerName] = useState('');
  const [secondarySignerRole, setSecondarySignerRole] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [backgroundImageUrl, setBackgroundImageUrl] = useState('');
  const [showQrCode, setShowQrCode] = useState(true);
  const [showScore, setShowScore] = useState(true);
  const [showDuration, setShowDuration] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await certificatesService.listTemplates({
        search: search.trim() || undefined,
        pageSize: 50,
      });
      setTemplates(res.templates);
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setLoading(false);
    }
  }, [search, t]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 200);
    return () => clearTimeout(timer);
  }, [load]);

  const openEditor = (tpl?: CertificateTemplate) => {
    if (!tpl) {
      setEditingId(null);
      setName('');
      setDescription('');
      setIsDefault(false);
      setLayout('executive');
      setBorderStyle('double');
      setPrimaryColor('#D97706');
      setSecondaryColor('#0F172A');
      setAccentColor('#F59E0B');
      setBackgroundColor('#FFFFFF');
      setTextColor('#111C2A');
      setTitleText('Certificado de Conclusão');
      setSubtitleText('Certificamos para os devidos fins que');
      setBodyTemplate(
        'concluiu com êxito o treinamento "{{trainingTitle}}" em {{completedDate}}, atendendo integralmente aos requisitos estabelecidos.',
      );
      setFooterText('Documento digital com validação por QR Code.');
      setSignerName('');
      setSignerRole('');
      setSecondarySignerName('');
      setSecondarySignerRole('');
      setLogoUrl('');
      setBackgroundImageUrl('');
      setShowQrCode(true);
      setShowScore(true);
      setShowDuration(true);
    } else {
      setEditingId(tpl.id);
      setName(tpl.name);
      setDescription(tpl.description);
      setIsDefault(tpl.isDefault);
      setLayout(tpl.layout);
      setBorderStyle(tpl.borderStyle);
      setPrimaryColor(tpl.primaryColor);
      setSecondaryColor(tpl.secondaryColor);
      setAccentColor(tpl.accentColor);
      setBackgroundColor(tpl.backgroundColor);
      setTextColor(tpl.textColor);
      setTitleText(tpl.titleText);
      setSubtitleText(tpl.subtitleText);
      setBodyTemplate(tpl.bodyTemplate);
      setFooterText(tpl.footerText);
      setSignerName(tpl.signerName || '');
      setSignerRole(tpl.signerRole || '');
      setSecondarySignerName(tpl.secondarySignerName || '');
      setSecondarySignerRole(tpl.secondarySignerRole || '');
      setLogoUrl(tpl.logoUrl || '');
      setBackgroundImageUrl(tpl.backgroundImageUrl || '');
      setShowQrCode(tpl.showQrCode);
      setShowScore(tpl.showScore);
      setShowDuration(tpl.showDuration);
    }
    setViewMode('editor');
  };

  const handleSave = async () => {
    if (!name.trim()) {
      showAlert(t('common.error'), t('common.requiredField'));
      return;
    }
    setSaving(true);
    try {
      const payload: Partial<CertificateTemplate> & { name: string } = {
        name: name.trim(),
        description: description.trim(),
        isDefault,
        layout,
        borderStyle,
        primaryColor,
        secondaryColor,
        accentColor,
        backgroundColor,
        textColor,
        titleText: titleText.trim() || 'Certificado de Conclusão',
        subtitleText: subtitleText.trim(),
        bodyTemplate: bodyTemplate.trim(),
        footerText: footerText.trim(),
        signerName: signerName.trim() || null,
        signerRole: signerRole.trim() || null,
        secondarySignerName: secondarySignerName.trim() || null,
        secondarySignerRole: secondarySignerRole.trim() || null,
        logoUrl: logoUrl.trim() || null,
        backgroundImageUrl: backgroundImageUrl.trim() || null,
        showQrCode,
        showScore,
        showDuration,
      };
      if (editingId) {
        await certificatesService.updateTemplate(editingId, payload);
      } else {
        await certificatesService.createTemplate(payload);
      }
      showAlert(t('common.success'), t('common.save'));
      setViewMode('list');
      await load();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (tpl: CertificateTemplate) => {
    showConfirm(t('common.delete'), `"${tpl.name}"?`, async () => {
      try {
        await certificatesService.deleteTemplate(tpl.id);
        await load();
      } catch (err) {
        showAlert(t('common.error'), translateApiError(err));
      }
    });
  };

  const previewHtml = useMemo(() => {
    return buildCertificateHtml(
      {
        code: 'SG-DEMO-2026-99AB',
        holderName: 'Maria Clara Oliveira',
        trainingTitle: 'Segurança Operacional e Procedimentos Corporativos',
        issuerName: 'Smart Guide Corporativo',
        scorePercentage: 95,
        estimatedMinutes: 120,
        issuedAt: new Date().toISOString(),
        templateSnapshot: {
          layout,
          borderStyle,
          primaryColor,
          secondaryColor,
          accentColor,
          backgroundColor,
          textColor,
          titleText,
          subtitleText,
          bodyTemplate,
          footerText,
          signerName: signerName || 'Diretoria de Operações',
          signerRole: signerRole || 'Coordenação de Treinamento',
          secondarySignerName: secondarySignerName || null,
          secondarySignerRole: secondarySignerRole || null,
          logoUrl: logoUrl || null,
          backgroundImageUrl: backgroundImageUrl || null,
          showQrCode,
          showScore,
          showDuration,
        },
      },
      {
        qrSvg:
          '<svg width="78" height="78" viewBox="0 0 24 24"><rect width="24" height="24" fill="#fff"/><path fill="#111c2a" d="M2 2h7v7H2V2zm2 2v3h3V4H4zm11-2h7v7h-7V2zm2 2v3h3V4h-3zM2 15h7v7H2v-7zm2 2v3h3v-3H4zm11-2h2v2h-2v-2zm4 0h3v3h-3v-3zm-4 4h3v3h-3v-3zm5 1h2v2h-2v-2z"/></svg>',
        verifyUrl: 'https://empresa.com/verify/SG-DEMO-2026-99AB',
      },
    );
  }, [
    layout,
    borderStyle,
    primaryColor,
    secondaryColor,
    accentColor,
    backgroundColor,
    textColor,
    titleText,
    subtitleText,
    bodyTemplate,
    footerText,
    signerName,
    signerRole,
    secondarySignerName,
    secondarySignerRole,
    logoUrl,
    backgroundImageUrl,
    showQrCode,
    showScore,
    showDuration,
  ]);

  const openPrintPreview = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const w = window.open('', '_blank', 'width=1140,height=800');
      if (w) {
        w.document.open();
        w.document.write(previewHtml);
        w.document.close();
      }
    }
  };

  if (viewMode === 'editor') {
    const ColorPickerRow = ({
      label,
      val,
      onChange,
    }: {
      label: string;
      val: string;
      onChange: (c: string) => void;
    }) => (
      <CoreField label={label} style={{ flex: 1, minWidth: 160 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <CoreInput value={val} onChangeText={onChange} style={{ width: 96 }} />
          {COLOR_PRESETS.map((hex) => (
            <Pressable
              key={hex}
              onPress={() => onChange(hex)}
              style={{
                width: 22,
                height: 22,
                borderRadius: 4,
                backgroundColor: hex,
                borderWidth: val.toUpperCase() === hex ? 2 : 1,
                borderColor: val.toUpperCase() === hex ? theme.primary : theme.borderStrong,
              }}
            />
          ))}
        </View>
      </CoreField>
    );

    return (
      <View style={{ gap: 14 }}>
        <View style={{ alignItems: 'flex-start' }}>
          <CoreButton
            label={t('common.back')}
            icon="arrow-back"
            size="sm"
            variant="ghost"
            onPress={() => setViewMode('list')}
          />
        </View>

        <PageHeader
          title={editingId ? t('certTemplates.editTitle') : t('certTemplates.createTitle')}
          actions={
            <>
              <CoreButton
                label={t('certTemplates.printPreview')}
                icon="print-outline"
                variant="default"
                onPress={openPrintPreview}
              />
              <CoreButton
                label={saving ? t('common.saving') : t('common.save')}
                icon="save-outline"
                variant="primary"
                disabled={saving}
                onPress={() => void handleSave()}
              />
            </>
          }
        />

        <View style={[styles.editorGrid, !isWide && styles.editorGridStack]}>
          {/* Left: Customization Controls */}
          <View style={{ flex: 1.05, gap: 14, width: '100%' }}>
            <SectionCard title={t('certTemplates.identitySection')} icon="ribbon-outline">
              <CoreField label={t('certTemplates.nameLabel')}>
                <CoreInput value={name} onChangeText={setName} placeholder="Ex.: Certificado NR-35" />
              </CoreField>
              <CoreField label={t('groups.description')}>
                <CoreInput value={description} onChangeText={setDescription} />
              </CoreField>
              <View style={styles.switchRow}>
                <Switch value={isDefault} onValueChange={setIsDefault} />
                <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
                  {t('certTemplates.defaultToggle')}
                </Text>
              </View>
            </SectionCard>

            <SectionCard title={t('certTemplates.visualSection')} icon="color-palette-outline">
              <CoreField label={t('certTemplates.layoutLabel')}>
                <View style={styles.chipRow}>
                  {LAYOUTS.map((l) => (
                    <CoreButton
                      key={l}
                      label={t(`certTemplates.layouts.${l}`)}
                      size="sm"
                      variant={layout === l ? 'primary' : 'default'}
                      onPress={() => setLayout(l)}
                    />
                  ))}
                </View>
              </CoreField>

              <CoreField label={t('certTemplates.borderLabel')}>
                <View style={styles.chipRow}>
                  {BORDERS.map((b) => (
                    <CoreButton
                      key={b}
                      label={t(`certTemplates.borders.${b}`)}
                      size="sm"
                      variant={borderStyle === b ? 'primary' : 'default'}
                      onPress={() => setBorderStyle(b)}
                    />
                  ))}
                </View>
              </CoreField>

              <View style={styles.rowWrap}>
                <ColorPickerRow label={t('certTemplates.primaryColor')} val={primaryColor} onChange={setPrimaryColor} />
                <ColorPickerRow label={t('certTemplates.secondaryColor')} val={secondaryColor} onChange={setSecondaryColor} />
                <ColorPickerRow label={t('certTemplates.backgroundColor')} val={backgroundColor} onChange={setBackgroundColor} />
                <ColorPickerRow label={t('certTemplates.textColor')} val={textColor} onChange={setTextColor} />
              </View>
            </SectionCard>

            <SectionCard title={t('certTemplates.textsSection')} icon="document-text-outline">
              <CoreField label={t('certTemplates.titleTextLabel')}>
                <CoreInput value={titleText} onChangeText={setTitleText} />
              </CoreField>
              <CoreField label={t('certTemplates.subtitleTextLabel')}>
                <CoreInput value={subtitleText} onChangeText={setSubtitleText} />
              </CoreField>
              <CoreField label={t('certTemplates.bodyTemplateLabel')}>
                <CoreInput value={bodyTemplate} onChangeText={setBodyTemplate} multiline />
                <View style={[styles.chipRow, { marginTop: 6 }]}>
                  {PLACEHOLDERS.map((ph) => (
                    <CoreButton
                      key={ph}
                      label={ph}
                      size="sm"
                      variant="ghost"
                      onPress={() => setBodyTemplate((prev) => `${prev} ${ph}`)}
                    />
                  ))}
                </View>
              </CoreField>
              <CoreField label={t('certTemplates.footerTextLabel')}>
                <CoreInput value={footerText} onChangeText={setFooterText} />
              </CoreField>
            </SectionCard>

            <SectionCard title={t('certTemplates.signersSection')} icon="create-outline">
              <View style={styles.rowWrap}>
                <CoreField label={t('certTemplates.signer1Name')} style={{ flex: 1, minWidth: 180 }}>
                  <CoreInput value={signerName} onChangeText={setSignerName} />
                </CoreField>
                <CoreField label={t('certTemplates.signer1Role')} style={{ flex: 1, minWidth: 180 }}>
                  <CoreInput value={signerRole} onChangeText={setSignerRole} />
                </CoreField>
              </View>
              <View style={styles.rowWrap}>
                <CoreField label={t('certTemplates.signer2Name')} style={{ flex: 1, minWidth: 180 }}>
                  <CoreInput value={secondarySignerName} onChangeText={setSecondarySignerName} />
                </CoreField>
                <CoreField label={t('certTemplates.signer2Role')} style={{ flex: 1, minWidth: 180 }}>
                  <CoreInput value={secondarySignerRole} onChangeText={setSecondarySignerRole} />
                </CoreField>
              </View>
              <CoreField label={t('certTemplates.logoUrlLabel')}>
                <CoreInput value={logoUrl} onChangeText={setLogoUrl} placeholder="https://..." />
              </CoreField>
              <CoreField label={t('certTemplates.bgUrlLabel')}>
                <CoreInput value={backgroundImageUrl} onChangeText={setBackgroundImageUrl} placeholder="https://..." />
              </CoreField>

              <View style={styles.switchRow}>
                <Switch value={showQrCode} onValueChange={setShowQrCode} />
                <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
                  {t('certTemplates.showQr')}
                </Text>
              </View>
              <View style={styles.switchRow}>
                <Switch value={showScore} onValueChange={setShowScore} />
                <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
                  {t('certTemplates.showScore')}
                </Text>
              </View>
              <View style={styles.switchRow}>
                <Switch value={showDuration} onValueChange={setShowDuration} />
                <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
                  {t('certTemplates.showDuration')}
                </Text>
              </View>
            </SectionCard>
          </View>

          {/* Right: Live Diploma Preview */}
          <View style={{ flex: 1.15, width: '100%' }}>
            <SectionCard title={t('certTemplates.livePreview')} icon="eye-outline">
              {Platform.OS === 'web' ? (
                (() => {
                  const scale = Math.min(1, Math.max(0.24, (previewWidth - 20) / 1123));
                  const scaledW = Math.round(1123 * scale);
                  const scaledH = Math.round(794 * scale);
                  return (
                    <View
                      onLayout={(e) => {
                        const w = Math.floor(e.nativeEvent.layout.width);
                        if (w > 120 && Math.abs(w - previewWidth) > 4) setPreviewWidth(w);
                      }}
                      style={[
                        styles.previewFrameWrap,
                        { backgroundColor: theme.bgElevated, height: scaledH + 20 },
                      ]}
                    >
                      <View
                        style={{
                          width: scaledW,
                          height: scaledH,
                          overflow: 'hidden',
                          borderRadius: 6,
                          backgroundColor: '#FFFFFF',
                        }}
                      >
                        <iframe
                          srcDoc={previewHtml}
                          sandbox="allow-same-origin"
                          title="Certificate Preview"
                          style={{
                            width: '1123px',
                            height: '794px',
                            border: 'none',
                            transform: `scale(${scale})`,
                            transformOrigin: 'top left',
                            pointerEvents: 'none',
                          }}
                        />
                      </View>
                    </View>
                  );
                })()
              ) : (
                <SurfaceCard>
                  <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                    {titleText} — {subtitleText}
                  </Text>
                </SurfaceCard>
              )}
            </SectionCard>
          </View>
        </View>
      </View>
    );
  }

  const columns: DataTableColumn<CertificateTemplate>[] = [
    {
      key: 'name',
      header: t('certTemplates.nameLabel'),
      flex: 2,
      render: (r) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: r.primaryColor }} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.bold, { color: theme.textPrimary }]}>{r.name}</Text>
            {r.description ? (
              <Text style={{ color: theme.textMuted, fontSize: 12 }} numberOfLines={1}>
                {r.description}
              </Text>
            ) : null}
          </View>
        </View>
      ),
    },
    {
      key: 'layout',
      header: t('certTemplates.layoutLabel'),
      width: 130,
      render: (r) => <StatusPill label={t(`certTemplates.layouts.${r.layout}`)} tone="neutral" />,
    },
    {
      key: 'default',
      header: t('learning.colStatus'),
      width: 120,
      render: (r) =>
        r.isDefault ? <StatusPill label={t('certTemplates.defaultBadge')} tone="primary" /> : <Text style={{ color: theme.textMuted }}>—</Text>,
    },
    {
      key: 'actions',
      header: t('learning.colActions'),
      width: 150,
      align: 'right',
      render: (r) => (
        <View style={{ flexDirection: 'row', gap: 6, justifyContent: 'flex-end' }}>
          <CoreButton icon="create-outline" size="sm" variant="default" onPress={() => openEditor(r)} />
          <CoreButton icon="trash-outline" size="sm" variant="danger" onPress={() => handleDelete(r)} />
        </View>
      ),
    },
  ];

  return (
    <View>
      <PageHeader
        title={t('certTemplates.title')}
        actions={
          <CoreButton
            label={t('certTemplates.newTemplate')}
            icon="add"
            variant="primary"
            onPress={() => openEditor()}
          />
        }
      />

      <FilterBar>
        <CoreInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('catalog.searchPlaceholder')}
          style={{ flex: 1, minWidth: 220, maxWidth: 380 }}
        />
      </FilterBar>

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator size="small" color={theme.primary} />
        </View>
      ) : (
        <DataTable
          columns={columns}
          data={templates}
          keyExtractor={(r) => r.id}
          emptyTitle={t('certTemplates.emptyTitle')}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { paddingVertical: 40, alignItems: 'center' },
  bold: { fontSize: 13.5, fontWeight: '600' },
  editorGrid: { flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
  editorGridStack: { flexDirection: 'column' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  switchLabel: { fontSize: 13.5, flex: 1 },
  previewFrameWrap: {
    width: '100%',
    height: 430,
    overflow: 'hidden',
    borderRadius: 8,
    backgroundColor: '#e2e8f0',
  },
});
