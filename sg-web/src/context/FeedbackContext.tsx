import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import i18n from '../i18n';
import { useTheme } from './ThemeContext';
import { registerDialogHandlers } from '../utils/dialog';

export type ToastTone = 'info' | 'ok' | 'warn' | 'danger';

interface ToastItem {
  id: number;
  title: string;
  message?: string;
  tone: ToastTone;
}

interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
}

interface FeedbackContextValue {
  notify: (title: string, message?: string, tone?: ToastTone) => void;
  confirm: (req: ConfirmRequest) => void;
}

const FeedbackContext = createContext<FeedbackContextValue>({
  notify: () => {},
  confirm: () => {},
});

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const { theme } = useTheme();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const notify = useCallback((title: string, message?: string, tone: ToastTone = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, title, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const confirm = useCallback((req: ConfirmRequest) => {
    setConfirmReq(req);
  }, []);

  useEffect(() => {
    registerDialogHandlers({
      onAlert: (title, message) => {
        const lower = title.toLowerCase();
        const tone: ToastTone =
          lower.includes('erro') || lower.includes('error') || lower.includes('falha') || lower.includes('failed')
            ? 'danger'
            : lower.includes('sucesso') ||
                lower.includes('success') ||
                lower.includes('éxito') ||
                lower.includes('exito') ||
                lower.includes('salvo') ||
                lower.includes('saved')
              ? 'ok'
              : lower.includes('aviso') || lower.includes('aten') || lower.includes('warn')
                ? 'warn'
                : 'info';
        notify(title, message, tone);
      },
      onConfirm: (title, message, onConfirmCb) => {
        confirm({
          title,
          message,
          destructive: true,
          onConfirm: onConfirmCb,
        });
      },
    });
  }, [notify, confirm]);

  const handleConfirm = async () => {
    if (!confirmReq) return;
    setConfirmBusy(true);
    try {
      await confirmReq.onConfirm();
    } finally {
      setConfirmBusy(false);
      setConfirmReq(null);
    }
  };

  return (
    <FeedbackContext.Provider value={{ notify, confirm }}>
      {children}

      {/* Toast stack (top-right, non-blocking) */}
      {toasts.length > 0 ? (
        <View style={styles.toastContainer} pointerEvents="box-none">
          {toasts.map((item) => {
            const palette =
              item.tone === 'danger'
                ? { bg: theme.dangerBg, border: theme.dangerBorder, text: theme.dangerText, icon: 'alert-circle-outline' as const }
                : item.tone === 'ok'
                  ? { bg: theme.okBg, border: theme.okBorder, text: theme.okText, icon: 'checkmark-circle-outline' as const }
                  : item.tone === 'warn'
                    ? { bg: theme.warnBg, border: theme.warnBorder, text: theme.warnText, icon: 'warning-outline' as const }
                    : { bg: theme.bgSurface, border: theme.borderDefault, text: theme.textPrimary, icon: 'information-circle-outline' as const };
            return (
              <View
                key={item.id}
                style={[
                  styles.toastCard,
                  { backgroundColor: palette.bg, borderColor: palette.border },
                ]}
              >
                <Ionicons name={palette.icon} size={18} color={palette.text} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.toastTitle, { color: palette.text }]}>{item.title}</Text>
                  {item.message ? (
                    <Text style={[styles.toastMsg, { color: palette.text }]}>{item.message}</Text>
                  ) : null}
                </View>
                <Pressable
                  onPress={() => setToasts((prev) => prev.filter((x) => x.id !== item.id))}
                  style={styles.toastClose}
                >
                  <Ionicons name="close" size={15} color={palette.text} />
                </Pressable>
              </View>
            );
          })}
        </View>
      ) : null}

      {/* Corporate Confirmation Modal */}
      <Modal
        visible={Boolean(confirmReq)}
        transparent
        animationType="none"
        onRequestClose={() => !confirmBusy && setConfirmReq(null)}
      >
        <View style={[styles.backdrop, { backgroundColor: theme.bgBackdrop }]}>
          <View
            style={[
              styles.dialog,
              { backgroundColor: theme.bgSurface, borderColor: theme.borderSubtle },
            ]}
          >
            <View style={[styles.dialogHeader, { borderBottomColor: theme.borderSubtle }]}>
              <Text style={[styles.dialogTitle, { color: theme.textPrimary }]}>
                {confirmReq?.title}
              </Text>
            </View>
            <View style={styles.dialogBody}>
              <Text style={[styles.dialogMsg, { color: theme.textSecondary }]}>
                {confirmReq?.message}
              </Text>
            </View>
            <View style={[styles.dialogFooter, { borderTopColor: theme.borderSubtle }]}>
              <Pressable
                disabled={confirmBusy}
                onPress={() => setConfirmReq(null)}
                style={[
                  styles.btn,
                  { backgroundColor: theme.bgSurface, borderColor: theme.borderDefault },
                ]}
              >
                <Text style={[styles.btnText, { color: theme.textPrimary }]}>
                  {confirmReq?.cancelLabel || i18n.t('common.cancel')}
                </Text>
              </Pressable>
              <Pressable
                disabled={confirmBusy}
                onPress={() => void handleConfirm()}
                style={[
                  styles.btn,
                  {
                    backgroundColor: confirmReq?.destructive ? theme.danger : theme.primary,
                    borderColor: confirmReq?.destructive ? theme.danger : theme.primary,
                    opacity: confirmBusy ? 0.6 : 1,
                  },
                ]}
              >
                <Text style={[styles.btnText, { color: '#ffffff' }]}>
                  {confirmReq?.confirmLabel || i18n.t('common.confirm')}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </FeedbackContext.Provider>
  );
}

export function useFeedback() {
  return useContext(FeedbackContext);
}

const styles = StyleSheet.create({
  toastContainer: {
    position: 'absolute',
    top: 16,
    right: 16,
    zIndex: 9999,
    gap: 8,
    maxWidth: 380,
    width: '90%',
  },
  toastCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 8,
    borderWidth: 1,
  },
  toastTitle: { fontSize: 13.5, fontWeight: '700' },
  toastMsg: { fontSize: 12.5, marginTop: 2 },
  toastClose: { padding: 2 },
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
  },
  dialogHeader: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  dialogTitle: { fontSize: 15, fontWeight: '700' },
  dialogBody: { padding: 16 },
  dialogMsg: { fontSize: 13.5, lineHeight: 20 },
  dialogFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  btn: {
    minHeight: 34,
    paddingHorizontal: 14,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  btnText: { fontSize: 13, fontWeight: '600' },
});
