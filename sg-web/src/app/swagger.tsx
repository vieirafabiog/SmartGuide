import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AccessDeniedView } from '../components/AccessDeniedView';
import { AppShell } from '../components/AppShell';
import { CoreButton, PageHeader, SurfaceCard } from '../components/ui/CoreUI';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { getApiBaseUrl } from '../services/serverConfig.service';
import { canManageInstance } from '../utils/permissions';

export default function SwaggerScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const { user, isLoading, serverUrl } = useAuth();
  const [apiBaseUrl, setApiBaseUrl] = useState(serverUrl || '');

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace('/(auth)/login' as never);
    }
  }, [isLoading, user, router]);

  useEffect(() => {
    let active = true;
    void getApiBaseUrl().then((resolved) => {
      if (active) setApiBaseUrl(resolved);
    });
    return () => {
      active = false;
    };
  }, [serverUrl]);

  if (isLoading || !user) {
    return (
      <AppShell>
        <View style={[styles.center, { backgroundColor: theme.bgCanvas }]}>
          <ActivityIndicator size="small" color={theme.primary} />
        </View>
      </AppShell>
    );
  }

  if (!canManageInstance(user)) {
    return (
      <AppShell>
        <AccessDeniedView />
      </AppShell>
    );
  }

  const docsUrl = `${apiBaseUrl.replace(/\/+$/, '')}/docs`;
  const handleOpen = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(docsUrl, '_blank', 'noopener,noreferrer');
    } else {
      void Linking.openURL(docsUrl);
    }
  };

  return (
    <AppShell>
      <View style={[styles.page, { backgroundColor: theme.bgCanvas }]}>
        <PageHeader
          title="API"
          actions={
            <>
              <CoreButton
                label={t('common.back')}
                icon="arrow-back"
                variant="default"
                onPress={() => router.back()}
              />
              <CoreButton
                label="Abrir em nova guia"
                icon="open-outline"
                variant="primary"
                onPress={handleOpen}
              />
            </>
          }
        />

        {Platform.OS === 'web' ? (
          <SurfaceCard padded={false} style={styles.iframeCard}>
            <iframe
              src={docsUrl}
              style={{ width: '100%', height: '100%', border: 'none' }}
              title="API Documentation"
            />
          </SurfaceCard>
        ) : (
          <SurfaceCard style={styles.mobileFallback}>
            <Ionicons name="book-outline" size={44} color={theme.primary} />
            <Text style={[styles.mobileTitle, { color: theme.textPrimary }]}>OpenAPI / Swagger</Text>
            <CoreButton label="Abrir no navegador" icon="open-outline" variant="primary" onPress={handleOpen} />
          </SurfaceCard>
        )}
      </View>
    </AppShell>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 20,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  iframeCard: { flex: 1, overflow: 'hidden' },
  mobileFallback: { alignItems: 'center', gap: 12, paddingVertical: 32 },
  mobileTitle: { fontSize: 16, fontWeight: '700' },
});
