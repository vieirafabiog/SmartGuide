import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  StyleSheet,
  Switch,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { adminService } from '../../services/admin.service';
import { getApiBaseUrl } from '../../services/serverConfig.service';
import { translateApiError } from '../../i18n/errorMapper';
import type { SupportedLocale } from '../../types/database';
import { showAlert } from '../../utils/dialog';
import {
  CoreButton,
  CoreField,
  CoreInput,
  PageHeader,
  SectionCard,
} from '../ui/CoreUI';

const LOCALES: SupportedLocale[] = ['pt-BR', 'en', 'es'];

export function InstanceSettingsTab() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { refreshInstanceInfo } = useAuth();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isWide = width >= 900;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [siteName, setSiteName] = useState('Smart Guide');
  const [logoUrl, setLogoUrl] = useState('');
  const [defaultLocale, setDefaultLocale] = useState<SupportedLocale>('pt-BR');
  const [allowPublicSignup, setAllowPublicSignup] = useState(false);
  const [signerName, setSignerName] = useState('');
  const [signerRole, setSignerRole] = useState('');
  const [footerText, setFooterText] = useState('');

  const [serverUrl, setServerUrl] = useState('');
  const [qrDataUri, setQrDataUri] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([adminService.getInstanceInfo(), getApiBaseUrl()])
      .then(async ([info, base]) => {
        if (!active) return;
        setSiteName(info.name || 'Smart Guide');
        setLogoUrl(info.logoUrl || '');
        setDefaultLocale(info.defaultLocale || 'pt-BR');
        setAllowPublicSignup(Boolean(info.allowPublicSignup));
        setSignerName(info.certificateSignerName || '');
        setSignerRole(info.certificateSignerRole || '');
        setFooterText(info.certificateFooterText || '');

        const effectiveUrl =
          base ||
          (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : '');
        setServerUrl(effectiveUrl);

        if (effectiveUrl) {
          const payload = JSON.stringify({
            type: 'smartguide-server',
            serverUrl: effectiveUrl,
            instanceUuid: info.instanceUuid,
            name: info.name,
          });
          const dataUrl = await QRCode.toDataURL(payload, { width: 180, margin: 1 });
          if (active) setQrDataUri(dataUrl);
        }
      })
      .catch((err) => {
        if (active) showAlert(t('common.error'), translateApiError(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await adminService.updateInstanceSettings({
        siteName: siteName.trim() || 'Smart Guide',
        logoUrl: logoUrl.trim() || null,
        defaultLocale,
        allowPublicSignup,
        certificateSignerName: signerName.trim() || null,
        certificateSignerRole: signerRole.trim() || null,
        certificateFooterText: footerText.trim() || null,
      });
      await refreshInstanceInfo();
      showAlert(t('common.success'), t('common.save'));
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="small" color={theme.primary} />
      </View>
    );
  }

  return (
    <View>
      <PageHeader
        title={t('nav.settings')}
        actions={
          <>
            <CoreButton
              label={t('nav.apiKeys')}
              icon="key-outline"
              variant="default"
              onPress={() => router.push({ pathname: '/admin', params: { tab: 'api-keys' } } as any)}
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

      <View style={[styles.grid, !isWide && styles.gridStack]}>
        <View style={styles.col}>
          <SectionCard title={t('admin.instance.generalSection')} icon="settings-outline">
            <CoreField label={t('admin.instance.siteName')}>
              <CoreInput value={siteName} onChangeText={setSiteName} placeholder="Smart Guide" />
            </CoreField>

            <CoreField label={t('admin.instance.logoUrlLabel')}>
              <CoreInput value={logoUrl} onChangeText={setLogoUrl} placeholder="https://..." />
            </CoreField>

            <CoreField label={t('admin.instance.defaultLocale')}>
              <View style={styles.chipRow}>
                {LOCALES.map((loc) => (
                  <CoreButton
                    key={loc}
                    label={t(`locales.${loc}`)}
                    size="sm"
                    variant={defaultLocale === loc ? 'primary' : 'default'}
                    onPress={() => setDefaultLocale(loc)}
                  />
                ))}
              </View>
            </CoreField>

            <View style={styles.switchRow}>
              <Switch value={allowPublicSignup} onValueChange={setAllowPublicSignup} />
              <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
                {t('admin.instance.allowPublicSignup')}
              </Text>
            </View>
          </SectionCard>

          <SectionCard title={t('nav.certificates')} icon="ribbon-outline">
            <CoreField label={t('certificates.signer')}>
              <CoreInput
                value={signerName}
                onChangeText={setSignerName}
                placeholder="Ex.: Diretoria de Operações"
              />
            </CoreField>
            <CoreField label={t('admin.instance.signerRoleLabel')}>
              <CoreInput
                value={signerRole}
                onChangeText={setSignerRole}
                placeholder="Ex.: Recursos Humanos"
              />
            </CoreField>
            <CoreField label={t('admin.instance.footerTextLabel')}>
              <CoreInput
                value={footerText}
                onChangeText={setFooterText}
                placeholder={t('groups.descriptionPlaceholder')}
                multiline
              />
            </CoreField>
          </SectionCard>
        </View>

        <View style={styles.col}>
          <SectionCard
            title={t('admin.instance.mobileQrTitle')}
            subtitle={t('admin.instance.mobileQrSubtitle')}
            icon="qr-code-outline"
          >
            <View style={styles.qrBox}>
              {qrDataUri ? (
                <View style={styles.qrFrame}>
                  <Image source={{ uri: qrDataUri }} style={styles.qrImg} resizeMode="contain" />
                </View>
              ) : null}
              <Text selectable style={[styles.serverUrl, { color: theme.textSecondary }]}>
                {serverUrl}
              </Text>
            </View>
          </SectionCard>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { paddingVertical: 32, alignItems: 'center' },
  grid: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  gridStack: { flexDirection: 'column' },
  col: { flex: 1, gap: 14, width: '100%' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  switchLabel: { fontSize: 13.5, flex: 1 },
  qrBox: { alignItems: 'center', gap: 12, paddingVertical: 12 },
  qrFrame: {
    padding: 12,
    backgroundColor: '#ffffff',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#dce4ee',
  },
  qrImg: { width: 176, height: 176 },
  serverUrl: {
    fontSize: 12.5,
    fontFamily: Platform.OS === 'web' ? 'Roboto Mono, monospace' : undefined,
  },
});
