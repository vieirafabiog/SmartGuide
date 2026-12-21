import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Footer } from '../../components/Footer';
import { LanguageSelector } from '../../components/LanguageSelector';
import { APP_CONFIG } from '../../constants/app';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { getPinnedApiUrl } from '../../services/serverConfig.service';
import { storageService } from '../../services/storage.service';

export default function LoginScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { theme, isDark, toggleTheme } = useTheme();
  const { error: oauthErrorParam } = useLocalSearchParams<{ error?: string | string[] }>();
  const {
    instanceInfo,
    serverUrl,
    isLoading: authLoading,
    signIn,
    signUp,
    signInWithProvider,
  } = useAuth();
  const insets = useSafeAreaInsets();

  const topPadding = Platform.OS !== 'web' ? insets.top + 16 : 24;
  const bottomPadding = Platform.OS !== 'web' ? insets.bottom + 16 : 24;

  const [isSignUpMode, setIsSignUpMode] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [resolvedLogoUrl, setResolvedLogoUrl] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function loadLogo() {
      if (instanceInfo?.logoUrl) {
        const uri = await storageService.resolveMediaUrl(instanceInfo.logoUrl);
        if (!cancelled) setResolvedLogoUrl(uri);
      } else if (!cancelled) {
        setResolvedLogoUrl('');
      }
    }
    void loadLogo();
    return () => {
      cancelled = true;
    };
  }, [instanceInfo?.logoUrl]);

  const pinnedApiUrl = getPinnedApiUrl();
  const canSwitchServer = Platform.OS !== 'web' && !pinnedApiUrl;

  const rawOauthError = Array.isArray(oauthErrorParam)
    ? oauthErrorParam[0]
    : oauthErrorParam;
  const oauthErrorMessage =
    rawOauthError && rawOauthError.trim()
      ? rawOauthError.trim().toLowerCase() === 'signup_disabled'
        ? t('auth.signupDisabled')
        : `${t('auth.oauthFailed')} (${rawOauthError.trim()})`
      : null;
  const displayedError = errorMessage || oauthErrorMessage;

  useEffect(() => {
    if (!authLoading && Platform.OS !== 'web' && !serverUrl && !pinnedApiUrl) {
      router.replace('/(auth)/connect-server');
    }
  }, [authLoading, serverUrl, pinnedApiUrl, router]);

  const showEmailPassword = instanceInfo?.authProviders.emailPassword ?? true;
  const showGoogle = instanceInfo?.authProviders.google ?? false;
  const showMicrosoft = instanceInfo?.authProviders.microsoft ?? false;
  const allowPublicSignup = instanceInfo?.allowPublicSignup ?? false;

  const handleSubmit = async () => {
    if (!email.trim() || !password || (isSignUpMode && !name.trim())) {
      setErrorMessage(t('auth.emailPasswordRequired'));
      return;
    }

    try {
      setLoading(true);
      setErrorMessage(null);

      const result = isSignUpMode
        ? await signUp(name, email, password)
        : await signIn(email, password);

      if (result.success) {
        router.replace('/(tabs)');
      } else {
        setErrorMessage(result.error || t('auth.invalidCredentials'));
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : t('errors.unknownError'),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSocialLogin = async (provider: 'google' | 'microsoft') => {
    try {
      setLoading(true);
      setErrorMessage(null);
      const result = await signInWithProvider(provider);
      if (result.success) {
        if (Platform.OS !== 'web') {
          router.replace('/(tabs)');
        }
      } else {
        setErrorMessage(result.error || t('auth.oauthFailed'));
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : t('auth.oauthFailed'),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContainer,
            { paddingTop: topPadding, paddingBottom: bottomPadding },
          ]}
        >
          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.surface,
                borderColor: theme.borderLight,
              },
            ]}
          >
            <View style={styles.topUtilityRow}>
              <View />

              <View style={styles.topUtilityRight}>
                <TouchableOpacity
                  style={[
                    styles.themeBtn,
                    {
                      backgroundColor: theme.surfaceLow,
                      borderColor: theme.borderLight,
                    },
                  ]}
                  onPress={toggleTheme}
                  accessibilityLabel="Alternar tema"
                >
                  <Ionicons
                    name={isDark ? 'sunny-outline' : 'moon-outline'}
                    size={16}
                    color={isDark ? theme.primaryBright : theme.textSecondary}
                  />
                </TouchableOpacity>
                <LanguageSelector compact />
              </View>
            </View>

            <View style={styles.header}>
              <Image
                source={
                  resolvedLogoUrl
                    ? { uri: resolvedLogoUrl }
                    : require('../../../assets/icon.png')
                }
                style={styles.logoImage}
                resizeMode="contain"
              />
              <Text style={[styles.title, { color: theme.text }]}>
                {instanceInfo?.name || APP_CONFIG.name}
              </Text>
              <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                {t('auth.welcomeSubtitle')}
              </Text>
            </View>

            {displayedError && (
              <View
                style={[
                  styles.errorBox,
                  {
                    backgroundColor: theme.dangerLight,
                    borderColor: theme.dangerBorder,
                  },
                ]}
              >
                <Text style={[styles.errorText, { color: theme.dangerText }]}>
                  {displayedError}
                </Text>
              </View>
            )}

            {showEmailPassword && (
              <>
                {isSignUpMode && (
                  <View style={styles.inputGroup}>
                    <Text style={[styles.label, { color: theme.text }]}>{t('auth.name')}</Text>
                    <TextInput
                      style={[
                        styles.input,
                        {
                          backgroundColor: theme.inputBg,
                          borderColor: theme.border,
                          color: theme.text,
                        },
                      ]}
                      placeholder={t('auth.namePlaceholder')}
                      placeholderTextColor={theme.textMuted}
                      value={name}
                      onChangeText={setName}
                    />
                  </View>
                )}

                <View style={styles.inputGroup}>
                  <Text style={[styles.label, { color: theme.text }]}>{t('auth.email')}</Text>
                  <TextInput
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.inputBg,
                        borderColor: theme.border,
                        color: theme.text,
                      },
                    ]}
                    placeholder={t('auth.emailPlaceholder')}
                    placeholderTextColor={theme.textMuted}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    value={email}
                    onChangeText={setEmail}
                  />
                </View>

                <View style={styles.inputGroup}>
                  <Text style={[styles.label, { color: theme.text }]}>{t('auth.password')}</Text>
                  <TextInput
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.inputBg,
                        borderColor: theme.border,
                        color: theme.text,
                      },
                    ]}
                    placeholder={t('auth.passwordPlaceholder')}
                    placeholderTextColor={theme.textMuted}
                    secureTextEntry
                    value={password}
                    onChangeText={setPassword}
                    onSubmitEditing={() => void handleSubmit()}
                  />
                </View>

                <TouchableOpacity
                  style={[styles.loginBtn, { backgroundColor: theme.primary }]}
                  onPress={() => void handleSubmit()}
                  disabled={loading}
                  activeOpacity={0.85}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.loginBtnText}>
                      {isSignUpMode ? t('auth.signUpButton') : t('auth.signInButton')}
                    </Text>
                  )}
                </TouchableOpacity>

                {!isSignUpMode ? (
                  <TouchableOpacity
                    style={styles.toggleBtn}
                    onPress={() => router.push('/(auth)/forgot-password' as any)}
                    disabled={loading}
                  >
                    <Text style={[styles.toggleBtnText, { color: theme.textSecondary }]}>
                      {t('forgotPassword.link')}
                    </Text>
                  </TouchableOpacity>
                ) : null}

                {allowPublicSignup && (
                  <TouchableOpacity
                    style={styles.toggleBtn}
                    onPress={() => {
                      setIsSignUpMode((prev) => !prev);
                      setErrorMessage(null);
                    }}
                    disabled={loading}
                  >
                    <Text style={[styles.toggleBtnText, { color: theme.primary }]}>
                      {isSignUpMode ? t('auth.loginTab') : t('auth.signUpTab')}
                    </Text>
                  </TouchableOpacity>
                )}
              </>
            )}

            {(showGoogle || showMicrosoft) && (
              <View style={styles.oauthSection}>
                {showEmailPassword && (
                  <View style={styles.dividerRow}>
                    <View style={[styles.dividerLine, { backgroundColor: theme.borderLight }]} />
                    <Text style={[styles.dividerText, { color: theme.textMuted }]}>
                      {t('auth.orContinueWith')}
                    </Text>
                    <View style={[styles.dividerLine, { backgroundColor: theme.borderLight }]} />
                  </View>
                )}

                {showGoogle && (
                  <TouchableOpacity
                    style={[
                      styles.oauthBtn,
                      {
                        borderColor: theme.border,
                        backgroundColor: theme.surfaceLow,
                      },
                    ]}
                    onPress={() => void handleSocialLogin('google')}
                    disabled={loading}
                  >
                    <Ionicons
                      name="logo-google"
                      size={18}
                      color={theme.text}
                      style={styles.oauthIcon}
                    />
                    <Text style={[styles.oauthBtnText, { color: theme.text }]}>
                      {t('auth.continueWithGoogle')}
                    </Text>
                  </TouchableOpacity>
                )}

                {showMicrosoft && (
                  <TouchableOpacity
                    style={[
                      styles.oauthBtn,
                      {
                        borderColor: theme.border,
                        backgroundColor: theme.surfaceLow,
                      },
                    ]}
                    onPress={() => void handleSocialLogin('microsoft')}
                    disabled={loading}
                  >
                    <Ionicons
                      name="logo-microsoft"
                      size={18}
                      color={theme.text}
                      style={styles.oauthIcon}
                    />
                    <Text style={[styles.oauthBtnText, { color: theme.text }]}>
                      {t('auth.continueWithMicrosoft')}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {canSwitchServer && (
              <TouchableOpacity
                style={styles.switchServerBtn}
                onPress={() => router.push('/(auth)/connect-server')}
                disabled={loading}
              >
                <Text style={[styles.switchServerText, { color: theme.textSecondary }]}>
                  Alterar servidor ({serverUrl || 'não configurado'})
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Footer />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  keyboardView: {
    flex: 1,
  },
  scrollContainer: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderWidth: 1,
    borderRadius: 12,
    padding: 26,
    shadowColor: '#111c2a',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 2,
  },
  topUtilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  topUtilityRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  themeBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moduleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  moduleBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    fontFamily: Platform.OS === 'web' ? '"Roboto Mono", monospace' : undefined,
  },
  header: {
    alignItems: 'center',
    marginBottom: 22,
  },
  logoImage: {
    width: 58,
    height: 58,
    borderRadius: 12,
    marginBottom: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 13,
    marginTop: 4,
    textAlign: 'center',
  },
  errorBox: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    marginBottom: 16,
  },
  errorText: {
    fontSize: 13,
    textAlign: 'center',
    fontWeight: '500',
  },
  inputGroup: {
    marginBottom: 14,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  loginBtn: {
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  loginBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14.5,
  },
  toggleBtn: {
    marginTop: 12,
    alignItems: 'center',
  },
  toggleBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  oauthSection: {
    marginTop: 16,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    marginHorizontal: 10,
    fontSize: 12,
  },
  oauthBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 11,
    marginTop: 8,
  },
  oauthIcon: {
    marginRight: 8,
  },
  oauthBtnText: {
    fontWeight: '600',
    fontSize: 14,
  },
  switchServerBtn: {
    marginTop: 18,
    alignItems: 'center',
  },
  switchServerText: {
    fontSize: 12,
    textDecorationLine: 'underline',
  },
});
