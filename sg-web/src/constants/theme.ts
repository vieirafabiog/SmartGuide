// ==============================================================================
// Smart Guide Design System — Baseado no SIXSYS Core (Material Design 3 Compact)
// Superfícies Light Clean (padrão) e Dark Blue Clean, com acento Laranja Smart Guide
// ==============================================================================

export type ThemeMode = 'light' | 'dark';

export interface AppTheme {
  mode: ThemeMode;
  // Superfícies (MD3 Compact)
  background: string;
  bgCanvas: string;
  surface: string;
  bgSurface: string;
  surfaceLow: string;
  surfaceHigh: string;
  bgElevated: string;
  surfaceHighest: string;
  bgHover: string;
  surfaceSubtle: string;
  inputBg: string;
  bgInput: string;
  backdrop: string;
  bgBackdrop: string;

  // Acento Laranja Smart Guide
  primary: string;
  onPrimary: string;
  primaryBright: string;
  primaryHover: string;
  primaryLight: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  accentBorder: string;
  primaryBorder: string;
  stateHover: string;

  // Bordas
  border: string;
  borderDefault: string;
  borderLight: string;
  borderSubtle: string;
  outline: string;
  borderStrong: string;
  borderFocus: string;

  // Tipografia
  text: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textInverse: string;

  // Semântica de status
  success: string;
  successLight: string;
  okBg: string;
  successBorder: string;
  okBorder: string;
  successText: string;
  okText: string;

  warning: string;
  warningLight: string;
  warnBg: string;
  warningBorder: string;
  warnBorder: string;
  warningText: string;
  warnText: string;

  danger: string;
  dangerLight: string;
  dangerBg: string;
  dangerBorder: string;
  dangerText: string;

  info: string;
  infoLight: string;
  infoBorder: string;
  infoText: string;

  // Badges de categoria
  badgeColors: string[];

  // Raios compactos (SIXSYS Core)
  radius: {
    xs: number;
    sm: number;
    md: number;
    lg: number;
    xl: number;
    pill: number;
  };
}

const SHARED_RADIUS = {
  xs: 4,
  sm: 6,
  md: 8,
  lg: 10,
  xl: 12,
  pill: 999,
};

export const lightTheme: AppTheme = {
  mode: 'light',
  background: '#eef2f6',
  bgCanvas: '#eef2f6',
  surface: '#ffffff',
  bgSurface: '#ffffff',
  surfaceLow: '#f4f7fa',
  surfaceHigh: '#e6ecf3',
  bgElevated: '#e6ecf3',
  surfaceHighest: '#dbe4ef',
  bgHover: '#dbe4ef',
  surfaceSubtle: '#f8fafc',
  inputBg: '#ffffff',
  bgInput: '#ffffff',
  backdrop: 'rgba(16, 25, 37, 0.56)',
  bgBackdrop: 'rgba(16, 25, 37, 0.56)',

  // Laranja Smart Guide harmonizado (alto contraste corporativo)
  primary: '#d97706',
  onPrimary: '#ffffff',
  primaryBright: '#f39c12',
  primaryHover: '#b45309',
  primaryLight: '#fff4e5',
  primaryContainer: '#fef3e2',
  onPrimaryContainer: '#9a3412',
  accentBorder: '#f5be72',
  primaryBorder: '#f5be72',
  stateHover: 'rgba(217, 119, 6, 0.08)',

  border: '#c6d2e1',
  borderDefault: '#c6d2e1',
  borderLight: '#dce4ee',
  borderSubtle: '#dce4ee',
  outline: '#9cb0c8',
  borderStrong: '#9cb0c8',
  borderFocus: '#d97706',

  text: '#111c2a',
  textPrimary: '#111c2a',
  textSecondary: '#445a73',
  textMuted: '#657b93',
  textInverse: '#ffffff',

  success: '#1f8a57',
  successLight: '#e9f7f0',
  okBg: '#e9f7f0',
  successBorder: '#9ad7b9',
  okBorder: '#9ad7b9',
  successText: '#16653f',
  okText: '#16653f',

  warning: '#b47714',
  warningLight: '#fdf5e7',
  warnBg: '#fdf5e7',
  warningBorder: '#e7c687',
  warnBorder: '#e7c687',
  warningText: '#855509',
  warnText: '#855509',

  danger: '#c03939',
  dangerLight: '#fdecec',
  dangerBg: '#fdecec',
  dangerBorder: '#eab1b1',
  dangerText: '#8f2222',

  info: '#2563a8',
  infoLight: '#e3effc',
  infoBorder: '#8fb6e2',
  infoText: '#143f70',

  badgeColors: ['#d97706', '#2563a8', '#1f8a57', '#7c3aed', '#c03939', '#0d9488', '#475569'],
  radius: SHARED_RADIUS,
};

export const darkTheme: AppTheme = {
  mode: 'dark',
  background: '#0b111a',
  bgCanvas: '#0b111a',
  surface: '#131d2b',
  bgSurface: '#131d2b',
  surfaceLow: '#101824',
  surfaceHigh: '#182536',
  bgElevated: '#182536',
  surfaceHighest: '#1e2d42',
  bgHover: '#1e2d42',
  surfaceSubtle: '#0e1621',
  inputBg: '#080d14',
  bgInput: '#080d14',
  backdrop: 'rgba(6, 10, 15, 0.8)',
  bgBackdrop: 'rgba(6, 10, 15, 0.8)',

  // Laranja luminoso sobre Dark Blue
  primary: '#f59e0b',
  onPrimary: '#ffffff',
  primaryBright: '#fbbf24',
  primaryHover: '#d97706',
  primaryLight: '#2c1f0e',
  primaryContainer: '#362109',
  onPrimaryContainer: '#fcd34d',
  accentBorder: '#7c4a12',
  primaryBorder: '#7c4a12',
  stateHover: 'rgba(245, 158, 11, 0.12)',

  border: '#26384e',
  borderDefault: '#26384e',
  borderLight: '#1e2c3e',
  borderSubtle: '#1e2c3e',
  outline: '#324660',
  borderStrong: '#324660',
  borderFocus: '#f59e0b',

  text: '#e6eef8',
  textPrimary: '#e6eef8',
  textSecondary: '#98aec7',
  textMuted: '#6e85a0',
  textInverse: '#ffffff',

  success: '#46b27c',
  successLight: '#10261d',
  okBg: '#10261d',
  successBorder: '#256447',
  okBorder: '#256447',
  successText: '#a6e3c2',
  okText: '#a6e3c2',

  warning: '#d9a043',
  warningLight: '#292011',
  warnBg: '#292011',
  warningBorder: '#6b5020',
  warnBorder: '#6b5020',
  warningText: '#f0cf92',
  warnText: '#f0cf92',

  danger: '#d96464',
  dangerLight: '#2b1418',
  dangerBg: '#2b1418',
  dangerBorder: '#6e2b34',
  dangerText: '#f4b6b6',

  info: '#4d8ee0',
  infoLight: '#173254',
  infoBorder: '#3a6899',
  infoText: '#bcd8fc',

  badgeColors: ['#f39c12', '#4d8ee0', '#46b27c', '#a78bfa', '#f87171', '#2dd4bf', '#94a3b8'],
  radius: SHARED_RADIUS,
};
