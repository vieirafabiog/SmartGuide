// ==============================================================================
// Paleta de Cores Padrão — SIXSYS Core (Tema Laranja Smart Guide)
// Mantém compatibilidade com StyleSheets estáticos enquanto componentes migrados
// utilizam `useTheme()` para troca dinâmica entre Light e Dark Mode.
// ==============================================================================

import { lightTheme } from './theme';

export const colors = {
  primary: lightTheme.primary,
  primaryBright: lightTheme.primaryBright,
  primaryHover: lightTheme.primaryHover,
  primaryLight: lightTheme.primaryLight,
  primaryContainer: lightTheme.primaryContainer,
  onPrimaryContainer: lightTheme.onPrimaryContainer,
  accentBorder: lightTheme.accentBorder,

  success: lightTheme.success,
  successLight: lightTheme.successLight,
  warning: lightTheme.warning,
  warningLight: lightTheme.warningLight,
  danger: lightTheme.danger,
  dangerLight: lightTheme.dangerLight,
  info: lightTheme.info,
  infoLight: lightTheme.infoLight,

  background: lightTheme.background,
  surface: lightTheme.surface,
  surfaceLow: lightTheme.surfaceLow,
  surfaceHigh: lightTheme.surfaceHigh,
  surfaceSubtle: lightTheme.surfaceSubtle,

  border: lightTheme.border,
  borderLight: lightTheme.borderLight,
  borderFocus: lightTheme.borderFocus,

  text: lightTheme.text,
  textSecondary: lightTheme.textSecondary,
  textMuted: lightTheme.textMuted,
  textInverse: lightTheme.textInverse,

  badgeColors: lightTheme.badgeColors,
};
