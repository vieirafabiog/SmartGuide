import { Alert, Platform } from 'react-native';

type AlertHandler = (title: string, message?: string) => void;
type ConfirmHandler = (title: string, message: string, onConfirm: () => void | Promise<void>) => void;

let registeredAlert: AlertHandler | null = null;
let registeredConfirm: ConfirmHandler | null = null;

export function registerDialogHandlers(handlers: {
  onAlert: AlertHandler;
  onConfirm: ConfirmHandler;
}) {
  registeredAlert = handlers.onAlert;
  registeredConfirm = handlers.onConfirm;
}

export function showAlert(title: string, message?: string): void {
  if (registeredAlert) {
    registeredAlert(title, message);
    return;
  }
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') {
      window.alert(message ? `${title}\n\n${message}` : title);
    }
    return;
  }
  Alert.alert(title, message);
}

export function showConfirm(
  title: string,
  message: string,
  onConfirm: () => void | Promise<void>,
): void {
  if (registeredConfirm) {
    registeredConfirm(title, message, onConfirm);
    return;
  }
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.confirm(`${title}\n\n${message}`)) {
      void onConfirm();
    }
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Confirmar', style: 'destructive', onPress: () => void onConfirm() },
  ]);
}
