import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import {
  HELP_ARTICLES,
  type HelpLocale,
  type HelpRole,
} from '../../data/helpContent';
import {
  CoreButton,
  CoreInput,
  FilterBar,
  PageHeader,
  SectionCard,
  StatusPill,
  SurfaceCard,
} from '../../components/ui/CoreUI';

type RoleFilter = 'all' | HelpRole;

function resolveHelpLocale(lang: string | undefined): HelpLocale {
  if (lang?.startsWith('en')) return 'en';
  if (lang?.startsWith('es')) return 'es';
  return 'pt-BR';
}

export default function HelpScreen() {
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();
  const { user } = useAuth();
  const router = useRouter();
  const { width } = useWindowDimensions();

  const locale = resolveHelpLocale(i18n.language);
  const isWide = width >= 920;

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [selectedId, setSelectedId] = useState<string>(HELP_ARTICLES[0]!.id);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return HELP_ARTICLES.filter((article) => {
      if (roleFilter !== 'all' && article.role !== roleFilter) return false;
      if (!q) return true;
      const c = article.content[locale];
      return (
        c.title.toLowerCase().includes(q) ||
        c.summary.toLowerCase().includes(q) ||
        c.whenToUse.toLowerCase().includes(q) ||
        c.steps.some(
          (s) => s.title.toLowerCase().includes(q) || s.detail.toLowerCase().includes(q),
        ) ||
        (c.table
          ? c.table.rows.some((r) => r.some((cell) => cell.toLowerCase().includes(q)))
          : false) ||
        (c.faq
          ? c.faq.some((f) => f.q.toLowerCase().includes(q) || f.a.toLowerCase().includes(q))
          : false) ||
        (c.tip ? c.tip.toLowerCase().includes(q) : false)
      );
    });
  }, [locale, roleFilter, search]);

  const activeIndex = useMemo(() => {
    const idx = filtered.findIndex((a) => a.id === selectedId);
    return idx >= 0 ? idx : 0;
  }, [filtered, selectedId]);

  const activeArticle = filtered[activeIndex] ?? null;
  const prevArticle = activeIndex > 0 ? filtered[activeIndex - 1] : null;
  const nextArticle = activeIndex < filtered.length - 1 ? filtered[activeIndex + 1] : null;

  const roleLabel = (role: HelpRole) => {
    if (role === 'learner') return t('help.roleLearner');
    if (role === 'creator') return t('help.roleCreator');
    return t('help.roleAdmin');
  };

  const roleTone = (role: HelpRole): 'ok' | 'primary' | 'neutral' => {
    if (role === 'learner') return 'ok';
    if (role === 'creator') return 'primary';
    return 'neutral';
  };

  const canOpenActionRoute = (route?: string): boolean => {
    if (!route) return false;
    const role = user?.role ?? 'user';
    if (route.startsWith('/admin?tab=ai') || route.startsWith('/admin?tab=users')) {
      return role === 'admin';
    }
    if (route.startsWith('/admin?tab=certificate-templates')) {
      return role === 'admin' || role === 'creator';
    }
    if (route.startsWith('/admin')) {
      return role === 'admin' || role === 'manager';
    }
    if (route.startsWith('/my-trainings')) {
      return role === 'admin' || role === 'creator';
    }
    return true;
  };

  return (
    <ScrollView
      style={[styles.page, { backgroundColor: theme.bgCanvas }]}
      contentContainerStyle={styles.pageContent}
    >
      <PageHeader title={t('help.title')} subtitle={t('help.subtitle')} />

      <FilterBar>
        <CoreInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('help.searchPlaceholder')}
          style={{ flex: 1, minWidth: 220 }}
        />
        {(
          [
            { key: 'all', label: t('common.all') },
            { key: 'learner', label: t('help.roleLearner') },
            { key: 'creator', label: t('help.roleCreator') },
            { key: 'admin', label: t('help.roleAdmin') },
          ] as Array<{ key: RoleFilter; label: string }>
        ).map((chip) => (
          <CoreButton
            key={chip.key}
            label={chip.label}
            size="sm"
            variant={roleFilter === chip.key ? 'primary' : 'default'}
            onPress={() => setRoleFilter(chip.key)}
          />
        ))}
      </FilterBar>

      {filtered.length === 0 ? (
        <SurfaceCard style={styles.emptyCard}>
          <Ionicons name="search-outline" size={28} color={theme.textMuted} />
          <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
            {t('help.emptyTitle')}
          </Text>
          <Text style={[styles.emptySubtitle, { color: theme.textMuted }]}>
            {t('help.emptySubtitle')}
          </Text>
          <CoreButton
            label={t('help.clearFilters')}
            size="sm"
            variant="default"
            onPress={() => {
              setSearch('');
              setRoleFilter('all');
            }}
          />
        </SurfaceCard>
      ) : (
        <View style={[styles.layout, !isWide && styles.layoutStack]}>
          {/* Lista de tópicos */}
          <SurfaceCard style={[styles.topicList, isWide && styles.topicListDesktop]}>
            <Text style={[styles.topicListHeading, { color: theme.textMuted }]}>
              {t('help.topicsCount', { count: filtered.length })}
            </Text>
            <View style={{ gap: 6 }}>
              {filtered.map((article) => {
                const c = article.content[locale];
                const isSelected = activeArticle?.id === article.id;
                return (
                  <Pressable
                    key={article.id}
                    onPress={() => {
                      setSelectedId(article.id);
                      setOpenFaqIdx(0);
                    }}
                    style={[
                      styles.topicItem,
                      {
                        backgroundColor: isSelected ? theme.primaryContainer : 'transparent',
                        borderColor: isSelected ? theme.primary : theme.borderSubtle,
                      },
                    ]}
                  >
                    <Ionicons
                      name={article.icon}
                      size={18}
                      color={isSelected ? theme.onPrimaryContainer : theme.textSecondary}
                    />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text
                        style={[
                          styles.topicTitle,
                          {
                            color: isSelected ? theme.onPrimaryContainer : theme.textPrimary,
                          },
                        ]}
                        numberOfLines={2}
                      >
                        {c.title}
                      </Text>
                      <Text
                        style={[
                          styles.topicRole,
                          {
                            color: isSelected ? theme.onPrimaryContainer : theme.textMuted,
                          },
                        ]}
                      >
                        {roleLabel(article.role)} · {t('help.readMinutes', { min: article.readMinutes })}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </SurfaceCard>

          {/* Conteúdo detalhado do artigo */}
          {activeArticle ? (
            <View style={{ flex: 1, gap: 14 }}>
              <SectionCard
                title={activeArticle.content[locale].title}
                subtitle={activeArticle.content[locale].summary}
                icon={activeArticle.icon}
                actionLabel={
                  canOpenActionRoute(activeArticle.actionRoute)
                    ? t('help.openScreen')
                    : undefined
                }
                onAction={
                  canOpenActionRoute(activeArticle.actionRoute)
                    ? () => router.push(activeArticle.actionRoute as any)
                    : undefined
                }
              >
                <View style={styles.metaRow}>
                  <StatusPill
                    label={roleLabel(activeArticle.role)}
                    tone={roleTone(activeArticle.role)}
                  />
                  <Text style={{ color: theme.textMuted, fontSize: 12.5 }}>
                    {t('help.stepsLabel', {
                      count: activeArticle.content[locale].steps.length,
                    })}{' '}
                    · {t('help.readMinutes', { min: activeArticle.readMinutes })}
                  </Text>
                </View>

                {/* Para que serve */}
                <View
                  style={[
                    styles.whenBox,
                    { backgroundColor: theme.bgElevated, borderColor: theme.borderSubtle },
                  ]}
                >
                  <Text style={[styles.whenLabel, { color: theme.primary }]}>
                    {t('help.whenToUse')}
                  </Text>
                  <Text style={[styles.whenText, { color: theme.textPrimary }]}>
                    {activeArticle.content[locale].whenToUse}
                  </Text>
                </View>

                {/* Passo a passo detalhado */}
                <View style={styles.stepsList}>
                  {activeArticle.content[locale].steps.map((step, idx) => (
                    <View
                      key={idx}
                      style={[
                        styles.stepRow,
                        {
                          backgroundColor: theme.bgElevated,
                          borderColor: theme.borderSubtle,
                        },
                      ]}
                    >
                      <View style={[styles.stepBadge, { backgroundColor: theme.primary }]}>
                        <Text style={[styles.stepBadgeText, { color: theme.onPrimary }]}>
                          {idx + 1}
                        </Text>
                      </View>
                      <View style={{ flex: 1, gap: 3 }}>
                        <Text style={[styles.stepTitle, { color: theme.textPrimary }]}>
                          {step.title}
                        </Text>
                        <Text style={[styles.stepDetail, { color: theme.textSecondary }]}>
                          {step.detail}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>

                {/* Tabela comparativa (quando houver) */}
                {activeArticle.content[locale].table ? (
                  <ScrollView horizontal style={{ marginTop: 16 }}>
                    <View style={[styles.compTable, { borderColor: theme.borderDefault }]}>
                      <View style={[styles.compRow, { backgroundColor: theme.bgElevated }]}>
                        {activeArticle.content[locale].table!.headers.map((h, hIdx) => (
                          <View
                            key={hIdx}
                            style={[styles.compCell, { borderColor: theme.borderSubtle }]}
                          >
                            <Text style={{ fontWeight: '700', fontSize: 12.5, color: theme.textPrimary }}>
                              {h}
                            </Text>
                          </View>
                        ))}
                      </View>
                      {activeArticle.content[locale].table!.rows.map((row, rIdx) => (
                        <View key={rIdx} style={styles.compRow}>
                          {row.map((cell, cIdx) => (
                            <View
                              key={cIdx}
                              style={[styles.compCell, { borderColor: theme.borderSubtle }]}
                            >
                              <Text
                                style={{
                                  fontSize: 13,
                                  fontWeight: cIdx === 0 ? '600' : '400',
                                  color: cIdx === 0 ? theme.textPrimary : theme.textSecondary,
                                }}
                              >
                                {cell}
                              </Text>
                            </View>
                          ))}
                        </View>
                      ))}
                    </View>
                  </ScrollView>
                ) : null}

                {/* Dica prática */}
                {activeArticle.content[locale].tip ? (
                  <View
                    style={[
                      styles.calloutBox,
                      {
                        backgroundColor: theme.primaryContainer,
                        borderLeftColor: theme.primary,
                      },
                    ]}
                  >
                    <Ionicons name="bulb-outline" size={18} color={theme.onPrimaryContainer} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.calloutLabel, { color: theme.onPrimaryContainer }]}>
                        {t('help.tipLabel')}
                      </Text>
                      <Text style={[styles.calloutText, { color: theme.onPrimaryContainer }]}>
                        {activeArticle.content[locale].tip}
                      </Text>
                    </View>
                  </View>
                ) : null}

                {/* Aviso / Atenção */}
                {activeArticle.content[locale].warning ? (
                  <View
                    style={[
                      styles.calloutBox,
                      {
                        backgroundColor: theme.warnBg,
                        borderLeftColor: theme.warnBorder,
                      },
                    ]}
                  >
                    <Ionicons name="alert-circle-outline" size={18} color={theme.warnText} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.calloutLabel, { color: theme.warnText }]}>
                        {t('help.warningLabel')}
                      </Text>
                      <Text style={[styles.calloutText, { color: theme.warnText }]}>
                        {activeArticle.content[locale].warning}
                      </Text>
                    </View>
                  </View>
                ) : null}

                {/* Perguntas frequentes */}
                {activeArticle.content[locale].faq &&
                activeArticle.content[locale].faq!.length > 0 ? (
                  <View style={{ marginTop: 18, gap: 8 }}>
                    <Text style={[styles.faqHeading, { color: theme.textPrimary }]}>
                      {t('help.faqTitle')}
                    </Text>
                    {activeArticle.content[locale].faq!.map((item, fIdx) => {
                      const expanded = openFaqIdx === fIdx;
                      return (
                        <Pressable
                          key={fIdx}
                          onPress={() => setOpenFaqIdx(expanded ? null : fIdx)}
                          style={[
                            styles.faqItem,
                            {
                              backgroundColor: theme.bgElevated,
                              borderColor: theme.borderSubtle,
                            },
                          ]}
                        >
                          <View style={styles.faqHeader}>
                            <Text style={[styles.faqQ, { color: theme.textPrimary }]}>
                              {item.q}
                            </Text>
                            <Ionicons
                              name={expanded ? 'chevron-up' : 'chevron-down'}
                              size={16}
                              color={theme.textMuted}
                            />
                          </View>
                          {expanded ? (
                            <Text style={[styles.faqA, { color: theme.textSecondary }]}>
                              {item.a}
                            </Text>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}

                {/* Navegação Anterior / Próximo */}
                <View style={[styles.navFooter, { borderTopColor: theme.borderSubtle }]}>
                  {prevArticle ? (
                    <CoreButton
                      label={`${t('help.prevTopic')}: ${prevArticle.content[locale].title.slice(0, 28)}`}
                      icon="arrow-back"
                      size="sm"
                      variant="default"
                      onPress={() => {
                        setSelectedId(prevArticle.id);
                        setOpenFaqIdx(0);
                      }}
                    />
                  ) : (
                    <View />
                  )}
                  {nextArticle ? (
                    <CoreButton
                      label={`${t('help.nextTopic')}: ${nextArticle.content[locale].title.slice(0, 28)}`}
                      icon="arrow-forward"
                      size="sm"
                      variant="tonal"
                      onPress={() => {
                        setSelectedId(nextArticle.id);
                        setOpenFaqIdx(0);
                      }}
                    />
                  ) : null}
                </View>
              </SectionCard>
            </View>
          ) : null}
        </View>
      )}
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
  emptyCard: {
    alignItems: 'center',
    paddingVertical: 40,
    gap: 8,
  },
  emptyTitle: { fontSize: 15, fontWeight: '700' },
  emptySubtitle: { fontSize: 13, textAlign: 'center' },
  layout: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
  },
  layoutStack: { flexDirection: 'column' },
  topicList: { gap: 10, width: '100%' },
  topicListDesktop: { width: 320 },
  topicListHeading: {
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  topicItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  topicTitle: { fontSize: 13.5, fontWeight: '600', lineHeight: 18 },
  topicRole: { fontSize: 11.5, fontWeight: '500' },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  whenBox: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    gap: 3,
    marginBottom: 14,
  },
  whenLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  whenText: { fontSize: 13.5, lineHeight: 20 },
  stepsList: { gap: 10 },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
  },
  stepBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepBadgeText: { fontSize: 12, fontWeight: '700' },
  stepTitle: { fontSize: 14, fontWeight: '700', lineHeight: 20 },
  stepDetail: { fontSize: 13.5, lineHeight: 20 },
  compTable: { borderWidth: 1, borderRadius: 8, overflow: 'hidden' },
  compRow: { flexDirection: 'row' },
  compCell: {
    minWidth: 160,
    maxWidth: 280,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRightWidth: 1,
    borderBottomWidth: 1,
  },
  calloutBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 14,
    padding: 12,
    borderRadius: 8,
    borderLeftWidth: 3,
  },
  calloutLabel: { fontSize: 12, fontWeight: '700' },
  calloutText: { fontSize: 13.5, lineHeight: 20 },
  faqHeading: { fontSize: 14.5, fontWeight: '700' },
  faqItem: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    gap: 6,
  },
  faqHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  faqQ: { flex: 1, fontSize: 13.5, fontWeight: '600' },
  faqA: { fontSize: 13, lineHeight: 19 },
  navFooter: {
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
});
