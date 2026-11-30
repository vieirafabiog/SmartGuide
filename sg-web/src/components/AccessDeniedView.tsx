import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { colors } from '@/constants/colors';
import { Header } from './Header';
import { Footer } from './Footer';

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
  withChrome = true,
}) => {
  const { t } = useTranslation();
  const router = useRouter();

  const handleBack = () => {
    if (backHref) {
      router.replace(backHref as never);
    } else {
      router.replace('/' as never);
    }
  };

  const body = (
    <View style={styles.deniedContainer}>
      <Ionicons name="lock-closed-outline" size={48} color={colors.danger} />
      <Text style={styles.deniedTitle}>{title || t('admin.restrictedTitle')}</Text>
      <Text style={styles.deniedText}>{message || t('errors.FORBIDDEN')}</Text>
      <TouchableOpacity style={styles.backBtn} onPress={handleBack} activeOpacity={0.8}>
        <Text style={styles.backBtnText}>{backLabel || t('admin.backHome')}</Text>
      </TouchableOpacity>
    </View>
  );

  if (!withChrome) {
    return body;
  }

  return (
    <View style={styles.wrapper}>
      <Header />
      {body}
      <Footer />
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
    backgroundColor: colors.background,
  },
  deniedContainer: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  deniedTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
  },
  deniedText: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
    maxWidth: 420,
    lineHeight: 20,
  },
  backBtn: {
    marginTop: 8,
    backgroundColor: colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 4,
  },
  backBtnText: {
    color: colors.textInverse,
    fontSize: 14,
    fontWeight: '700',
  },
});
