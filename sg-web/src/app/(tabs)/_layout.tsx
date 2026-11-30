// ==============================================================================
// Layout das Abas Principais (Tabs Layout)
// Cabeçalho corporativo no topo, navegação central e rodapé com versão
// ==============================================================================

import React, { useEffect } from 'react';
import { View, StyleSheet, Platform, ActivityIndicator, useWindowDimensions } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { colors } from '../../constants/colors';
import { useAuth } from '../../context/AuthContext';
import { Header } from '../../components/Header';
import { Footer } from '../../components/Footer';

export default function TabsLayout() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const { width } = useWindowDimensions();
  const showBottomTabs = Platform.OS !== 'web' || width < 768;

  // Redireciona para o login caso o usuário não esteja autenticado
  useEffect(() => {
    if (!isLoading && !user) {
      router.replace('/(auth)/login');
    }
  }, [user, isLoading, router]);

  if (isLoading || !user) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const isAdmin = user?.role === 'admin';

  return (
    <View style={styles.container}>
      {/* Cabeçalho Fixo Superior */}
      <Header />

      {/* Navegador de Abas */}
      <View style={styles.content}>
        <Tabs
          screenOptions={{
            headerShown: false,
            tabBarActiveTintColor: colors.primary,
            tabBarInactiveTintColor: colors.textSecondary,
            tabBarStyle: {
              backgroundColor: colors.surface,
              borderTopColor: colors.borderLight,
              // Exibe a barra inferior no mobile nativo e na web em telas estreitas (< 768px)
              display: showBottomTabs ? 'flex' : 'none',
            },
            tabBarLabelStyle: {
              fontSize: 11,
              fontWeight: '600',
            },
          }}
        >
          <Tabs.Screen
            name="index"
            options={{
              title: t('nav.catalog'),
              tabBarIcon: ({ color, size }) => (
                <Ionicons name="grid-outline" color={color} size={size || 22} />
              ),
            }}
          />

          <Tabs.Screen
            name="my-trainings"
            options={{
              title: t('nav.myTrainings'),
              tabBarIcon: ({ color, size }) => (
                <Ionicons name="folder-outline" color={color} size={size || 22} />
              ),
            }}
          />

          <Tabs.Screen
            name="admin"
            options={{
              title: t('nav.admin'),
              href: isAdmin ? '/admin' : null,
              tabBarIcon: ({ color, size }) => (
                <Ionicons name="settings-outline" color={color} size={size || 22} />
              ),
            }}
          />
        </Tabs>
      </View>

      {/* Rodapé Fixo com Versão */}
      <Footer />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  content: {
    flex: 1,
  },
});
