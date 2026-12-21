// ==============================================================================
// Layout Raiz do Aplicativo (Root Layout)
// Configura ThemeProvider (SIXSYS Core Laranja + Dark Mode), AuthProvider e rotas
// ==============================================================================

import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import Head from 'expo-router/head';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { Ionicons } from '@expo/vector-icons';
import * as SplashScreen from 'expo-splash-screen';
import { AuthProvider } from '../context/AuthContext';
import { FeedbackProvider } from '../context/FeedbackContext';
import { ThemeProvider, useTheme } from '../context/ThemeContext';
import { initI18n } from '../i18n';

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { isDark, theme } = useTheme();

  return (
    <>
      <Head>
        <title>Smart Guide</title>
        <link rel="icon" href="/favicon.ico" />
        <link rel="shortcut icon" href="/favicon.ico" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Roboto+Mono:wght@400;500;600;700&family=Roboto:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
        <link
          rel="preload"
          href="/fonts/Ionicons.ttf"
          as="font"
          type="font/ttf"
          crossOrigin="anonymous"
        />
        <style>{`
          html {
            color-scheme: ${isDark ? 'dark' : 'light'};
            background-color: ${theme.background};
            color: ${theme.text};
          }
          html, body {
            font-family: "Roboto", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
            background-color: ${theme.background};
            color: ${theme.text};
            margin: 0;
          }
          ::-webkit-scrollbar {
            width: 10px;
            height: 10px;
          }
          ::-webkit-scrollbar-track {
            background-color: ${theme.bgCanvas};
            border-left: 1px solid ${theme.borderSubtle};
            border-top: 1px solid ${theme.borderSubtle};
          }
          ::-webkit-scrollbar-thumb {
            background-color: ${theme.borderDefault};
            border: 2px solid transparent;
            background-clip: content-box;
            border-radius: 4px;
          }
          ::-webkit-scrollbar-thumb:hover {
            background-color: ${theme.primary};
          }
          ::-webkit-scrollbar-corner {
            background-color: ${theme.bgCanvas};
          }
          ::-webkit-scrollbar-button {
            display: none;
            width: 0;
            height: 0;
          }
          * {
            scrollbar-width: thin;
            scrollbar-color: ${theme.borderDefault} ${theme.bgCanvas};
          }
          @font-face {
            font-family: 'ionicons';
            src: url('/fonts/Ionicons.ttf') format('truetype');
            font-weight: normal;
            font-style: normal;
            font-display: block;
          }
          @font-face {
            font-family: 'Ionicons';
            src: url('/fonts/Ionicons.ttf') format('truetype');
            font-weight: normal;
            font-style: normal;
            font-display: block;
          }
        `}</style>
      </Head>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.background },
        }}
      >
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="training" options={{ headerShown: false }} />
        <Stack.Screen name="verify/[code]" options={{ headerShown: false }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    ...Ionicons.font,
  });

  useEffect(() => {
    void initI18n();
  }, []);

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <FeedbackProvider>
          <AuthProvider>
            <RootNavigator />
          </AuthProvider>
        </FeedbackProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
