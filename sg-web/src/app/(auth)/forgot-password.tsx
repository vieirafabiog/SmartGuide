import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../context/ThemeContext';
import { lmsService } from '../../services/lms.service';
import { translateApiError } from '../../i18n/errorMapper';
import { showAlert } from '../../utils/dialog';
import { CoreButton, CoreField, CoreInput, SurfaceCard } from '../../components/ui/CoreUI';

export default function ForgotPasswordScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string }>();
  const token = typeof params.token === 'string' ? params.token : '';

  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const handleRequestLink = async () => {
    if (!email.trim()) {
      showAlert(t('common.error'), t('common.requiredField'));
      return;
    }
    setSubmitting(true);
    try {
      await lmsService.forgotPassword(email.trim());
      setDone(true);
      showAlert(t('common.success'), t('forgotPassword.sentMessage'));
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async () => {
    if (newPassword.length < 8) {
      showAlert(t('common.error'), t('auth.passwordMinLength'));
      return;
    }
    setSubmitting(true);
    try {
      await lmsService.resetPassword(token, newPassword);
      showAlert(t('common.success'), t('forgotPassword.resetSuccess'));
      router.replace('/(auth)/login' as any);
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView
      style={[styles.page, { backgroundColor: theme.bgCanvas }]}
      contentContainerStyle={styles.container}
    >
      <SurfaceCard style={styles.card}>
        <View style={styles.header}>
          <Ionicons name="key-outline" size={26} color={theme.primary} />
          <Text style={[styles.title, { color: theme.textPrimary }]}>
            {t('forgotPassword.title')}
          </Text>
          {!token ? (
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              {t('forgotPassword.emailSubtitle')}
            </Text>
          ) : null}
        </View>

        {token ? (
          <>
            <CoreField label={t('forgotPassword.newPasswordLabel')}>
              <CoreInput
                value={newPassword}
                onChangeText={setNewPassword}
                secureTextEntry
                placeholder="••••••••"
              />
            </CoreField>
            <CoreButton
              label={submitting ? t('common.saving') : t('forgotPassword.resetBtn')}
              variant="primary"
              disabled={submitting}
              onPress={() => void handleReset()}
            />
          </>
        ) : done ? (
          <Text style={[styles.subtitle, { color: theme.okText }]}>
            {t('forgotPassword.sentMessage')}
          </Text>
        ) : (
          <>
            <CoreField label={t('auth.email')}>
              <CoreInput
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholder={t('auth.emailPlaceholder')}
              />
            </CoreField>
            <CoreButton
              label={submitting ? t('common.saving') : t('forgotPassword.sendLink')}
              variant="primary"
              disabled={submitting}
              onPress={() => void handleRequestLink()}
            />
          </>
        )}

        <View style={{ marginTop: 12 }}>
          <CoreButton
            label={t('common.back')}
            variant="ghost"
            onPress={() => router.replace('/(auth)/login' as any)}
          />
        </View>
      </SurfaceCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  container: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 420, padding: 24 },
  header: { alignItems: 'center', gap: 6, marginBottom: 18 },
  title: { fontSize: 18, fontWeight: '700' },
  subtitle: { fontSize: 13, textAlign: 'center' },
});
