import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { darkTheme, lightTheme, type AppTheme, type ThemeMode } from '@/constants/theme';

const THEME_STORAGE_KEY = '@sg/theme_mode';

interface ThemeContextData {
  mode: ThemeMode;
  isDark: boolean;
  theme: AppTheme;
  setMode: (mode: ThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextData>({
  mode: 'light',
  isDark: false,
  theme: lightTheme,
  setMode: () => undefined,
  toggleTheme: () => undefined,
});

function syncWebDocumentTheme(mode: ThemeMode): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', mode);
  document.body.style.backgroundColor = mode === 'dark' ? darkTheme.background : lightTheme.background;
  document.body.style.color = mode === 'dark' ? darkTheme.text : lightTheme.text;
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setModeState] = useState<ThemeMode>('light');

  useEffect(() => {
    let cancelled = false;
    void AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((saved) => {
        if (cancelled) return;
        if (saved === 'dark' || saved === 'light') {
          setModeState(saved);
          syncWebDocumentTheme(saved);
        } else {
          syncWebDocumentTheme('light');
        }
      })
      .catch(() => {
        syncWebDocumentTheme('light');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    syncWebDocumentTheme(next);
    void AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => undefined);
  }, []);

  const toggleTheme = useCallback(() => {
    setMode(mode === 'light' ? 'dark' : 'light');
  }, [mode, setMode]);

  const value = useMemo<ThemeContextData>(
    () => ({
      mode,
      isDark: mode === 'dark',
      theme: mode === 'dark' ? darkTheme : lightTheme,
      setMode,
      toggleTheme,
    }),
    [mode, setMode, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useTheme(): ThemeContextData {
  return useContext(ThemeContext);
}
