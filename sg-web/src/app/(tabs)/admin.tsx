import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { AnalyticsTab } from '../../components/admin/AnalyticsTab';
import { AssignmentsTab } from '../../components/admin/AssignmentsTab';
import { GroupsTab } from '../../components/admin/GroupsTab';
import { InboxTab } from '../../components/admin/InboxTab';
import { QuizReviewsTab } from '../../components/admin/QuizReviewsTab';
import { UsersTab } from '../../components/admin/UsersTab';
import { CategoriesMetricsTab } from '../../components/admin/CategoriesMetricsTab';
import { InstanceSettingsTab } from '../../components/admin/InstanceSettingsTab';
import { ApiKeysTab } from '../../components/admin/ApiKeysTab';
import { WebhooksTab } from '../../components/admin/WebhooksTab';
import { CertificateTemplatesTab } from '../../components/admin/CertificateTemplatesTab';
import { AiGovernanceTab } from '../../components/admin/AiGovernanceTab';

type AdminTabKey =
  | 'analytics'
  | 'assignments'
  | 'groups'
  | 'quiz-reviews'
  | 'inbox'
  | 'certificate-templates'
  | 'users'
  | 'categories'
  | 'webhooks'
  | 'settings'
  | 'api-keys'
  | 'ai';

export default function AdminScreen() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();

  const isAdmin = user?.role === 'admin';
  const isManager = user?.role === 'manager';
  const isCreator = user?.role === 'creator';
  const isDesktop = width >= 960;

  const [activeTab, setActiveTab] = useState<AdminTabKey>(
    (params.tab as AdminTabKey) || (isCreator && !isAdmin ? 'certificate-templates' : 'analytics'),
  );

  useEffect(() => {
    if (params.tab) {
      setActiveTab(params.tab as AdminTabKey);
    }
  }, [params.tab]);

  if (!isAdmin && !isManager && !isCreator) {
    return (
      <View style={[styles.denied, { backgroundColor: theme.bgCanvas }]}>
        <Text style={[styles.deniedText, { color: theme.textSecondary }]}>
          {t('assignments.restrictedAccess')}
        </Text>
      </View>
    );
  }

  const tabs: Array<{ key: AdminTabKey; label: string }> = [
    ...(isAdmin || isManager
      ? [
          { key: 'analytics' as const, label: t('nav.analytics') },
          { key: 'assignments' as const, label: t('nav.assignments') },
          { key: 'groups' as const, label: t('nav.groups') },
          { key: 'quiz-reviews' as const, label: t('nav.quizReviews') },
          { key: 'inbox' as const, label: t('nav.inbox') },
        ]
      : []),
    ...(isAdmin || isCreator
      ? [{ key: 'certificate-templates' as const, label: t('nav.certTemplates') }]
      : []),
    ...(isAdmin
      ? [
          { key: 'users' as const, label: t('nav.users') },
          { key: 'categories' as const, label: t('nav.categories') },
          { key: 'webhooks' as const, label: t('nav.webhooks') },
          { key: 'api-keys' as const, label: t('nav.apiKeys') },
          { key: 'ai' as const, label: t('nav.aiGovernance') },
          { key: 'settings' as const, label: t('nav.settings') },
        ]
      : []),
  ];

  const handleSelect = (key: AdminTabKey) => {
    setActiveTab(key);
    router.setParams({ tab: key });
  };

  return (
    <ScrollView
      style={[styles.page, { backgroundColor: theme.bgCanvas }]}
      contentContainerStyle={styles.pageContent}
    >
      {/* On mobile, show compact horizontal tab pills; on desktop, sidebar already handles sub-navigation */}
      {!isDesktop ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.mobileTabs}
        >
          {tabs.map((t) => {
            const active = activeTab === t.key;
            return (
              <Pressable
                key={t.key}
                onPress={() => handleSelect(t.key)}
                style={[
                  styles.mobileTab,
                  {
                    backgroundColor: active ? theme.primary : theme.bgSurface,
                    borderColor: active ? theme.primary : theme.borderDefault,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.mobileTabText,
                    { color: active ? theme.onPrimary : theme.textSecondary },
                  ]}
                >
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {activeTab === 'analytics' && (isAdmin || isManager) ? <AnalyticsTab /> : null}
      {activeTab === 'assignments' && (isAdmin || isManager) ? <AssignmentsTab /> : null}
      {activeTab === 'groups' && (isAdmin || isManager) ? <GroupsTab /> : null}
      {activeTab === 'quiz-reviews' && (isAdmin || isManager) ? <QuizReviewsTab /> : null}
      {activeTab === 'inbox' && (isAdmin || isManager) ? <InboxTab /> : null}
      {activeTab === 'certificate-templates' && (isAdmin || isCreator) ? (
        <CertificateTemplatesTab />
      ) : null}
      {activeTab === 'users' && isAdmin ? <UsersTab currentUserId={user?.id} /> : null}
      {activeTab === 'categories' && isAdmin ? <CategoriesMetricsTab /> : null}
      {activeTab === 'webhooks' && isAdmin ? <WebhooksTab /> : null}
      {activeTab === 'settings' && isAdmin ? <InstanceSettingsTab /> : null}
      {activeTab === 'api-keys' && isAdmin ? <ApiKeysTab /> : null}
      {activeTab === 'ai' && isAdmin ? <AiGovernanceTab /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  pageContent: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 32,
  },
  mobileTabs: {
    gap: 6,
    marginBottom: 14,
  },
  mobileTab: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
  },
  mobileTabText: {
    fontSize: 13,
    fontWeight: '500',
  },
  denied: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  deniedText: {
    fontSize: 14,
  },
});
