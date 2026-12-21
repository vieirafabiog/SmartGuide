import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../context/ThemeContext';
import {
  certificatesService,
  type PublicCertificateVerification,
} from '../../services/certificates.service';
import { CoreButton, StatusPill, SurfaceCard } from '../../components/ui/CoreUI';

export default function VerifyCertificateScreen() {
  const { t } = useTranslation();
  const { code } = useLocalSearchParams<{ code: string }>();
  const { theme } = useTheme();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<PublicCertificateVerification | null>(null);

  useEffect(() => {
    if (!code) {
      setLoading(false);
      return;
    }
    certificatesService
      .verifyPublic(String(code))
      .then((res) => setResult(res))
      .catch(() => setResult({ valid: false }))
      .finally(() => setLoading(false));
  }, [code]);

  return (
    <ScrollView
      style={[styles.page, { backgroundColor: theme.bgCanvas }]}
      contentContainerStyle={styles.container}
    >
      <SurfaceCard style={styles.card}>
        <View style={styles.headerRow}>
          <View style={styles.brandRow}>
            <Ionicons name="school-outline" size={22} color={theme.primary} />
            <Text style={[styles.brandName, { color: theme.textPrimary }]}>
              {t('certificates.verifyTitle')}
            </Text>
          </View>
          <CoreButton
            label={t('common.back')}
            size="sm"
            variant="ghost"
            onPress={() => router.replace('/' as any)}
          />
        </View>

        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="small" color={theme.primary} />
          </View>
        ) : result?.valid && result.certificate ? (
          <View style={styles.details}>
            <StatusPill label={t('certificates.validBadge')} tone="ok" />
            <Text style={[styles.holderName, { color: theme.textPrimary }]}>
              {result.certificate.holderName}
            </Text>
            <Text style={[styles.courseTitle, { color: theme.onPrimaryContainer }]}>
              {result.certificate.trainingTitle}
            </Text>

            <View style={[styles.metaGrid, { borderTopColor: theme.borderSubtle }]}>
              <View style={styles.metaItem}>
                <Text style={[styles.metaLabel, { color: theme.textMuted }]}>
                  {t('certificates.colCode')}
                </Text>
                <Text style={[styles.metaCode, { color: theme.textPrimary }]}>
                  {result.certificate.code}
                </Text>
              </View>
              <View style={styles.metaItem}>
                <Text style={[styles.metaLabel, { color: theme.textMuted }]}>
                  {t('certificates.issuer')}
                </Text>
                <Text style={[styles.metaValue, { color: theme.textPrimary }]}>
                  {result.certificate.issuerName}
                </Text>
              </View>
              <View style={styles.metaItem}>
                <Text style={[styles.metaLabel, { color: theme.textMuted }]}>
                  {t('certificates.issuedAt')}
                </Text>
                <Text style={[styles.metaValue, { color: theme.textPrimary }]}>
                  {new Date(result.certificate.issuedAt).toLocaleDateString()}
                </Text>
              </View>
              {result.certificate.scorePercentage !== null ? (
                <View style={styles.metaItem}>
                  <Text style={[styles.metaLabel, { color: theme.textMuted }]}>
                    {t('certificates.score')}
                  </Text>
                  <Text style={[styles.metaValue, { color: theme.textPrimary }]}>
                    {result.certificate.scorePercentage}%
                  </Text>
                </View>
              ) : null}
              {result.certificate.signerName ? (
                <View style={styles.metaItem}>
                  <Text style={[styles.metaLabel, { color: theme.textMuted }]}>
                    {t('certificates.signer')}
                  </Text>
                  <Text style={[styles.metaValue, { color: theme.textPrimary }]}>
                    {result.certificate.signerName}
                    {result.certificate.signerRole ? ` — ${result.certificate.signerRole}` : ''}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        ) : (
          <View style={styles.centerBox}>
            <StatusPill label={t('certificates.invalidBadge')} tone="danger" />
            <Text style={[styles.invalidText, { color: theme.textSecondary }]}>
              {t('certificates.invalidMessage', { code })}
            </Text>
          </View>
        )}
      </SurfaceCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  container: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 560,
    padding: 24,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandName: {
    fontSize: 16,
    fontWeight: '700',
  },
  centerBox: {
    paddingVertical: 28,
    alignItems: 'center',
    gap: 12,
  },
  details: {
    gap: 10,
  },
  holderName: {
    fontSize: 22,
    fontWeight: '700',
    marginTop: 6,
  },
  courseTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  metaGrid: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    gap: 12,
  },
  metaItem: {
    gap: 2,
  },
  metaLabel: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  metaValue: {
    fontSize: 14,
    fontWeight: '500',
  },
  metaCode: {
    fontSize: 13.5,
    fontWeight: '600',
    fontFamily: Platform.OS === 'web' ? 'Roboto Mono, monospace' : undefined,
  },
  invalidText: {
    fontSize: 13.5,
    textAlign: 'center',
  },
});
