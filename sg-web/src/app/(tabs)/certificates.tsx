import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../context/ThemeContext';
import { certificatesService, type CertificateItem } from '../../services/certificates.service';
import { certificatePdfService } from '../../services/certificatePdf.service';
import { translateApiError } from '../../i18n/errorMapper';
import { showAlert } from '../../utils/dialog';
import {
  CoreButton,
  CoreInput,
  DataTable,
  FilterBar,
  PageHeader,
  StatusPill,
  type DataTableColumn,
} from '../../components/ui/CoreUI';

export default function CertificatesScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();

  const [items, setItems] = useState<CertificateItem[]>([]);
  const [footerText, setFooterText] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [validityFilter, setValidityFilter] = useState<'all' | 'valid' | 'expired'>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await certificatesService.listMine();
      setItems(res.certificates);
      setFooterText(res.footerText);
    } catch {
      // ignore
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    return items.filter((c) => {
      const expired = Boolean(c.expiresAt && new Date(c.expiresAt).getTime() < now);
      if (validityFilter === 'valid' && expired) return false;
      if (validityFilter === 'expired' && !expired) return false;
      if (q) {
        const hay = `${c.trainingTitle} ${c.code}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, search, validityFilter]);

  const columns: DataTableColumn<CertificateItem>[] = [
    {
      key: 'training',
      header: t('certificates.colTraining'),
      flex: 2,
      render: (row) => (
        <View>
          <Text style={[styles.titleText, { color: theme.textPrimary }]} numberOfLines={1}>
            {row.trainingTitle}
          </Text>
          {row.templateSnapshot?.name ? (
            <Text style={{ color: theme.textMuted, fontSize: 11.5 }}>
              {row.templateSnapshot.name}
            </Text>
          ) : null}
        </View>
      ),
    },
    {
      key: 'code',
      header: t('certificates.colCode'),
      width: 170,
      render: (row) => (
        <Text style={[styles.codeText, { color: theme.textSecondary }]}>{row.code}</Text>
      ),
    },
    {
      key: 'score',
      header: t('certificates.colScore'),
      width: 90,
      render: (row) =>
        row.scorePercentage !== null ? (
          <StatusPill label={`${row.scorePercentage}%`} tone="ok" />
        ) : (
          <Text style={[styles.cellText, { color: theme.textMuted }]}>—</Text>
        ),
    },
    {
      key: 'issuedAt',
      header: t('certificates.colIssuedAt'),
      width: 115,
      render: (row) => (
        <Text style={[styles.cellText, { color: theme.textSecondary }]}>
          {new Date(row.issuedAt).toLocaleDateString()}
        </Text>
      ),
    },
    {
      key: 'actions',
      header: t('certificates.colActions'),
      width: 200,
      align: 'right',
      render: (row) => (
        <View style={styles.actions}>
          <CoreButton
            label={t('certificates.downloadPdf')}
            icon="download-outline"
            size="sm"
            variant="tonal"
            onPress={() => {
              void certificatePdfService
                .downloadCertificatePdf(row, { footerText })
                .catch((err) => showAlert(t('common.error'), translateApiError(err)));
            }}
          />
          <CoreButton
            label={t('certificates.verify')}
            icon="shield-checkmark-outline"
            size="sm"
            variant="ghost"
            onPress={() => router.push(`/verify/${row.code}` as any)}
          />
        </View>
      ),
    },
  ];

  return (
    <ScrollView
      style={[styles.page, { backgroundColor: theme.bgCanvas }]}
      contentContainerStyle={styles.pageContent}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void load();
          }}
        />
      }
    >
      <PageHeader title={t('certificates.title')} />

      <FilterBar>
        <CoreInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('catalog.searchPlaceholder')}
          style={{ flex: 1, minWidth: 220, maxWidth: 360 }}
        />
        {(
          [
            { key: 'all', label: t('common.all') },
            { key: 'valid', label: t('certificates.filterValid') },
            { key: 'expired', label: t('certificates.filterExpired') },
          ] as const
        ).map((item) => (
          <CoreButton
            key={item.key}
            label={item.label}
            size="sm"
            variant={validityFilter === item.key ? 'primary' : 'default'}
            onPress={() => setValidityFilter(item.key)}
          />
        ))}
      </FilterBar>

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="small" color={theme.primary} />
        </View>
      ) : (
        <DataTable
          columns={columns}
          data={filtered}
          keyExtractor={(row) => row.id}
          emptyTitle={t('certificates.emptyTitle')}
          emptySubtitle={t('certificates.emptySubtitle')}
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  pageContent: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 32 },
  titleText: { fontSize: 13.5, fontWeight: '600' },
  codeText: {
    fontSize: 12.5,
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
    fontWeight: '600',
  },
  cellText: { fontSize: 13 },
  actions: { flexDirection: 'row', gap: 6, justifyContent: 'flex-end' },
  loadingBox: { paddingVertical: 48, alignItems: 'center' },
});
