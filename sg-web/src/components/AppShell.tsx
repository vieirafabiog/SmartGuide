import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter, useGlobalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  lmsService,
  type GlobalSearchResult,
  type NotificationItem,
} from '../services/lms.service';
import { pushService } from '../services/push.service';
import { aiService } from '../services/ai.service';
import { storageService } from '../services/storage.service';
import { showAlert } from '../utils/dialog';
import { CoreButton, CoreInput, CoreModal } from './ui/CoreUI';
import { LanguageSelector } from './LanguageSelector';

interface NavItem {
  id: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  path: string;
  adminTab?: string;
  children?: NavItem[];
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const { user, isLoading: authLoading, instanceInfo, signOut } = useAuth();
  const { theme, isDark, toggleTheme } = useTheme();
  const { width } = useWindowDimensions();
  const router = useRouter();
  const pathname = usePathname();
  const globalParams = useGlobalSearchParams<{ tab?: string }>();

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/(auth)/login' as any);
    }
  }, [authLoading, user, router]);

  const handleLogout = async () => {
    await signOut();
    router.replace('/(auth)/login' as any);
  };
  const isDesktop = width >= 960;
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [managementExpanded, setManagementExpanded] = useState(true);
  const [selectedAdminTab, setSelectedAdminTab] = useState<string | null>(null);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => {
    if (!pushService.isSupported()) return;
    pushService
      .getCurrentSubscription()
      .then((sub) => setPushSubscribed(Boolean(sub)))
      .catch(() => undefined);
  }, []);

  const handleTogglePush = async () => {
    setPushBusy(true);
    try {
      if (pushSubscribed) {
        await pushService.unsubscribe();
        setPushSubscribed(false);
        showAlert(t('push.title'), t('push.disabledMsg'));
      } else {
        const ok = await pushService.subscribe();
        setPushSubscribed(ok);
        showAlert(t('push.title'), ok ? t('push.enabledMsg') : t('push.permissionDenied'));
      }
    } catch {
      showAlert(t('common.error'), t('push.errorMsg'));
    } finally {
      setPushBusy(false);
    }
  };

  // Notifications state
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  // Global search state (Ctrl+K)
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<GlobalSearchResult | null>(null);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const res = await lmsService.listNotifications();
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications, pathname]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!searchOpen) return;
    if (searchQuery.trim().length < 2) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const res = await lmsService.search(searchQuery.trim());
        setSearchResults(res);
      } catch {
        setSearchResults(null);
      } finally {
        setSearchLoading(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [searchOpen, searchQuery]);

  const urlTabParam =
    Platform.OS === 'web' && typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('tab')
      : null;
  const routeTabParam =
    typeof globalParams.tab === 'string' && globalParams.tab.length > 0
      ? globalParams.tab
      : null;
  const role = user?.role ?? 'user';
  const isAdmin = role === 'admin';
  const isManager = role === 'manager';
  const isCreator = role === 'creator';
  const canManage = isAdmin || isManager;
  const canAuthor = isAdmin || isCreator;

  const defaultAdminTab = isCreator && !canManage ? 'certificate-templates' : 'analytics';
  const activeAdminTab = routeTabParam ?? urlTabParam ?? selectedAdminTab ?? defaultAdminTab;

  const siteName = instanceInfo?.name || 'Smart Guide';
  const [logoUri, setLogoUri] = useState<string | null>(null);
  const [aiAvailable, setAiAvailable] = useState(false);

  useEffect(() => {
    let active = true;
    if (!user) {
      setAiAvailable(false);
      return;
    }
    void aiService
      .getAccess()
      .then((res) => {
        if (active) setAiAvailable(Boolean(res.enabled && res.canAccess));
      })
      .catch(() => {
        if (active) setAiAvailable(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id, pathname]);

  useEffect(() => {
    let active = true;
    if (!instanceInfo?.logoUrl) {
      setLogoUri(null);
      return;
    }
    void storageService
      .resolveMediaUrl(instanceInfo.logoUrl)
      .then((url) => {
        if (active) setLogoUri(url || null);
      })
      .catch(() => {
        if (active) setLogoUri(instanceInfo.logoUrl ?? null);
      });
    return () => {
      active = false;
    };
  }, [instanceInfo?.logoUrl]);

  const navItems: NavItem[] = useMemo(() => {
    const items: NavItem[] = [
      { id: 'learning', label: t('nav.learning'), icon: 'school-outline', path: '/' },
      { id: 'catalog', label: t('nav.catalog'), icon: 'grid-outline', path: '/catalog' },
      { id: 'paths', label: t('nav.paths'), icon: 'git-network-outline', path: '/paths' },
      {
        id: 'certificates',
        label: t('nav.certificates'),
        icon: 'ribbon-outline',
        path: '/certificates',
      },
    ];

    if (canAuthor) {
      items.push({
        id: 'my-trainings',
        label: t('nav.myCourses'),
        icon: 'folder-open-outline',
        path: '/my-trainings',
      });
    }

    if (aiAvailable) {
      items.push({
        id: 'assistant',
        label: t('nav.assistant'),
        icon: 'sparkles-outline',
        path: '/assistant',
      });
    }

    if (canManage || isCreator) {
      const children: NavItem[] = [];
      if (canManage) {
        children.push(
          {
            id: 'analytics',
            label: t('nav.analytics'),
            icon: 'stats-chart-outline',
            path: '/admin?tab=analytics',
            adminTab: 'analytics',
          },
          {
            id: 'assignments',
            label: t('nav.assignments'),
            icon: 'checkbox-outline',
            path: '/admin?tab=assignments',
            adminTab: 'assignments',
          },
          {
            id: 'groups',
            label: t('nav.groups'),
            icon: 'people-outline',
            path: '/admin?tab=groups',
            adminTab: 'groups',
          },
          {
            id: 'quiz-reviews',
            label: t('nav.quizReviews'),
            icon: 'checkmark-done-outline',
            path: '/admin?tab=quiz-reviews',
            adminTab: 'quiz-reviews',
          },
          {
            id: 'inbox',
            label: t('nav.inbox'),
            icon: 'chatbubbles-outline',
            path: '/admin?tab=inbox',
            adminTab: 'inbox',
          },
        );
      }
      if (isAdmin || isCreator) {
        children.push({
          id: 'certificate-templates',
          label: t('nav.certTemplates'),
          icon: 'ribbon-outline',
          path: '/admin?tab=certificate-templates',
          adminTab: 'certificate-templates',
        });
      }
      if (isAdmin) {
        children.push(
          {
            id: 'users',
            label: t('nav.users'),
            icon: 'person-outline',
            path: '/admin?tab=users',
            adminTab: 'users',
          },
          {
            id: 'categories',
            label: t('nav.categories'),
            icon: 'pricetags-outline',
            path: '/admin?tab=categories',
            adminTab: 'categories',
          },
          {
            id: 'webhooks',
            label: t('nav.webhooks'),
            icon: 'git-compare-outline',
            path: '/admin?tab=webhooks',
            adminTab: 'webhooks',
          },
          {
            id: 'api-keys',
            label: t('nav.apiKeys'),
            icon: 'key-outline',
            path: '/admin?tab=api-keys',
            adminTab: 'api-keys',
          },
          {
            id: 'ai',
            label: t('nav.aiGovernance'),
            icon: 'sparkles-outline',
            path: '/admin?tab=ai',
            adminTab: 'ai',
          },
          {
            id: 'settings',
            label: t('nav.settings'),
            icon: 'settings-outline',
            path: '/admin?tab=settings',
            adminTab: 'settings',
          },
        );
      }

      items.push({
        id: 'management',
        label: t('nav.management'),
        icon: 'briefcase-outline',
        path: canManage ? '/admin?tab=analytics' : '/admin?tab=certificate-templates',
        children,
      });
    }

    items.push({
      id: 'help',
      label: t('nav.help'),
      icon: 'book-outline',
      path: '/help',
    });

    return items;
  }, [aiAvailable, canAuthor, canManage, isAdmin, isCreator, t]);

  const isItemActive = (item: NavItem): boolean => {
    if (item.adminTab) {
      return pathname === '/admin' && activeAdminTab === item.adminTab;
    }
    if (item.path === '/') {
      return pathname === '/' || pathname === '/index';
    }
    const isManageTrainingRoute =
      pathname.startsWith('/training/create') ||
      pathname.endsWith('/edit') ||
      pathname.endsWith('/share') ||
      pathname.endsWith('/progress');
    if (item.path === '/assistant' && pathname.startsWith('/assistant')) {
      return true;
    }
    if (item.path === '/help' && pathname.startsWith('/help')) {
      return true;
    }
    if (item.path === '/my-trainings' && isManageTrainingRoute) {
      return true;
    }
    if (item.path === '/catalog' && pathname.startsWith('/training/') && !isManageTrainingRoute) {
      return true;
    }
    return pathname === item.path;
  };

  const handleNavigate = (path: string, adminTab?: string) => {
    setMobileDrawerOpen(false);
    if (adminTab) {
      setSelectedAdminTab(adminTab);
      router.push({ pathname: '/admin', params: { tab: adminTab } } as any);
      return;
    }
    setSelectedAdminTab(null);
    router.push(path as any);
  };

  const renderNavList = (collapsed: boolean) => (
    <ScrollView
      showsVerticalScrollIndicator={false}
      style={[
        styles.sidebarNav,
        Platform.OS === 'web'
          ? ({ scrollbarWidth: 'none', msOverflowStyle: 'none' } as any)
          : null,
      ]}
      contentContainerStyle={styles.sidebarNavContent}
    >
      {navItems.map((item) => {
        if (item.children && item.children.length > 0) {
          const groupActive = item.children.some((c) => isItemActive(c));
          return (
            <View key={item.id}>
              <Pressable
                onPress={() => {
                  if (collapsed) {
                    setSidebarCollapsed(false);
                    setManagementExpanded(true);
                    handleNavigate(item.children![0]!.path, item.children![0]!.adminTab);
                  } else {
                    setManagementExpanded((prev) => !prev);
                  }
                }}
                style={[
                  styles.navItem,
                  collapsed && styles.navItemCollapsed,
                  collapsed && groupActive && { backgroundColor: theme.primaryContainer },
                ]}
              >
                <Ionicons
                  name={item.icon}
                  size={18}
                  color={collapsed && groupActive ? theme.onPrimaryContainer : theme.textSecondary}
                />
                {!collapsed ? (
                  <>
                    <Text
                      style={[styles.navItemLabel, { color: theme.textSecondary, flex: 1 }]}
                      numberOfLines={1}
                    >
                      {item.label}
                    </Text>
                    <Ionicons
                      name={managementExpanded ? 'chevron-up' : 'chevron-down'}
                      size={15}
                      color={theme.textMuted}
                    />
                  </>
                ) : null}
              </Pressable>

              {!collapsed && managementExpanded ? (
                <View style={[styles.navSublist, { borderLeftColor: theme.borderSubtle }]}>
                  {item.children.map((sub) => {
                    const active = isItemActive(sub);
                    return (
                      <Pressable
                        key={sub.id}
                        onPress={() => handleNavigate(sub.path, sub.adminTab)}
                        style={[
                          styles.navSubItem,
                          active && { backgroundColor: theme.primaryContainer },
                        ]}
                      >
                        <Ionicons
                          name={sub.icon}
                          size={16}
                          color={active ? theme.onPrimaryContainer : theme.textSecondary}
                        />
                        <Text
                          style={[
                            styles.navSubLabel,
                            {
                              color: active ? theme.onPrimaryContainer : theme.textSecondary,
                              fontWeight: active ? '600' : '400',
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {sub.label}
                        </Text>
                        {active ? (
                          <View
                            style={[styles.activeRightPill, { backgroundColor: theme.primary }]}
                          />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          );
        }

        const active = isItemActive(item);
        return (
          <Pressable
            key={item.id}
            onPress={() => handleNavigate(item.path)}
            style={[
              styles.navItem,
              collapsed && styles.navItemCollapsed,
              active && { backgroundColor: theme.primaryContainer },
            ]}
          >
            <Ionicons
              name={item.icon}
              size={18}
              color={active ? theme.onPrimaryContainer : theme.textSecondary}
            />
            {!collapsed ? (
              <Text
                style={[
                  styles.navItemLabel,
                  {
                    color: active ? theme.onPrimaryContainer : theme.textSecondary,
                    fontWeight: active ? '600' : '500',
                  },
                ]}
                numberOfLines={1}
              >
                {item.label}
              </Text>
            ) : null}
            {!collapsed && active ? (
              <View style={[styles.activeRightPill, { backgroundColor: theme.primary }]} />
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );

  if (isDesktop) {
    return (
      <View style={[styles.desktopShell, { backgroundColor: theme.bgCanvas }]}>
        <View style={[styles.sidebar, sidebarCollapsed && styles.sidebarCollapsed]}>
          <View style={[styles.sidebarHead, sidebarCollapsed && styles.sidebarHeadCollapsed]}>
            <Pressable
              onPress={() =>
                sidebarCollapsed ? setSidebarCollapsed(false) : handleNavigate('/')
              }
              style={[styles.brandBtn, sidebarCollapsed && styles.brandBtnCollapsed]}
            >
              {logoUri ? (
                <Image source={{ uri: logoUri }} style={styles.brandLogo} resizeMode="contain" />
              ) : (
                <Ionicons name="school-outline" size={22} color={theme.primary} />
              )}
              {!sidebarCollapsed ? (
                <Text style={[styles.brandName, { color: theme.textPrimary }]} numberOfLines={1}>
                  {siteName}
                </Text>
              ) : null}
            </Pressable>

            {!sidebarCollapsed ? (
              <Pressable
                onPress={() => setSidebarCollapsed(true)}
                style={styles.collapseBtn}
                accessibilityLabel={t('nav.collapseMenu')}
              >
                <Ionicons name="chevron-back" size={16} color={theme.textMuted} />
              </Pressable>
            ) : null}
          </View>

          {renderNavList(sidebarCollapsed)}
        </View>

        <View style={styles.contentColumn}>
          <View style={styles.topbar}>
            <View style={styles.topbarLeft} />
            <View style={styles.topbarRight}>
              <Pressable
                onPress={() => setSearchOpen(true)}
                style={[
                  styles.searchTrigger,
                  { backgroundColor: theme.bgSurface, borderColor: theme.borderSubtle },
                ]}
              >
                <Ionicons name="search-outline" size={15} color={theme.textMuted} />
                <Text style={[styles.searchTriggerText, { color: theme.textMuted }]}>
                  {t('nav.searchShortcut')}
                </Text>
                {Platform.OS === 'web' ? (
                  <Text
                    style={[
                      styles.kbdHint,
                      { color: theme.textMuted, borderColor: theme.borderSubtle },
                    ]}
                  >
                    Ctrl+K
                  </Text>
                ) : null}
              </Pressable>

              <Pressable
                onPress={() => {
                  setNotifOpen(true);
                  void loadNotifications();
                }}
                style={styles.topbarIconBtn}
                accessibilityLabel={t('nav.notifications')}
              >
                <Ionicons name="notifications-outline" size={18} color={theme.textSecondary} />
                {unreadCount > 0 ? (
                  <View style={[styles.notifBadge, { backgroundColor: theme.primary }]}>
                    <Text style={styles.notifBadgeText}>
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </Text>
                  </View>
                ) : null}
              </Pressable>

              <Pressable
                onPress={toggleTheme}
                style={styles.topbarIconBtn}
                accessibilityLabel={t('nav.toggleTheme')}
              >
                <Ionicons
                  name={isDark ? 'sunny-outline' : 'moon-outline'}
                  size={18}
                  color={theme.textSecondary}
                />
              </Pressable>

              <LanguageSelector compact />

              {user ? (
                <View style={styles.userChip}>
                  <Ionicons name="person-circle-outline" size={19} color={theme.textSecondary} />
                  <Text style={[styles.userName, { color: theme.textPrimary }]} numberOfLines={1}>
                    {user.name}
                  </Text>
                </View>
              ) : null}

              <Pressable onPress={() => void handleLogout()} style={styles.logoutBtn}>
                <Ionicons name="log-out-outline" size={17} color={theme.textSecondary} />
                <Text style={[styles.logoutText, { color: theme.textSecondary }]}>
                  {t('nav.signOut')}
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.mainContent}>{children}</View>
        </View>

        <CoreModal
          visible={notifOpen}
          title={t('notifications.title')}
          onClose={() => setNotifOpen(false)}
          footer={
            <>
              {unreadCount > 0 ? (
                <CoreButton
                  label={t('notifications.markAllRead')}
                  variant="default"
                  onPress={async () => {
                    await lmsService.markAllNotificationsRead();
                    await loadNotifications();
                  }}
                />
              ) : null}
              <CoreButton
                label={t('common.close')}
                variant="primary"
                onPress={() => setNotifOpen(false)}
              />
            </>
          }
        >
          {pushService.isSupported() ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                padding: 10,
                marginBottom: 12,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: theme.borderSubtle,
                backgroundColor: theme.bgElevated,
                flexWrap: 'wrap',
              }}
            >
              <View style={{ flex: 1, minWidth: 160 }}>
                <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>
                  {t('push.title')}
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 11.5 }}>
                  {pushSubscribed ? t('push.activeStatus') : t('push.inactiveStatus')}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {pushSubscribed ? (
                  <CoreButton
                    label={t('push.testBtn')}
                    size="sm"
                    variant="default"
                    onPress={async () => {
                      await pushService.sendTestPush();
                      showAlert(t('push.title'), t('push.testSent'));
                    }}
                  />
                ) : null}
                <CoreButton
                  label={pushSubscribed ? t('push.disableBtn') : t('push.enableBtn')}
                  size="sm"
                  variant={pushSubscribed ? 'default' : 'primary'}
                  disabled={pushBusy}
                  onPress={() => void handleTogglePush()}
                />
              </View>
            </View>
          ) : null}

          {notifications.length === 0 ? (
            <Text style={{ color: theme.textMuted, fontSize: 13 }}>
              {t('notifications.empty')}
            </Text>
          ) : (
            <View style={{ gap: 8 }}>
              {notifications.map((n) => (
                <Pressable
                  key={n.id}
                  onPress={async () => {
                    if (!n.isRead) {
                      await lmsService.markNotificationRead(n.id);
                      await loadNotifications();
                    }
                    setNotifOpen(false);
                    if (n.linkPath) router.push(n.linkPath as any);
                  }}
                  style={{
                    padding: 10,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: n.isRead ? theme.borderSubtle : theme.primaryBorder,
                    backgroundColor: n.isRead ? theme.bgInput : theme.primaryContainer,
                  }}
                >
                  <Text style={{ color: theme.textPrimary, fontSize: 13.5, fontWeight: '600' }}>
                    {n.title}
                  </Text>
                  {n.message ? (
                    <Text style={{ color: theme.textSecondary, fontSize: 12.5, marginTop: 2 }}>
                      {n.message}
                    </Text>
                  ) : null}
                </Pressable>
              ))}
            </View>
          )}
        </CoreModal>

        <CoreModal
          visible={searchOpen}
          title={t('searchModal.title')}
          onClose={() => setSearchOpen(false)}
          maxWidth={600}
        >
          <CoreInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder={t('searchModal.placeholder')}
            autoFocus
          />
          {searchLoading ? (
            <View style={{ paddingVertical: 20, alignItems: 'center' }}>
              <ActivityIndicator size="small" color={theme.primary} />
            </View>
          ) : searchResults ? (
            <View style={{ marginTop: 14, gap: 12 }}>
              {searchResults.trainings.length === 0 && searchResults.steps.length === 0 ? (
                <Text style={{ color: theme.textMuted, fontSize: 13 }}>
                  {t('searchModal.empty')}
                </Text>
              ) : null}
              {searchResults.trainings.length > 0 ? (
                <View style={{ gap: 6 }}>
                  <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' }}>
                    {t('searchModal.trainingsSection')}
                  </Text>
                  {searchResults.trainings.map((tr) => (
                    <Pressable
                      key={tr.id}
                      onPress={() => {
                        setSearchOpen(false);
                        router.push(`/training/${tr.id}` as any);
                      }}
                      style={{
                        padding: 9,
                        borderRadius: 6,
                        borderWidth: 1,
                        borderColor: theme.borderSubtle,
                        backgroundColor: theme.bgInput,
                      }}
                    >
                      <Text style={{ color: theme.textPrimary, fontSize: 13.5, fontWeight: '600' }}>
                        {tr.title}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              {searchResults.steps.length > 0 ? (
                <View style={{ gap: 6 }}>
                  <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' }}>
                    {t('searchModal.stepsSection')}
                  </Text>
                  {searchResults.steps.map((st) => (
                    <Pressable
                      key={st.stepId}
                      onPress={() => {
                        setSearchOpen(false);
                        router.push(`/training/${st.trainingId}` as any);
                      }}
                      style={{
                        padding: 9,
                        borderRadius: 6,
                        borderWidth: 1,
                        borderColor: theme.borderSubtle,
                        backgroundColor: theme.bgInput,
                      }}
                    >
                      <Text style={{ color: theme.textPrimary, fontSize: 13.5, fontWeight: '600' }}>
                        {st.stepTitle}
                      </Text>
                      <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                        {st.trainingTitle}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}
        </CoreModal>
      </View>
    );
  }

  // Mobile / Tablet shell
  const mobileBottomItems = [
    { id: 'learning', label: t('nav.tabLearning'), icon: 'school-outline' as const, path: '/' },
    { id: 'catalog', label: t('nav.catalog'), icon: 'grid-outline' as const, path: '/catalog' },
    {
      id: 'certificates',
      label: t('nav.certificates'),
      icon: 'ribbon-outline' as const,
      path: '/certificates',
    },
    ...(canAuthor
      ? [
          {
            id: 'my-trainings',
            label: t('nav.tabCourses'),
            icon: 'folder-open-outline' as const,
            path: '/my-trainings',
          },
        ]
      : []),
    ...(canManage || isCreator
      ? [
          {
            id: 'admin',
            label: t('nav.management'),
            icon: 'briefcase-outline' as const,
            path: canManage ? '/admin?tab=analytics' : '/admin?tab=certificate-templates',
            adminTab: canManage ? 'analytics' : 'certificate-templates',
          },
        ]
      : []),
  ];

  return (
    <View style={[styles.mobileShell, { backgroundColor: theme.bgCanvas }]}>
      <View style={[styles.mobileTopbar, { backgroundColor: theme.bgCanvas }]}>
        <View style={styles.mobileTopbarLeft}>
          <Pressable
            onPress={() => setMobileDrawerOpen(true)}
            style={styles.topbarIconBtn}
            accessibilityLabel={t('nav.openMenu')}
          >
            <Ionicons name="menu" size={22} color={theme.textPrimary} />
          </Pressable>
          {logoUri ? (
            <Image source={{ uri: logoUri }} style={styles.brandLogo} resizeMode="contain" />
          ) : (
            <Ionicons name="school-outline" size={20} color={theme.primary} />
          )}
          <Text style={[styles.brandName, { color: theme.textPrimary }]} numberOfLines={1}>
            {siteName}
          </Text>
        </View>
        <View style={styles.mobileTopbarRight}>
          <Pressable onPress={() => setSearchOpen(true)} style={styles.topbarIconBtn}>
            <Ionicons name="search-outline" size={18} color={theme.textSecondary} />
          </Pressable>
          <Pressable
            onPress={() => {
              setNotifOpen(true);
              void loadNotifications();
            }}
            style={styles.topbarIconBtn}
          >
            <Ionicons name="notifications-outline" size={18} color={theme.textSecondary} />
            {unreadCount > 0 ? (
              <View style={[styles.notifBadge, { backgroundColor: theme.primary }]}>
                <Text style={styles.notifBadgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
              </View>
            ) : null}
          </Pressable>
          <LanguageSelector compact />
          <Pressable onPress={toggleTheme} style={styles.topbarIconBtn}>
            <Ionicons
              name={isDark ? 'sunny-outline' : 'moon-outline'}
              size={18}
              color={theme.textSecondary}
            />
          </Pressable>
          <Pressable onPress={() => void handleLogout()} style={styles.topbarIconBtn}>
            <Ionicons name="log-out-outline" size={18} color={theme.textSecondary} />
          </Pressable>
        </View>
      </View>

      <Modal
        visible={mobileDrawerOpen}
        transparent
        animationType="none"
        onRequestClose={() => setMobileDrawerOpen(false)}
      >
        <View style={styles.drawerOverlay}>
          <View
            style={[
              styles.drawerPanel,
              { backgroundColor: theme.bgCanvas, borderRightColor: theme.borderSubtle },
            ]}
          >
            <View style={styles.sidebarHead}>
              <View style={styles.brandBtn}>
                {logoUri ? (
                  <Image source={{ uri: logoUri }} style={styles.brandLogo} resizeMode="contain" />
                ) : (
                  <Ionicons name="school-outline" size={20} color={theme.primary} />
                )}
                <Text style={[styles.brandName, { color: theme.textPrimary }]}>{siteName}</Text>
              </View>
              <Pressable onPress={() => setMobileDrawerOpen(false)} style={styles.collapseBtn}>
                <Ionicons name="close" size={18} color={theme.textSecondary} />
              </Pressable>
            </View>
            {renderNavList(false)}
          </View>
          <Pressable
            style={[styles.drawerBackdrop, { backgroundColor: theme.bgBackdrop }]}
            onPress={() => setMobileDrawerOpen(false)}
          />
        </View>
      </Modal>

      <View style={styles.mainContent}>{children}</View>

      <View
        style={[
          styles.mobileBottomBar,
          { backgroundColor: theme.bgSurface, borderTopColor: theme.borderSubtle },
        ]}
      >
        {mobileBottomItems.map((tab) => {
          const active =
            tab.path === '/'
              ? pathname === '/' || pathname === '/index'
              : pathname.startsWith(tab.path.split('?')[0]!);
          return (
            <Pressable
              key={tab.id}
              onPress={() => handleNavigate(tab.path, 'adminTab' in tab ? tab.adminTab : undefined)}
              style={styles.mobileBottomTab}
            >
              <Ionicons
                name={tab.icon}
                size={20}
                color={active ? theme.primary : theme.textMuted}
              />
              <Text
                style={[
                  styles.mobileBottomLabel,
                  { color: active ? theme.primary : theme.textMuted },
                ]}
                numberOfLines={1}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  desktopShell: {
    flex: 1,
    flexDirection: 'row',
    ...(Platform.OS === 'web' ? ({ height: '100vh', overflow: 'hidden' } as any) : {}),
  },
  sidebar: {
    width: 232,
    paddingHorizontal: 10,
    paddingBottom: 12,
    backgroundColor: 'transparent',
  },
  sidebarCollapsed: {
    width: 64,
    paddingHorizontal: 8,
  },
  sidebarHead: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  sidebarHeadCollapsed: {
    justifyContent: 'center',
  },
  brandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  brandBtnCollapsed: {
    flex: 0,
    width: 40,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 0,
  },
  brandLogo: {
    width: 24,
    height: 24,
  },
  brandName: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  collapseBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sidebarNav: { flex: 1 },
  sidebarNavContent: { gap: 2, paddingVertical: 6 },
  navItem: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
  navItemCollapsed: {
    width: 40,
    height: 36,
    paddingHorizontal: 0,
    justifyContent: 'center',
    alignSelf: 'center',
  },
  navItemLabel: { fontSize: 13.5 },
  navSublist: {
    marginLeft: 14,
    paddingLeft: 10,
    paddingVertical: 3,
    borderLeftWidth: 1,
    gap: 2,
  },
  navSubItem: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minHeight: 30,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
  navSubLabel: { fontSize: 13 },
  activeRightPill: {
    position: 'absolute',
    right: 4,
    top: 7,
    bottom: 7,
    width: 3,
    borderRadius: 999,
  },
  contentColumn: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'column',
  },
  topbar: {
    height: 58,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'transparent',
  },
  topbarLeft: { flex: 1 },
  topbarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  topbarIconBtn: {
    position: 'relative',
    width: 34,
    height: 34,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: 1,
    marginRight: 4,
  },
  searchTriggerText: {
    fontSize: 12.5,
  },
  kbdHint: {
    fontSize: 11,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: 1,
  },
  notifBadge: {
    position: 'absolute',
    top: 3,
    right: 3,
    minWidth: 15,
    height: 15,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  notifBadgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '700',
  },
  userChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
  },
  userName: {
    fontSize: 13,
    fontWeight: '600',
    maxWidth: 180,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
  logoutText: {
    fontSize: 13,
    fontWeight: '500',
  },
  mainContent: {
    flex: 1,
    minWidth: 0,
  },
  mobileShell: { flex: 1 },
  mobileTopbar: {
    height: 54,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  mobileTopbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  mobileTopbarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
  },
  drawerPanel: {
    width: 260,
    height: '100%',
    paddingHorizontal: 10,
    borderRightWidth: 1,
  },
  drawerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 25, 37, 0.45)',
  },
  mobileBottomBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    height: 56,
    alignItems: 'center',
  },
  mobileBottomTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 4,
  },
  mobileBottomLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
});
