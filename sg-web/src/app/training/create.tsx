import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { translateApiError } from '../../i18n/errorMapper';
import { trainingsService } from '../../services/trainings.service';
import { storageService } from '../../services/storage.service';
import { RichTextEditor } from '../../components/RichTextEditor';
import { FilePicker, type PickedFileItem } from '../../components/FilePicker';
import { AccessDeniedView } from '../../components/AccessDeniedView';
import { canCreateTraining } from '../../utils/permissions';
import { showAlert } from '../../utils/dialog';
import {
  AsyncCombobox,
  fetchCategoryOptions,
  fetchCertificateTemplateOptions,
} from '../../components/ui/AsyncCombobox';
import {
  CoreButton,
  CoreField,
  CoreInput,
  PageHeader,
  SectionCard,
} from '../../components/ui/CoreUI';

export default function CreateTrainingScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const { width } = useWindowDimensions();
  const isWide = width >= 960;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [coverPreviewUrl, setCoverPreviewUrl] = useState('');
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [isPublic, setIsPublic] = useState(true);
  const [allowComments, setAllowComments] = useState(true);
  const [certificateEnabled, setCertificateEnabled] = useState(true);
  const [certificateTemplateId, setCertificateTemplateId] = useState<string | null>(null);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const allowedToCreate = canCreateTraining(user);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/(auth)/login' as never);
    }
  }, [authLoading, user, router]);

  const handleCoverUpload = async (files: PickedFileItem[]) => {
    if (!files || files.length === 0) return;
    const file = files[0]!;
    try {
      setIsUploadingCover(true);
      const uploaded = await storageService.uploadMedia('training-covers', file, file.name);
      setCoverUrl(uploaded.url);
      const resolved = await storageService.resolveMediaUrl(uploaded.url);
      setCoverPreviewUrl(resolved || uploaded.url);
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setIsUploadingCover(false);
    }
  };

  const handleCreate = async () => {
    if (!title.trim()) {
      showAlert(t('common.error'), t('common.requiredField'));
      return;
    }
    setSaving(true);
    try {
      const created = await trainingsService.createTraining({
        title: title.trim(),
        description: description.trim(),
        coverUrl: coverUrl || null,
        status: 'draft',
        isPublic,
        allowComments,
        certificateEnabled,
        certificateTemplateId: certificateEnabled ? certificateTemplateId : null,
        categoryIds: selectedCategoryIds,
      });
      router.replace(`/training/${created.id}/edit` as any);
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSaving(false);
    }
  };

  if (authLoading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bgCanvas }]}>
        <ActivityIndicator size="small" color={theme.primary} />
      </View>
    );
  }

  if (!allowedToCreate) {
    return <AccessDeniedView />;
  }

  return (
    <ScrollView
      style={[styles.page, { backgroundColor: theme.bgCanvas }]}
      contentContainerStyle={styles.pageContent}
    >
      <View style={styles.backRow}>
        <CoreButton
          label={t('common.back')}
          icon="arrow-back"
          size="sm"
          variant="ghost"
          onPress={() => router.back()}
        />
      </View>

      <PageHeader
        title={t('training.create.title')}
        actions={
          <>
            <CoreButton label={t('common.cancel')} variant="default" onPress={() => router.back()} />
            <CoreButton
              label={saving ? t('common.saving') : t('common.save')}
              icon="save-outline"
              variant="primary"
              disabled={saving}
              onPress={() => void handleCreate()}
            />
          </>
        }
      />

      <View style={[styles.formGrid, !isWide && styles.formGridStack]}>
        <View style={styles.mainCol}>
          <SectionCard title={t('training.edit.detailsTab')} icon="document-text-outline">
            <CoreField label={t('training.create.titleLabel')}>
              <CoreInput
                value={title}
                onChangeText={setTitle}
                placeholder={t('training.create.titlePlaceholder')}
              />
            </CoreField>

            <View style={{ marginBottom: 14 }}>
              <RichTextEditor
                label={t('training.create.descriptionLabel')}
                value={description}
                onChangeText={setDescription}
                placeholder={t('training.create.descriptionPlaceholder')}
              />
            </View>

            <CoreField label={t('training.create.coverLabel')}>
              {coverUrl ? (
                <View style={styles.coverBox}>
                  <Image
                    source={{ uri: coverPreviewUrl || coverUrl }}
                    style={styles.coverImg}
                    resizeMode="cover"
                  />
                  <CoreButton
                    label={t('training.create.removeCover')}
                    icon="trash-outline"
                    size="sm"
                    variant="danger"
                    onPress={() => {
                      setCoverUrl('');
                      setCoverPreviewUrl('');
                    }}
                    style={{ alignSelf: 'flex-start', marginTop: 8 }}
                  />
                </View>
              ) : (
                <FilePicker
                  accept="image/*"
                  buttonText={t('training.create.selectCover')}
                  iconName="image-outline"
                  isUploading={isUploadingCover}
                  onFilesSelected={handleCoverUpload}
                />
              )}
            </CoreField>
          </SectionCard>
        </View>

        <View style={styles.sideCol}>
          <SectionCard title={t('nav.categories')} icon="pricetags-outline">
            <CoreField label={t('nav.categories')}>
              <AsyncCombobox
                mode="multi"
                value={selectedCategoryIds}
                onChange={(vals) => setSelectedCategoryIds(vals)}
                fetcher={fetchCategoryOptions}
                placeholder={t('combobox.selectCategories')}
              />
            </CoreField>
          </SectionCard>

          <SectionCard title={t('nav.settings')} icon="options-outline">
            <View style={styles.switchRow}>
              <Switch value={isPublic} onValueChange={setIsPublic} />
              <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
                {t('training.create.publicToggle')}
              </Text>
            </View>
            <View style={styles.switchRow}>
              <Switch value={allowComments} onValueChange={setAllowComments} />
              <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
                {t('training.create.allowCommentsToggle')}
              </Text>
            </View>
            <View style={styles.switchRow}>
              <Switch value={certificateEnabled} onValueChange={setCertificateEnabled} />
              <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
                {t('training.certificateEnabled')}
              </Text>
            </View>
            {certificateEnabled ? (
              <CoreField label={t('certTemplates.linkedTemplateLabel')}>
                <AsyncCombobox
                  mode="single"
                  value={certificateTemplateId}
                  onChange={(val) => setCertificateTemplateId(val)}
                  fetcher={fetchCertificateTemplateOptions}
                  placeholder={t('certTemplates.defaultOption')}
                />
              </CoreField>
            ) : null}
          </SectionCard>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  pageContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 32 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  backRow: { marginBottom: 4, alignItems: 'flex-start' },
  formGrid: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  formGridStack: { flexDirection: 'column' },
  mainCol: { flex: 2, width: '100%' },
  sideCol: { flex: 1, gap: 14, width: '100%' },
  coverBox: { gap: 4 },
  coverImg: { width: '100%', height: 180, borderRadius: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  switchLabel: { fontSize: 13.5, flex: 1 },
});
