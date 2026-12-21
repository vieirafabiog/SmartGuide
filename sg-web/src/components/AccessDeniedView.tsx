import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../context/ThemeContext';
import { CoreButton, SurfaceCard } from './ui/CoreUI';

interface AccessDeniedViewProps {
  title?: string;
  message?: string;
  backHref?: string;
  backLabel?: string;
  withChrome?: boolean;
}

export const AccessDeniedView: React.FC<AccessDeniedViewProps> = ({
  title,
  message,
  backHref,
  backLabel,
}) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();

  const handleBack = () => {
    router.replace((backHref || '/') as never);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.bgCanvas }]}>
      <SurfaceCard style={styles.card}>
        <Ionicons name="lock-closed-outline" size={40} color={theme.danger} />
        <Text style={[styles.title, { color: theme.textPrimary }]}>
          {title || t('admin.restrictedTitle')}
        </Text>
        <Text style={[styles.message, { color: theme.textSecondary }]}>
          {message || t('errors.FORBIDDEN')}
        </Text>
        <CoreButton
          label={backLabel || t('admin.backHome')}
          variant="primary"
          onPress={handleBack}
          style={{ marginTop: 6 }}
        />
      </SurfaceCard>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    alignItems: 'center',
    gap: 10,
    maxWidth: 420,
    width: '100%',
    paddingVertical: 28,
    paddingHorizontal: 24,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  message: {
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 20,
  },
});
