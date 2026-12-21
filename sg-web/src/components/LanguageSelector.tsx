import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/context/ThemeContext';
import { changeAppLanguage, normalizeSupportedLocale } from '@/i18n';
import type { SupportedLocale } from '@/types/database';

const LANGUAGE_OPTIONS: { code: SupportedLocale; shortLabel: string }[] = [
  { code: 'pt-BR', shortLabel: 'PT' },
  { code: 'en', shortLabel: 'EN' },
  { code: 'es', shortLabel: 'ES' },
];

export function LanguageSelector({ compact = false }: { compact?: boolean }) {
  const { i18n } = useTranslation();
  const { theme } = useTheme();
  const activeLocale = normalizeSupportedLocale(i18n.language) ?? 'en';

  const handleSelect = (locale: SupportedLocale) => {
    if (locale === activeLocale) return;
    void changeAppLanguage(locale);
  };

  return (
    <View
      style={[
        styles.container,
        compact && styles.containerCompact,
        {
          backgroundColor: theme.surfaceLow,
          borderColor: theme.borderLight,
        },
      ]}
    >
      {LANGUAGE_OPTIONS.map((option) => {
        const isActive = activeLocale === option.code;
        return (
          <TouchableOpacity
            key={option.code}
            style={[
              styles.pill,
              isActive && { backgroundColor: theme.primary },
            ]}
            onPress={() => handleSelect(option.code)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={option.code}
          >
            <Text
              style={[
                styles.pillText,
                { color: isActive ? '#FFFFFF' : theme.textSecondary },
              ]}
            >
              {option.shortLabel}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    padding: 2,
    gap: 2,
    height: 34,
  },
  containerCompact: {
    alignSelf: 'flex-end',
  },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
