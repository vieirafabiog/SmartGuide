import React from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../context/ThemeContext';

/**
 * PageHeader — sits directly on bgCanvas (transparent, no border-bottom, no icon square box).
 */
export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  const { theme } = useTheme();
  return (
    <View style={styles.pageHeader}>
      <View style={styles.pageHeaderText}>
        <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.pageSubtitle, { color: theme.textSecondary }]}>{subtitle}</Text>
        ) : null}
      </View>
      {actions ? <View style={styles.pageActions}>{actions}</View> : null}
    </View>
  );
}

/**
 * FilterBar — sits directly on bgCanvas (NOT wrapped in a white card).
 */
export function FilterBar({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.filterBar, style]}>{children}</View>;
}

/**
 * SurfaceCard — crisp white / dark-surface container with 1px subtle border and 10px radius.
 */
export function SurfaceCard({
  children,
  style,
  padded = true,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
}) {
  const { theme } = useTheme();
  return (
    <View
      style={[
        styles.surfaceCard,
        {
          backgroundColor: theme.bgSurface,
          borderColor: theme.borderSubtle,
        },
        padded && styles.surfaceCardPadded,
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function KpiCard({
  label,
  value,
  hint,
  icon,
  accentColor,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  accentColor: string;
}) {
  const { theme } = useTheme();
  return (
    <View
      style={[
        styles.kpiCard,
        {
          backgroundColor: theme.bgSurface,
          borderColor: theme.borderSubtle,
          borderTopColor: accentColor,
        },
      ]}
    >
      <View style={styles.kpiTopRow}>
        <Text style={[styles.kpiLabel, { color: theme.textSecondary }]} numberOfLines={1}>
          {label}
        </Text>
        {icon ? <Ionicons name={icon} size={17} color={theme.textMuted} /> : null}
      </View>
      <Text style={[styles.kpiValue, { color: theme.textPrimary }]}>{value}</Text>
      {hint ? (
        <Text style={[styles.kpiHint, { color: theme.textMuted }]} numberOfLines={1}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export function SectionCard({
  title,
  subtitle,
  icon,
  actionLabel,
  onAction,
  children,
  style,
}: {
  title: string;
  subtitle?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  actionLabel?: string;
  onAction?: () => void;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  return (
    <SurfaceCard padded={false} style={[styles.sectionCard, style]}>
      <View style={[styles.sectionHeader, { borderBottomColor: theme.borderSubtle }]}>
        <View style={styles.sectionHeaderLeft}>
          {icon ? <Ionicons name={icon} size={17} color={theme.textSecondary} /> : null}
          <View style={{ flex: 1 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>{title}</Text>
            {subtitle ? (
              <Text style={[styles.sectionSubtitle, { color: theme.textMuted }]}>{subtitle}</Text>
            ) : null}
          </View>
        </View>
        {actionLabel && onAction ? (
          <Pressable onPress={onAction}>
            <Text style={[styles.sectionAction, { color: theme.textSecondary }]}>
              {actionLabel}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.sectionBody}>{children}</View>
    </SurfaceCard>
  );
}

export type CoreButtonVariant = 'primary' | 'default' | 'tonal' | 'ghost' | 'danger';

export function CoreButton({
  label,
  icon,
  variant = 'default',
  size = 'md',
  onPress,
  disabled,
  style,
}: {
  label?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  variant?: CoreButtonVariant;
  size?: 'sm' | 'md';
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();

  const palette = {
    primary: {
      bg: theme.primary,
      border: theme.primary,
      text: theme.onPrimary,
    },
    default: {
      bg: theme.bgSurface,
      border: theme.borderDefault,
      text: theme.textPrimary,
    },
    tonal: {
      bg: theme.primaryContainer,
      border: 'transparent',
      text: theme.onPrimaryContainer,
    },
    ghost: {
      bg: 'transparent',
      border: 'transparent',
      text: theme.textSecondary,
    },
    danger: {
      bg: theme.dangerBg,
      border: theme.dangerBorder,
      text: theme.dangerText,
    },
  }[variant];

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.btn,
        size === 'sm' ? styles.btnSm : styles.btnMd,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          opacity: disabled ? 0.5 : 1,
        },
        style,
      ]}
    >
      {icon ? (
        <Ionicons name={icon} size={size === 'sm' ? 14 : 16} color={palette.text} />
      ) : null}
      {label ? (
        <Text
          style={[
            styles.btnText,
            size === 'sm' && styles.btnTextSm,
            { color: palette.text },
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
      ) : null}
    </Pressable>
  );
}

export type StatusTone = 'ok' | 'warn' | 'danger' | 'neutral' | 'primary';

export function StatusPill({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: StatusTone;
}) {
  const { theme } = useTheme();
  const colors = {
    ok: { bg: theme.okBg, border: theme.okBorder, text: theme.okText },
    warn: { bg: theme.warnBg, border: theme.warnBorder, text: theme.warnText },
    danger: { bg: theme.dangerBg, border: theme.dangerBorder, text: theme.dangerText },
    primary: {
      bg: theme.primaryContainer,
      border: theme.primaryBorder,
      text: theme.onPrimaryContainer,
    },
    neutral: {
      bg: theme.bgElevated,
      border: theme.borderSubtle,
      text: theme.textSecondary,
    },
  }[tone];

  return (
    <View
      style={[
        styles.statusPill,
        { backgroundColor: colors.bg, borderColor: colors.border },
      ]}
    >
      <Text style={[styles.statusPillText, { color: colors.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function CoreField({
  label,
  children,
  style,
}: {
  label: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  return (
    <View style={[styles.field, style]}>
      <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>{label}</Text>
      {children}
    </View>
  );
}

export function CoreInput({
  style,
  ...props
}: TextInputProps & { style?: StyleProp<ViewStyle> }) {
  const { theme } = useTheme();
  return (
    <TextInput
      placeholderTextColor={theme.textMuted}
      {...props}
      style={[
        styles.input,
        {
          backgroundColor: theme.bgInput,
          borderColor: theme.borderDefault,
          color: theme.textPrimary,
        },
        props.multiline && styles.inputMultiline,
        style as any,
      ]}
    />
  );
}

export interface DataTableColumn<T> {
  key: string;
  header: string;
  flex?: number;
  width?: number;
  align?: 'left' | 'right' | 'center';
  render: (row: T) => React.ReactNode;
}

/**
 * Responsive DataTable — compact corporate table on desktop (>= 768px),
 * clean stacked cards on mobile (< 768px).
 */
export function DataTable<T>({
  columns,
  data,
  keyExtractor,
  emptyTitle,
  emptySubtitle,
}: {
  columns: DataTableColumn<T>[];
  data: T[];
  keyExtractor: (row: T, index: number) => string;
  emptyTitle?: string;
  emptySubtitle?: string;
}) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const isMobile = width < 768;

  if (data.length === 0) {
    return (
      <SurfaceCard style={styles.emptyCard}>
        <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
          {emptyTitle ?? t('table.emptyTitle')}
        </Text>
        {emptySubtitle ? (
          <Text style={[styles.emptySub, { color: theme.textMuted }]}>{emptySubtitle}</Text>
        ) : null}
      </SurfaceCard>
    );
  }

  if (isMobile) {
    return (
      <View style={styles.mobileTableList}>
        {data.map((row, idx) => (
          <SurfaceCard key={keyExtractor(row, idx)} style={styles.mobileRowCard}>
            {columns.map((col) => (
              <View key={col.key} style={styles.mobileRowItem}>
                <Text style={[styles.mobileRowLabel, { color: theme.textMuted }]}>
                  {col.header}
                </Text>
                <View style={styles.mobileRowValue}>{col.render(row)}</View>
              </View>
            ))}
          </SurfaceCard>
        ))}
      </View>
    );
  }

  return (
    <SurfaceCard padded={false} style={styles.tableWrapper}>
      <View
        style={[
          styles.tableHeaderRow,
          { borderBottomColor: theme.borderSubtle, backgroundColor: theme.bgSurface },
        ]}
      >
        {columns.map((col) => (
          <View
            key={col.key}
            style={[
              styles.tableCell,
              col.width ? { width: col.width, flexGrow: 0, flexShrink: 0 } : { flex: col.flex ?? 1 },
              col.align === 'right' && styles.alignRight,
              col.align === 'center' && styles.alignCenter,
            ]}
          >
            <Text style={[styles.tableHeaderText, { color: theme.textMuted }]} numberOfLines={1}>
              {col.header}
            </Text>
          </View>
        ))}
      </View>

      {data.map((row, idx) => (
        <View
          key={keyExtractor(row, idx)}
          style={[
            styles.tableDataRow,
            idx < data.length - 1 && { borderBottomWidth: 1, borderBottomColor: theme.borderSubtle },
          ]}
        >
          {columns.map((col) => (
            <View
              key={col.key}
              style={[
                styles.tableCell,
                col.width ? { width: col.width, flexGrow: 0, flexShrink: 0 } : { flex: col.flex ?? 1 },
                col.align === 'right' && styles.alignRight,
                col.align === 'center' && styles.alignCenter,
              ]}
            >
              {col.render(row)}
            </View>
          ))}
        </View>
      ))}
      <View style={[styles.tableFooter, { borderTopColor: theme.borderSubtle }]}>
        <Text style={[styles.tableFooterText, { color: theme.textMuted }]}>
          {t('table.showing', { count: data.length })}
        </Text>
      </View>
    </SurfaceCard>
  );
}

export function CoreModal({
  visible,
  title,
  onClose,
  children,
  footer,
  maxWidth = 540,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: number;
}) {
  const { theme } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Pressable
        onPress={onClose}
        style={[styles.modalBackdrop, { backgroundColor: theme.bgBackdrop }]}
      >
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={[
            styles.modalDialog,
            {
              backgroundColor: theme.bgSurface,
              borderColor: theme.borderSubtle,
              maxWidth,
            },
          ]}
        >
          <View style={[styles.modalHeader, { borderBottomColor: theme.borderSubtle }]}>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>{title}</Text>
            <Pressable onPress={onClose} style={styles.modalCloseBtn}>
              <Ionicons name="close" size={18} color={theme.textSecondary} />
            </Pressable>
          </View>
          <ScrollView style={styles.modalBody} contentContainerStyle={styles.modalBodyContent}>
            {children}
          </ScrollView>
          {footer ? (
            <View style={[styles.modalFooter, { borderTopColor: theme.borderSubtle }]}>
              {footer}
            </View>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  pageHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 14,
  },
  pageHeaderText: {
    flex: 1,
    minWidth: 200,
  },
  pageTitle: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  pageSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  pageActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  filterBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  surfaceCard: {
    borderRadius: 10,
    borderWidth: 1,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 1px 2px rgba(17, 28, 42, 0.05)' }
      : {}),
  },
  surfaceCardPadded: {
    padding: 16,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 6,
    borderWidth: 1,
  },
  btnMd: {
    minHeight: 34,
    paddingHorizontal: 12,
  },
  btnSm: {
    minHeight: 26,
    paddingHorizontal: 8,
    gap: 4,
  },
  btnText: {
    fontSize: 13,
    fontWeight: '500',
  },
  btnTextSm: {
    fontSize: 12,
  },
  statusPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '500',
  },
  field: {
    gap: 4,
    marginBottom: 12,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  input: {
    minHeight: 34,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    fontSize: 13.5,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  inputMultiline: {
    minHeight: 84,
    textAlignVertical: 'top',
  },
  tableWrapper: {
    overflow: 'hidden',
  },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    minHeight: 36,
    borderBottomWidth: 1,
  },
  tableHeaderText: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  tableDataRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  tableCell: {
    paddingRight: 10,
    justifyContent: 'center',
  },
  alignRight: {
    alignItems: 'flex-end',
  },
  alignCenter: {
    alignItems: 'center',
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: 32,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  emptySub: {
    fontSize: 13,
    marginTop: 4,
  },
  mobileTableList: {
    gap: 10,
  },
  mobileRowCard: {
    gap: 8,
  },
  mobileRowItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  mobileRowLabel: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  mobileRowValue: {
    flex: 1,
    alignItems: 'flex-end',
  },
  modalBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  modalDialog: {
    width: '100%',
    maxHeight: '90%',
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  modalCloseBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
  },
  modalBody: {
    maxHeight: 520,
  },
  modalBodyContent: {
    padding: 16,
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  kpiCard: {
    flex: 1,
    minWidth: 170,
    borderRadius: 10,
    borderWidth: 1,
    borderTopWidth: 3,
    paddingHorizontal: 16,
    paddingVertical: 14,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 1px 2px rgba(17, 28, 42, 0.05)' }
      : {}),
  },
  kpiTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  kpiValue: {
    fontSize: 26,
    fontWeight: '700',
    marginTop: 8,
    marginBottom: 4,
  },
  kpiHint: {
    fontSize: 12,
  },
  sectionCard: {
    overflow: 'hidden',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  sectionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  sectionSubtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  sectionAction: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  sectionBody: {
    padding: 16,
  },
  tableFooter: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  tableFooterText: {
    fontSize: 12,
  },
});
