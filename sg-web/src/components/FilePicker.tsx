import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useRef , useMemo } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';
import type { AppTheme } from '../constants/theme';
import { showAlert } from '../utils/dialog';
import { getServerUploadLimits } from '../services/serverConfig.service';
import type { NativeUploadFile } from '../services/storage.service';
import type { UploadLimits } from '../types/database';
import {
  ALLOWED_DOCUMENT_EXTENSIONS,
  ALLOWED_IMAGE_EXTENSIONS,
  ALLOWED_VIDEO_EXTENSIONS,
  validateMediaFile,
  validateMediaSize,
} from '../utils/mediaCompressor';

export type PickedFileItem = File | NativeUploadFile;

interface FilePickerProps {
  onFilesSelected: (files: PickedFileItem[]) => void;
  accept?: string;
  multiple?: boolean;
  label?: string;
  isUploading?: boolean;
  buttonText?: string;
  iconName?: keyof typeof Ionicons.glyphMap;
}

function getExtension(fileName: string): string {
  const lower = fileName.toLowerCase();
  const idx = lower.lastIndexOf('.');
  return idx !== -1 ? lower.slice(idx) : '';
}

function showPickerAlert(title: string, message: string): void {
  showAlert(title, message);
}

export const FilePicker: React.FC<FilePickerProps> = ({
  onFilesSelected,
  accept = 'image/*,video/*',
  multiple = false,
  label,
  isUploading = false,
  buttonText = 'Selecionar Arquivo',
  iconName = 'cloud-upload-outline',
}) => {
  const { theme: colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadLimitsRef = useRef<UploadLimits | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getServerUploadLimits().then((limits) => {
      if (!cancelled) {
        uploadLimitsRef.current = limits;
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const allowedCategory: 'image' | 'video' | 'any' | 'media_and_docs' =
    accept === 'image/*'
      ? 'image'
      : accept === 'video/*'
        ? 'video'
        : accept.includes('.pdf') || ALLOWED_DOCUMENT_EXTENSIONS.some((ext) => accept.includes(ext))
          ? 'media_and_docs'
          : 'any';

  const handleNativeDocumentPick = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: '*/*',
      multiple,
      copyToCacheDirectory: true,
    });

    if (result.canceled || !result.assets?.length) {
      return;
    }

    const limits = uploadLimitsRef.current ?? (await getServerUploadLimits());
    uploadLimitsRef.current = limits;

    const selected: NativeUploadFile[] = [];
    for (const asset of result.assets) {
      const fileName = asset.name?.trim() || `document_${Date.now()}`;
      const ext = getExtension(fileName);
      const isImage = ALLOWED_IMAGE_EXTENSIONS.includes(ext);
      const isVideo = ALLOWED_VIDEO_EXTENSIONS.includes(ext);
      const isDocument = ALLOWED_DOCUMENT_EXTENSIONS.includes(ext);

      if (!isImage && !isVideo && !isDocument) {
        showPickerAlert('Arquivo não suportado', `O arquivo "${fileName}" não é permitido.`);
        continue;
      }

      if (typeof asset.size === 'number') {
        const sizeError = validateMediaSize(
          asset.size,
          isVideo ? 'video' : isDocument ? 'document' : 'image',
          fileName,
          limits,
        );
        if (sizeError) {
          showPickerAlert('Arquivo inválido', sizeError);
          continue;
        }
      }

      selected.push({
        uri: asset.uri,
        name: fileName,
        type: asset.mimeType || 'application/octet-stream',
      });
    }

    if (selected.length > 0) {
      onFilesSelected(selected);
    }
  };

  const handleNativePick = async () => {
    if (allowedCategory === 'media_and_docs') {
      Alert.alert('Selecionar anexo', 'Escolha de onde deseja enviar o arquivo:', [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Galeria (Fotos/Vídeos)', onPress: () => void handleNativeMediaPick() },
        { text: 'Documentos (PDF, Office...)', onPress: () => void handleNativeDocumentPick() },
      ]);
      return;
    }
    await handleNativeMediaPick();
  };

  const handleNativeMediaPick = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Permissão necessária',
        'Permita o acesso à galeria para selecionar imagens ou vídeos.',
      );
      return;
    }

    const mediaTypes: ImagePicker.MediaType[] =
      allowedCategory === 'image'
        ? ['images']
        : allowedCategory === 'video'
          ? ['videos']
          : ['images', 'videos'];

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes,
      allowsMultipleSelection: multiple,
      quality: 0.9,
    });

    if (result.canceled || !result.assets?.length) {
      return;
    }

    const limits = uploadLimitsRef.current ?? (await getServerUploadLimits());
    uploadLimitsRef.current = limits;

    const selected: NativeUploadFile[] = [];
    for (const asset of result.assets) {
      const isVideo = asset.type === 'video';
      const fallbackExt = isVideo ? 'mp4' : 'jpg';
      const fileName = asset.fileName?.trim() || `media_${Date.now()}.${fallbackExt}`;
      const ext = getExtension(fileName);

      if (allowedCategory === 'image' && isVideo) continue;
      if (allowedCategory === 'video' && !isVideo) continue;

      if (
        ext &&
        !ALLOWED_IMAGE_EXTENSIONS.includes(ext) &&
        !ALLOWED_VIDEO_EXTENSIONS.includes(ext)
      ) {
        showPickerAlert('Arquivo não suportado', `O arquivo "${fileName}" não é permitido.`);
        continue;
      }

      if (typeof asset.fileSize === 'number') {
        const sizeError = validateMediaSize(
          asset.fileSize,
          isVideo ? 'video' : 'image',
          fileName,
          limits,
        );
        if (sizeError) {
          showPickerAlert('Arquivo inválido', sizeError);
          continue;
        }
      }

      selected.push({
        uri: asset.uri,
        name: fileName,
        type: asset.mimeType || (isVideo ? 'video/mp4' : 'image/jpeg'),
      });
    }

    if (selected.length > 0) {
      onFilesSelected(selected);
    }
  };

  const handlePress = () => {
    if (Platform.OS === 'web') {
      fileInputRef.current?.click();
      return;
    }
    void handleNativePick();
  };

  const handleInputChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = event.target?.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }

    const limits = uploadLimitsRef.current ?? (await getServerUploadLimits());
    uploadLimitsRef.current = limits;

    const validFiles: File[] = [];
    for (const file of files) {
      const validation = validateMediaFile(file, file.name, allowedCategory, limits);
      if (!validation.valid) {
        showPickerAlert('Arquivo inválido', validation.error || 'Arquivo não suportado.');
        continue;
      }
      validFiles.push(file);
    }

    if (validFiles.length > 0) {
      onFilesSelected(validFiles);
    }
  };

  return (
    <View style={styles.container}>
      {label && <Text style={styles.label}>{label}</Text>}

      {Platform.OS === 'web' && (
        <input
          ref={fileInputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          style={{ display: 'none' }}
          onChange={handleInputChange}
        />
      )}

      <TouchableOpacity
        style={[styles.button, isUploading && styles.buttonDisabled]}
        onPress={handlePress}
        disabled={isUploading}
        activeOpacity={0.8}
      >
        {isUploading ? (
          <ActivityIndicator size="small" color={colors.primaryHover} />
        ) : (
          <Ionicons name={iconName} size={18} color={colors.primaryHover} />
        )}
        <Text style={styles.buttonText}>
          {isUploading ? 'Enviando arquivo...' : buttonText}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const createStyles = (colors: AppTheme) => StyleSheet.create({
  container: {
    marginVertical: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 6,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primary,
    borderStyle: 'dashed',
    borderRadius: 4,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: colors.primaryHover,
    fontSize: 14,
    fontWeight: '600',
  },
});
