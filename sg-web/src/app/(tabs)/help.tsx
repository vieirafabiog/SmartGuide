import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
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
  const { width } = useWindowDimensions();

  const locale = resolveHelpLocale(i18n.language);
  const isWide = width >= 920;

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [selectedId, setSelectedId] = useState<string>(HELP_ARTICLES[0]!.id);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return HELP_ARTICLES.filter((article) => {
      if (roleFilter !== 'all' && article.role !== roleFilter) return false;
      if (!q) return true;
      const c = article.content[locale];
      return (
        c.title.toLowerCase().includes(q) ||
        c.summary.toLowerCase().includes(q) ||
        c.steps.some((s) => s.toLowerCase().includes(q)) ||
        (c.tip ? c.tip.toLowerCase().includes(q) : false)
      );
    });
  }, [locale, roleFilter, search]);

  const activeArticle = useMemo(() => {
    const found = filtered.find((a) => a.id === selectedId);
    return found ?? filtered[0] ?? null;
  }, [filtered, selectedId]);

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
                    onPress={() => setSelectedId(article.id)}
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
                        {roleLabel(article.role)}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </SurfaceCard>

          {/* Conteúdo do artigo selecionado */}
          {activeArticle ? (
            <View style={{ flex: 1 }}>
              <SectionCard
                title={activeArticle.content[locale].title}
                subtitle={activeArticle.content[locale].summary}
                icon={activeArticle.icon}
              >
                <View style={styles.metaRow}>
                  <StatusPill
                    label={roleLabel(activeArticle.role)}
                    tone={roleTone(activeArticle.role)}
                  />
                  <Text style={{ color: theme.textMuted, fontSize: 12.5 }}>
                    {t('help.stepsLabel', {
                      count: activeArticle.content[locale].steps.length,
                    })}
                  </Text>
                </View>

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
                      <Text style={[styles.stepText, { color: theme.textPrimary }]}>{step}</Text>
                    </View>
                  ))}
                </View>

                {activeArticle.content[locale].tip ? (
                  <View
                    style={[
                      styles.tipBox,
                      {
                        backgroundColor: theme.primaryContainer,
                        borderLeftColor: theme.primary,
                      },
                    ]}
                  >
                    <Ionicons
                      name="bulb-outline"
                      size={18}
                      color={theme.onPrimaryContainer}
                    />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.tipLabel, { color: theme.onPrimaryContainer }]}>
                        {t('help.tipLabel')}
                      </Text>
                      <Text style={[styles.tipText, { color: theme.onPrimaryContainer }]}>
                        {activeArticle.content[locale].tip}
                      </Text>
                    </View>
                  </View>
                ) : null}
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
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
  },
  layout: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
  },
  layoutStack: {
    flexDirection: 'column',
  },
  topicList: {
    gap: 10,
    width: '100%',
  },
  topicListDesktop: {
    width: 320,
  },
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
  topicTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 18,
  },
  topicRole: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  stepsList: {
    gap: 10,
  },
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
  stepBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  stepText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 21,
  },
  tipBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 16,
    padding: 12,
    borderRadius: 8,
    borderLeftWidth: 3,
  },
  tipLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  tipText: {
    fontSize: 13.5,
    lineHeight: 20,
  },
});
