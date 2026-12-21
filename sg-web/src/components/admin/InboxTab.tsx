import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../context/ThemeContext';
import { lmsService, type InboxCommentItem } from '../../services/lms.service';
import { commentsService } from '../../services/comments.service';
import { translateApiError } from '../../i18n/errorMapper';
import { showAlert } from '../../utils/dialog';
import {
  AsyncCombobox,
  fetchTrainingOptions,
} from '../ui/AsyncCombobox';
import {
  CoreButton,
  CoreInput,
  FilterBar,
  PageHeader,
  SectionCard,
  StatusPill,
  SurfaceCard,
} from '../ui/CoreUI';

type InboxFilter = 'all' | 'unanswered' | 'answered';

export function InboxTab() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();

  const [items, setItems] = useState<InboxCommentItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<InboxFilter>('all');
  const [search, setSearch] = useState('');
  const [trainingFilter, setTrainingFilter] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await lmsService.listInboxQuestions({
        status: statusFilter,
        search: search.trim() || undefined,
        trainingId: trainingFilter,
      });
      setItems(list);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, trainingFilter]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 200);
    return () => clearTimeout(timer);
  }, [load]);

  const handleSendReply = async (item: InboxCommentItem) => {
    const trimmed = replyText.trim();
    if (!trimmed) return;
    setSendingReply(true);
    try {
      await commentsService.createStepComment(item.trainingId, item.stepId, {
        content: trimmed,
        parentId: item.id,
        isPrivate: item.isPrivate,
      });
      setReplyingId(null);
      setReplyText('');
      showAlert(t('common.success'), t('inbox.replySent'));
      await load();
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <View style={{ gap: 14 }}>
      <PageHeader title={t('inbox.title')} />

      <FilterBar>
        <CoreInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('inbox.searchPlaceholder')}
          style={{ flex: 1, minWidth: 220 }}
        />
        <AsyncCombobox
          mode="single"
          value={trainingFilter}
          onChange={(val) => setTrainingFilter(val)}
          fetcher={fetchTrainingOptions}
          placeholder={t('inbox.filterByTraining')}
          style={{ minWidth: 220 }}
        />
        {(
          [
            { key: 'all', label: t('common.all') },
            { key: 'unanswered', label: t('inbox.filterUnanswered') },
            { key: 'answered', label: t('inbox.filterAnswered') },
          ] as Array<{ key: InboxFilter; label: string }>
        ).map((item) => (
          <CoreButton
            key={item.key}
            label={item.label}
            size="sm"
            variant={statusFilter === item.key ? 'primary' : 'default'}
            onPress={() => setStatusFilter(item.key)}
          />
        ))}
      </FilterBar>

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator size="small" color={theme.primary} />
        </View>
      ) : items.length === 0 ? (
        <SurfaceCard style={styles.emptyCard}>
          <Text style={{ color: theme.textPrimary, fontWeight: '600', fontSize: 14.5 }}>
            {t('inbox.emptyTitle')}
          </Text>
          <Text style={{ color: theme.textMuted, fontSize: 13 }}>
            {t('inbox.emptyHint')}
          </Text>
        </SurfaceCard>
      ) : (
        <View style={{ gap: 12 }}>
          {items.map((item) => (
            <SectionCard
              key={item.id}
              title={`${item.trainingTitle} · ${item.stepTitle}`}
              icon="chatbubble-ellipses-outline"
              actionLabel={t('inbox.openStep')}
              onAction={() => router.push(`/training/${item.trainingId}?mode=study` as any)}
            >
              <View style={styles.metaRow}>
                <Text style={[styles.bold, { color: theme.textPrimary }]}>
                  {item.authorName} ({item.authorEmail})
                </Text>
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                  {item.isPrivate ? (
                    <StatusPill label={t('training.comments.privateBadge')} tone="warn" />
                  ) : null}
                  <StatusPill
                    label={item.isAnswered ? t('inbox.statusAnswered') : t('inbox.statusPending')}
                    tone={item.isAnswered ? 'ok' : 'warn'}
                  />
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                    {new Date(item.createdAt).toLocaleString()}
                  </Text>
                </View>
              </View>

              <Text style={[styles.questionBody, { color: theme.textPrimary }]}>
                {item.content}
              </Text>

              {item.replies.length > 0 ? (
                <View style={[styles.repliesWrap, { borderLeftColor: theme.borderDefault }]}>
                  {item.replies.map((rep) => (
                    <View
                      key={rep.id}
                      style={[styles.replyItem, { backgroundColor: theme.bgElevated }]}
                    >
                      <View style={styles.metaRow}>
                        <Text style={[styles.bold, { color: theme.textPrimary, fontSize: 12.5 }]}>
                          {rep.authorName}
                        </Text>
                        <Text style={{ color: theme.textMuted, fontSize: 11.5 }}>
                          {new Date(rep.createdAt).toLocaleString()}
                        </Text>
                      </View>
                      <Text style={{ color: theme.textSecondary, fontSize: 13.5, marginTop: 4 }}>
                        {rep.content}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}

              {replyingId === item.id ? (
                <View style={{ marginTop: 10, gap: 8 }}>
                  <CoreInput
                    value={replyText}
                    onChangeText={setReplyText}
                    placeholder={t('inbox.replyPlaceholder')}
                    multiline
                  />
                  <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
                    <CoreButton
                      label={t('common.cancel')}
                      size="sm"
                      variant="default"
                      onPress={() => {
                        setReplyingId(null);
                        setReplyText('');
                      }}
                    />
                    <CoreButton
                      label={sendingReply ? t('common.saving') : t('inbox.sendReply')}
                      icon="send-outline"
                      size="sm"
                      variant="primary"
                      disabled={sendingReply || !replyText.trim()}
                      onPress={() => void handleSendReply(item)}
                    />
                  </View>
                </View>
              ) : (
                <View style={{ alignItems: 'flex-start', marginTop: 10 }}>
                  <CoreButton
                    label={t('inbox.replyAction')}
                    icon="return-down-forward-outline"
                    size="sm"
                    variant="tonal"
                    onPress={() => {
                      setReplyingId(item.id);
                      setReplyText('');
                    }}
                  />
                </View>
              )}
            </SectionCard>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { paddingVertical: 40, alignItems: 'center' },
  emptyCard: { alignItems: 'center', paddingVertical: 36, gap: 6 },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  bold: { fontSize: 13.5, fontWeight: '600' },
  questionBody: { fontSize: 14, lineHeight: 21, marginTop: 8 },
  repliesWrap: {
    marginTop: 12,
    paddingLeft: 12,
    borderLeftWidth: 2,
    gap: 8,
  },
  replyItem: {
    padding: 10,
    borderRadius: 6,
  },
});
