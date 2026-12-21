import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../context/ThemeContext';
import { adminService, type AdminStats } from '../../services/admin.service';
import { categoriesService } from '../../services/categories.service';
import { translateApiError } from '../../i18n/errorMapper';
import type { Category } from '../../types/database';
import { showAlert, showConfirm } from '../../utils/dialog';
import {
  CoreButton,
  CoreField,
  CoreInput,
  CoreModal,
  DataTable,
  KpiCard,
  PageHeader,
  type DataTableColumn,
} from '../ui/CoreUI';

const SWATCHES = ['#d97706', '#2563a8', '#1f8a57', '#7c3aed', '#c03939', '#0d9488', '#475569'];

export function CategoriesMetricsTab() {
  const { t } = useTranslation();
  const { theme } = useTheme();

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState(SWATCHES[0]!);
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [s, c] = await Promise.all([
        adminService.getStats().catch(() => null),
        categoriesService.getCategories(),
      ]);
      setStats(s);
      setCategories(c);
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setColor(SWATCHES[0]!);
    setModalOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setName(cat.name);
    setColor(cat.color || SWATCHES[0]!);
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        await categoriesService.updateCategory(editing.id, { name: name.trim(), color });
      } else {
        await categoriesService.createCategory({ name: name.trim(), color });
      }
      setModalOpen(false);
      await loadAll();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (cat: Category) => {
    showConfirm(t('common.delete'), `${cat.name}?`, async () => {
      try {
        await categoriesService.deleteCategory(cat.id);
        await loadAll();
      } catch (err) {
        showAlert(t('common.error'), translateApiError(err));
      }
    });
  };

  const columns: DataTableColumn<Category>[] = [
    {
      key: 'name',
      header: t('groups.name'),
      flex: 2,
      render: (row) => (
        <View style={styles.nameRow}>
          <View style={[styles.swatchDot, { backgroundColor: row.color || theme.primary }]} />
          <Text style={[styles.nameText, { color: theme.textPrimary }]}>{row.name}</Text>
        </View>
      ),
    },
    {
      key: 'actions',
      header: t('learning.colActions'),
      width: 170,
      align: 'right',
      render: (row) => (
        <View style={styles.actions}>
          <CoreButton label={t('common.edit')} size="sm" variant="ghost" onPress={() => openEdit(row)} />
          <CoreButton
            label={t('common.delete')}
            size="sm"
            variant="danger"
            onPress={() => handleDelete(row)}
          />
        </View>
      ),
    },
  ];

  return (
    <View>
      <PageHeader
        title={t('nav.categories')}
        actions={
          <CoreButton
            label={t('admin.categories.newCategory')}
            icon="add"
            variant="primary"
            onPress={openCreate}
          />
        }
      />

      {stats ? (
        <View style={styles.kpiGrid}>
          <KpiCard
            label={t('nav.users')}
            value={stats.activeUsers}
            hint={`${stats.totalUsers} total`}
            icon="people-outline"
            accentColor={theme.primary}
          />
          <KpiCard
            label={t('nav.catalog')}
            value={stats.publishedTrainings}
            hint={`${stats.totalTrainings} total`}
            icon="book-outline"
            accentColor={theme.success}
          />
          <KpiCard
            label={t('nav.categories')}
            value={stats.totalCategories}
            icon="pricetags-outline"
            accentColor={theme.info}
          />
          <KpiCard
            label={t('training.edit.stepsTab')}
            value={stats.totalSteps}
            icon="list-outline"
            accentColor={theme.warning}
          />
        </View>
      ) : null}

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator size="small" color={theme.primary} />
        </View>
      ) : (
        <DataTable columns={columns} data={categories} keyExtractor={(c) => c.id} />
      )}

      <CoreModal
        visible={modalOpen}
        title={editing ? t('common.edit') : t('admin.categories.newCategory')}
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <CoreButton label={t('common.cancel')} variant="default" onPress={() => setModalOpen(false)} />
            <CoreButton
              label={saving ? t('common.saving') : t('common.save')}
              variant="primary"
              disabled={saving}
              onPress={() => void handleSave()}
            />
          </>
        }
      >
        <CoreField label={t('groups.name')}>
          <CoreInput value={name} onChangeText={setName} placeholder="Ex.: Segurança" />
        </CoreField>
        <CoreField label={t('common.color')}>
          <View style={styles.swatches}>
            {SWATCHES.map((hex) => (
              <Pressable
                key={hex}
                onPress={() => setColor(hex)}
                style={[
                  styles.swatchPicker,
                  { backgroundColor: hex },
                  color === hex && { borderWidth: 2, borderColor: theme.textPrimary },
                ]}
              />
            ))}
          </View>
        </CoreField>
      </CoreModal>
    </View>
  );
}

const styles = StyleSheet.create({
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 16 },
  loading: { paddingVertical: 32, alignItems: 'center' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  swatchDot: { width: 10, height: 10, borderRadius: 999 },
  nameText: { fontSize: 13.5, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: 4 },
  swatches: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  swatchPicker: { width: 26, height: 26, borderRadius: 6 },
});
