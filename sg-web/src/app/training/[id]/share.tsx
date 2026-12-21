import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../context/AuthContext';
import { useTheme } from '../../../context/ThemeContext';
import { translateApiError } from '../../../i18n/errorMapper';
import { sharingService } from '../../../services/sharing.service';
import { trainingsService } from '../../../services/trainings.service';
import { lmsService } from '../../../services/lms.service';
import type { PermissionLevel, Training, TrainingPermission } from '../../../types/database';
import { AccessDeniedView } from '../../../components/AccessDeniedView';
import { canManageTrainingOwnership } from '../../../utils/permissions';
import { showAlert, showConfirm } from '../../../utils/dialog';
import {
  AsyncCombobox,
  fetchGroupOptions,
  fetchUserOptions,
} from '../../../components/ui/AsyncCombobox';
import {
  CoreButton,
  CoreField,
  DataTable,
  PageHeader,
  SectionCard,
  StatusPill,
  type DataTableColumn,
} from '../../../components/ui/CoreUI';

const LEVELS: PermissionLevel[] = ['viewer', 'editor', 'owner'];

export default function ShareTrainingScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const { width } = useWindowDimensions();
  const isWide = width >= 960;

  const [training, setTraining] = useState<Training | null>(null);
  const [permissions, setPermissions] = useState<TrainingPermission[]>([]);
  const [groupPermissions, setGroupPermissions] = useState<
    Array<{ id: string; groupId: string; groupName: string; permission: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);

  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [userPermLevel, setUserPermLevel] = useState<PermissionLevel>('viewer');
  const [savingUser, setSavingUser] = useState(false);

  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [groupPermLevel, setGroupPermLevel] = useState<PermissionLevel>('viewer');
  const [savingGroup, setSavingGroup] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/(auth)/login' as never);
    }
  }, [authLoading, user, router]);

  const loadData = useCallback(async () => {
    if (!id || authLoading || !user) return;
    try {
      setLoading(true);
      setAccessDenied(false);

      const trainingData = await trainingsService.getTrainingById(id);
      if (!trainingData || !canManageTrainingOwnership(user, trainingData)) {
        setTraining(null);
        setAccessDenied(true);
        return;
      }

      const [permsData, gPerms] = await Promise.all([
        sharingService.getPermissions(id),
        lmsService.listGroupPermissions(id).catch(() => []),
      ]);
      setTraining(trainingData);
      setPermissions(permsData.permissions);
      setGroupPermissions(gPerms);
    } catch {
      setTraining(null);
      setAccessDenied(true);
    } finally {
      setLoading(false);
    }
  }, [id, authLoading, user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleGrantUser = async () => {
    if (!id || !selectedUserId) return;
    setSavingUser(true);
    try {
      await sharingService.grantPermission(id, selectedUserId, userPermLevel);
      setSelectedUserId(null);
      showAlert(t('common.success'), t('common.save'));
      await loadData();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSavingUser(false);
    }
  };

  const handleRevokeUser = (perm: TrainingPermission) => {
    if (!id) return;
    showConfirm(t('common.delete'), perm.user?.name || perm.user_id, async () => {
      await sharingService.removePermission(id, perm.user_id);
      await loadData();
    });
  };

  const handleGrantGroup = async () => {
    if (!id || !selectedGroupId) return;
    setSavingGroup(true);
    try {
      await lmsService.setGroupPermission(id, selectedGroupId, groupPermLevel);
      setSelectedGroupId(null);
      showAlert(t('common.success'), t('common.save'));
      await loadData();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSavingGroup(false);
    }
  };

  const handleRevokeGroup = (groupId: string, groupName: string) => {
    if (!id) return;
    showConfirm(t('common.delete'), groupName, async () => {
      await lmsService.removeGroupPermission(id, groupId);
      await loadData();
    });
  };

  if (authLoading || !user || loading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bgCanvas }]}>
        <ActivityIndicator size="small" color={theme.primary} />
      </View>
    );
  }

  if (accessDenied || !training) {
    return <AccessDeniedView backHref={id ? `/training/${id}` : '/'} backLabel={t('common.back')} />;
  }

  const userCols: DataTableColumn<TrainingPermission>[] = [
    {
      key: 'user',
      header: t('nav.users'),
      flex: 2,
      render: (p) => (
        <View>
          <Text style={[styles.bold, { color: theme.textPrimary }]}>
            {p.user?.name || p.user_id}
          </Text>
          {p.user?.email ? (
            <Text style={{ fontSize: 12, color: theme.textMuted }}>{p.user.email}</Text>
          ) : null}
        </View>
      ),
    },
    {
      key: 'level',
      header: t('learning.colStatus'),
      width: 120,
      render: (p) => (
        <StatusPill
          label={t(`training.share.levels.${p.permission}`)}
          tone={p.permission === 'owner' ? 'primary' : 'neutral'}
        />
      ),
    },
    {
      key: 'actions',
      header: t('learning.colActions'),
      width: 90,
      align: 'right',
      render: (p) => (
        <CoreButton
          icon="trash-outline"
          size="sm"
          variant="danger"
          onPress={() => handleRevokeUser(p)}
        />
      ),
    },
  ];

  const groupCols: DataTableColumn<(typeof groupPermissions)[number]>[] = [
    {
      key: 'group',
      header: t('nav.groups'),
      flex: 2,
      render: (g) => <Text style={[styles.bold, { color: theme.textPrimary }]}>{g.groupName}</Text>,
    },
    {
      key: 'level',
      header: t('learning.colStatus'),
      width: 120,
      render: (g) => (
        <StatusPill label={t(`training.share.levels.${g.permission}`)} tone="primary" />
      ),
    },
    {
      key: 'actions',
      header: t('learning.colActions'),
      width: 90,
      align: 'right',
      render: (g) => (
        <CoreButton
          icon="trash-outline"
          size="sm"
          variant="danger"
          onPress={() => handleRevokeGroup(g.groupId, g.groupName)}
        />
      ),
    },
  ];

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

      <PageHeader title={t('training.share.title')} subtitle={training.title} />

      <View style={[styles.grid, !isWide && styles.gridStack]}>
        {/* Users Sharing */}
        <View style={{ flex: 1, gap: 14, width: '100%' }}>
          <SectionCard title={t('training.share.addUser')} icon="person-add-outline">
            <CoreField label={t('training.share.searchUser')}>
              <AsyncCombobox
                mode="single"
                value={selectedUserId}
                onChange={(val) => setSelectedUserId(val)}
                fetcher={fetchUserOptions}
                placeholder={t('training.share.searchUser')}
              />
            </CoreField>

            <CoreField label={t('training.share.permissionLevel')}>
              <View style={styles.chipRow}>
                {LEVELS.map((lv) => (
                  <CoreButton
                    key={lv}
                    label={t(`training.share.levels.${lv}`)}
                    size="sm"
                    variant={userPermLevel === lv ? 'primary' : 'default'}
                    onPress={() => setUserPermLevel(lv)}
                  />
                ))}
              </View>
            </CoreField>

            <View style={{ alignItems: 'flex-end' }}>
              <CoreButton
                label={savingUser ? t('common.saving') : t('training.share.grantAccess')}
                icon="checkmark-outline"
                variant="primary"
                disabled={!selectedUserId || savingUser}
                onPress={() => void handleGrantUser()}
              />
            </View>
          </SectionCard>

          <DataTable columns={userCols} data={permissions} keyExtractor={(p) => p.id} />
        </View>

        {/* Departments Sharing */}
        <View style={{ flex: 1, gap: 14, width: '100%' }}>
          <SectionCard title={t('training.shareWithGroup')} icon="people-outline">
            <CoreField label={t('training.selectGroup')}>
              <AsyncCombobox
                mode="single"
                value={selectedGroupId}
                onChange={(val) => setSelectedGroupId(val)}
                fetcher={fetchGroupOptions}
                placeholder={t('training.selectGroup')}
              />
            </CoreField>

            <CoreField label={t('training.share.permissionLevel')}>
              <View style={styles.chipRow}>
                {LEVELS.map((lv) => (
                  <CoreButton
                    key={lv}
                    label={t(`training.share.levels.${lv}`)}
                    size="sm"
                    variant={groupPermLevel === lv ? 'primary' : 'default'}
                    onPress={() => setGroupPermLevel(lv)}
                  />
                ))}
              </View>
            </CoreField>

            <View style={{ alignItems: 'flex-end' }}>
              <CoreButton
                label={savingGroup ? t('common.saving') : t('training.share.grantAccess')}
                icon="checkmark-outline"
                variant="primary"
                disabled={!selectedGroupId || savingGroup}
                onPress={() => void handleGrantGroup()}
              />
            </View>
          </SectionCard>

          <DataTable columns={groupCols} data={groupPermissions} keyExtractor={(g) => g.id} />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  pageContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 32 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  backRow: { alignItems: 'flex-start', marginBottom: 4 },
  grid: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  gridStack: { flexDirection: 'column' },
  bold: { fontSize: 13.5, fontWeight: '600' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
