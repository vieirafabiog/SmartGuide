import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../context/ThemeContext';
import { categoriesService } from '../../services/categories.service';
import { groupsService } from '../../services/groups.service';
import { adminService } from '../../services/admin.service';
import { trainingsService } from '../../services/trainings.service';
import { certificatesService } from '../../services/certificates.service';

export interface ComboboxOption {
  value: string;
  label: string;
  subtitle?: string;
  color?: string;
}

export interface ComboboxFetchResult {
  items: ComboboxOption[];
  hasMore: boolean;
  total: number;
}

export type ComboboxFetcher = (params: {
  search: string;
  page: number;
  pageSize: number;
}) => Promise<ComboboxFetchResult>;

interface BaseProps {
  fetcher: ComboboxFetcher;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  pageSize?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  clearable?: boolean;
  initialOptions?: ComboboxOption[];
}

interface SingleProps extends BaseProps {
  mode: 'single';
  value: string | null;
  onChange: (value: string | null, option?: ComboboxOption | null) => void;
}

interface MultiProps extends BaseProps {
  mode: 'multi';
  value: string[];
  onChange: (values: string[], options?: ComboboxOption[]) => void;
}

export type AsyncComboboxProps = SingleProps | MultiProps;

/**
 * Reusable server-paginated Combobox (single or multi select) with debounced
 * remote search and incremental "Load more" pagination.
 */
export function AsyncCombobox(props: AsyncComboboxProps) {
  const {
    fetcher,
    placeholder,
    searchPlaceholder,
    emptyText,
    pageSize = 15,
    disabled = false,
    style,
    clearable = true,
    initialOptions = [],
  } = props;

  const { t } = useTranslation();
  const { theme } = useTheme();

  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [items, setItems] = useState<ComboboxOption[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // Cache labels of selected items so chips/trigger always show human names
  const [knownOptions, setKnownOptions] = useState<Record<string, ComboboxOption>>(() => {
    const map: Record<string, ComboboxOption> = {};
    for (const opt of initialOptions) map[opt.value] = opt;
    return map;
  });

  useEffect(() => {
    if (initialOptions.length === 0) return;
    setKnownOptions((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const opt of initialOptions) {
        if (!next[opt.value] || next[opt.value]!.label !== opt.label) {
          next[opt.value] = opt;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [initialOptions]);

  // Debounce search text
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const loadPage = useCallback(
    async (targetPage: number, query: string, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const res = await fetcherRef.current({ search: query, page: targetPage, pageSize });
        setItems((prev) => {
          if (!append) return res.items;
          const seen = new Set(prev.map((x) => x.value));
          return [...prev, ...res.items.filter((x) => !seen.has(x.value))];
        });
        setHasMore(res.hasMore);
        setTotal(res.total);
        setPage(targetPage);
        setKnownOptions((prev) => {
          const next = { ...prev };
          for (const opt of res.items) next[opt.value] = opt;
          return next;
        });
      } catch {
        if (!append) {
          setItems([]);
          setHasMore(false);
          setTotal(0);
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [pageSize],
  );

  // Load page 1 whenever modal opens or debounced search changes
  useEffect(() => {
    if (!open) return;
    void loadPage(1, debouncedSearch, false);
  }, [open, debouncedSearch, loadPage]);

  // Hydrate missing labels if a value is pre-selected without initialOptions
  const selectedIds =
    props.mode === 'single' ? (props.value ? [props.value] : []) : props.value;
  const hydratedAttemptedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const missing = selectedIds.filter(
      (id) => !knownOptions[id] && !hydratedAttemptedRef.current.has(id),
    );
    if (missing.length === 0) return;
    for (const id of missing) hydratedAttemptedRef.current.add(id);
    let active = true;
    fetcherRef
      .current({ search: '', page: 1, pageSize: 50 })
      .then((res) => {
        if (!active) return;
        setKnownOptions((prev) => {
          const next = { ...prev };
          for (const opt of res.items) next[opt.value] = opt;
          return next;
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [selectedIds.join(',')]);

  const isSelected = (val: string) => selectedIds.includes(val);

  const handleToggle = (opt: ComboboxOption) => {
    setKnownOptions((prev) => ({ ...prev, [opt.value]: opt }));
    if (props.mode === 'single') {
      props.onChange(opt.value, opt);
      setOpen(false);
    } else {
      const exists = props.value.includes(opt.value);
      const nextIds = exists
        ? props.value.filter((v) => v !== opt.value)
        : [...props.value, opt.value];
      const nextOpts = nextIds.map((id) =>
        id === opt.value ? opt : knownOptions[id] ?? { value: id, label: id },
      );
      props.onChange(nextIds, nextOpts);
    }
  };

  const handleRemoveChip = (val: string) => {
    if (props.mode === 'single') {
      props.onChange(null, null);
    } else {
      const nextIds = props.value.filter((v) => v !== val);
      props.onChange(
        nextIds,
        nextIds.map((id) => knownOptions[id] ?? { value: id, label: id }),
      );
    }
  };

  const singleSelectedOpt =
    props.mode === 'single' && props.value ? knownOptions[props.value] : null;

  return (
    <View style={style}>
      <Pressable
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={[
          styles.trigger,
          {
            backgroundColor: theme.bgInput,
            borderColor: open ? theme.primary : theme.borderDefault,
            opacity: disabled ? 0.6 : 1,
          },
        ]}
      >
        <View style={styles.triggerContent}>
          {props.mode === 'single' ? (
            singleSelectedOpt ? (
              <View style={styles.singleValueRow}>
                {singleSelectedOpt.color ? (
                  <View style={[styles.dot, { backgroundColor: singleSelectedOpt.color }]} />
                ) : null}
                <Text style={[styles.valueText, { color: theme.textPrimary }]} numberOfLines={1}>
                  {singleSelectedOpt.label}
                </Text>
              </View>
            ) : (
              <Text style={[styles.placeholderText, { color: theme.textMuted }]} numberOfLines={1}>
                {placeholder || t('combobox.select')}
              </Text>
            )
          ) : props.value.length > 0 ? (
            <View style={styles.chipsWrap}>
              {props.value.map((id) => {
                const opt = knownOptions[id];
                return (
                  <View
                    key={id}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: theme.primaryContainer,
                        borderColor: theme.accentBorder,
                      },
                    ]}
                  >
                    {opt?.color ? (
                      <View style={[styles.dot, { backgroundColor: opt.color }]} />
                    ) : null}
                    <Text
                      style={[styles.chipText, { color: theme.onPrimaryContainer }]}
                      numberOfLines={1}
                    >
                      {opt?.label || '...'}
                    </Text>
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation?.();
                        handleRemoveChip(id);
                      }}
                      hitSlop={4}
                    >
                      <Ionicons name="close" size={13} color={theme.onPrimaryContainer} />
                    </Pressable>
                  </View>
                );
              })}
            </View>
          ) : (
            <Text style={[styles.placeholderText, { color: theme.textMuted }]} numberOfLines={1}>
              {placeholder || t('combobox.select')}
            </Text>
          )}
        </View>

        <View style={styles.triggerIcons}>
          {clearable && selectedIds.length > 0 ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation?.();
                if (props.mode === 'single') props.onChange(null, null);
                else props.onChange([], []);
              }}
              hitSlop={6}
            >
              <Ionicons name="close-circle" size={16} color={theme.textMuted} />
            </Pressable>
          ) : null}
          <Ionicons name="chevron-down" size={16} color={theme.textMuted} />
        </View>
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable
          style={[styles.backdrop, { backgroundColor: theme.bgBackdrop }]}
          onPress={() => setOpen(false)}
        >
          <Pressable
            style={[
              styles.panel,
              {
                backgroundColor: theme.bgSurface,
                borderColor: theme.borderDefault,
              },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={[styles.searchHeader, { borderBottomColor: theme.borderSubtle }]}>
              <Ionicons name="search-outline" size={16} color={theme.textMuted} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder={searchPlaceholder || t('combobox.searchPlaceholder')}
                placeholderTextColor={theme.textMuted}
                autoFocus
                style={[styles.searchInput, { color: theme.textPrimary }]}
              />
              {search ? (
                <Pressable onPress={() => setSearch('')} hitSlop={6}>
                  <Ionicons name="close-circle" size={16} color={theme.textMuted} />
                </Pressable>
              ) : null}
              <Pressable onPress={() => setOpen(false)} hitSlop={6} style={{ marginLeft: 4 }}>
                <Ionicons name="close" size={18} color={theme.textSecondary} />
              </Pressable>
            </View>

            <ScrollView style={styles.listScroll} keyboardShouldPersistTaps="handled">
              {loading ? (
                <View style={styles.centerBox}>
                  <ActivityIndicator size="small" color={theme.primary} />
                </View>
              ) : items.length === 0 ? (
                <View style={styles.centerBox}>
                  <Text style={{ color: theme.textMuted, fontSize: 13 }}>
                    {emptyText || t('common.noResults')}
                  </Text>
                </View>
              ) : (
                <>
                  {items.map((opt) => {
                    const active = isSelected(opt.value);
                    return (
                      <Pressable
                        key={opt.value}
                        onPress={() => handleToggle(opt)}
                        style={({ hovered }) => [
                          styles.optionRow,
                          {
                            borderBottomColor: theme.borderSubtle,
                            backgroundColor: active
                              ? theme.primaryContainer
                              : hovered
                                ? theme.bgHover
                                : 'transparent',
                          },
                        ]}
                      >
                        {props.mode === 'multi' ? (
                          <Ionicons
                            name={active ? 'checkbox' : 'square-outline'}
                            size={18}
                            color={active ? theme.primary : theme.textMuted}
                          />
                        ) : null}
                        {opt.color ? (
                          <View style={[styles.dot, { backgroundColor: opt.color }]} />
                        ) : null}
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              styles.optionLabel,
                              { color: active ? theme.onPrimaryContainer : theme.textPrimary },
                            ]}
                            numberOfLines={1}
                          >
                            {opt.label}
                          </Text>
                          {opt.subtitle ? (
                            <Text style={[styles.optionSub, { color: theme.textMuted }]} numberOfLines={1}>
                              {opt.subtitle}
                            </Text>
                          ) : null}
                        </View>
                        {props.mode === 'single' && active ? (
                          <Ionicons name="checkmark" size={17} color={theme.primary} />
                        ) : null}
                      </Pressable>
                    );
                  })}

                  {hasMore ? (
                    <Pressable
                      onPress={() => void loadPage(page + 1, debouncedSearch, true)}
                      disabled={loadingMore}
                      style={[styles.loadMoreBtn, { borderTopColor: theme.borderSubtle }]}
                    >
                      {loadingMore ? (
                        <ActivityIndicator size="small" color={theme.primary} />
                      ) : (
                        <Text style={[styles.loadMoreText, { color: theme.primary }]}>
                          {t('combobox.loadMore', { shown: items.length, total })}
                        </Text>
                      )}
                    </Pressable>
                  ) : null}
                </>
              )}
            </ScrollView>

            <View style={[styles.footer, { borderTopColor: theme.borderSubtle }]}>
              <Text style={{ fontSize: 12, color: theme.textMuted }}>
                {t('table.showing', { count: total })}
              </Text>
              {props.mode === 'multi' ? (
                <Pressable
                  onPress={() => setOpen(false)}
                  style={[styles.doneBtn, { backgroundColor: theme.primary }]}
                >
                  <Text style={{ color: theme.onPrimary, fontSize: 12.5, fontWeight: '600' }}>
                    {t('common.done')} ({props.value.length})
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

// ==================== PRE-WIRED SERVER-PAGINATED FETCHERS ====================

export const fetchCategoryOptions: ComboboxFetcher = async ({ search, page, pageSize }) => {
  const res = await categoriesService.listPaginated({ search, page, pageSize });
  return {
    items: res.categories.map((c) => ({ value: c.id, label: c.name, color: c.color })),
    hasMore: res.pagination.page < res.pagination.totalPages,
    total: res.pagination.total,
  };
};

export const fetchGroupOptions: ComboboxFetcher = async ({ search, page, pageSize }) => {
  const res = await groupsService.listPaginated({ search, page, pageSize });
  return {
    items: res.groups.map((g) => ({
      value: g.id,
      label: g.name,
      subtitle: `${g.memberCount} membro(s)`,
    })),
    hasMore: res.pagination.page < res.pagination.totalPages,
    total: res.pagination.total,
  };
};

export const fetchUserOptions: ComboboxFetcher = async ({ search, page, pageSize }) => {
  const res = await adminService.listUsers({ search: search || undefined, page, pageSize });
  return {
    items: res.users.map((u) => ({
      value: u.id,
      label: u.name,
      subtitle: u.email,
    })),
    hasMore: res.pagination.page < res.pagination.totalPages,
    total: res.pagination.total,
  };
};

export const fetchTrainingOptions: ComboboxFetcher = async ({ search, page, pageSize }) => {
  const res = await trainingsService.listTrainingsPaginated({
    search: search || undefined,
    page,
    pageSize,
  });
  return {
    items: res.trainings.map((tr) => ({
      value: tr.id,
      label: tr.title,
      subtitle: tr.status,
    })),
    hasMore: res.pagination.page < res.pagination.totalPages,
    total: res.pagination.total,
  };
};

export const fetchCertificateTemplateOptions: ComboboxFetcher = async ({
  search,
  page,
  pageSize,
}) => {
  const res = await certificatesService.listTemplates({ search, page, pageSize });
  return {
    items: res.templates.map((tpl) => ({
      value: tpl.id,
      label: tpl.isDefault ? `${tpl.name} ★` : tpl.name,
      subtitle: tpl.description || tpl.layout,
      color: tpl.primaryColor,
    })),
    hasMore: res.pagination.page < res.pagination.totalPages,
    total: res.pagination.total,
  };
};

const styles = StyleSheet.create({
  trigger: {
    minHeight: 38,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  triggerContent: { flex: 1 },
  triggerIcons: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  singleValueRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  valueText: { fontSize: 13.5, fontWeight: '500' },
  placeholderText: { fontSize: 13.5 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: 200,
  },
  chipText: { fontSize: 12, fontWeight: '600' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  panel: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '78%',
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
  },
  searchHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    paddingVertical: 2,
    outlineStyle: 'none' as never,
  },
  listScroll: { maxHeight: 340 },
  centerBox: { paddingVertical: 28, alignItems: 'center' },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  optionLabel: { fontSize: 13.5, fontWeight: '600' },
  optionSub: { fontSize: 12, marginTop: 1 },
  loadMoreBtn: {
    paddingVertical: 12,
    alignItems: 'center',
    borderTopWidth: 1,
  },
  loadMoreText: { fontSize: 13, fontWeight: '600' },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderTopWidth: 1,
  },
  doneBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
});
