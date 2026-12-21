import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../context/ThemeContext';
import { questionsService, type StepQuestionItem } from '../../services/questions.service';
import { formatLocalizedDate, translateApiError } from '../../i18n/errorMapper';
import { showAlert } from '../../utils/dialog';
import { AsyncCombobox, fetchTrainingOptions } from '../ui/AsyncCombobox';
import {
  CoreButton,
  CoreInput,
  FilterBar,
  PageHeader,
  SectionCard,
  StatusPill,
  SurfaceCard,
} from '../ui/CoreUI';

type InboxFilter = 'all' | 'pending' | 'answered';

export function InboxTab() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();

  const [items, setItems] = useState<StepQuestionItem[]>([]);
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
      const list = await questionsService.listInbox({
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

  const handleSendAnswer = async (item: StepQuestionItem) => {
    const trimmed = replyText.trim();
    if (!trimmed) return;
    setSendingReply(true);
    try {
      await questionsService.answer(item.id, trimmed);
      setReplyingId(null);
      setReplyText('');
      showAlert(t('common.success'), t('questions.answeredSuccess'));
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
            { key: 'pending', label: t('inbox.filterUnanswered') },
            { key: 'answered', label: t('inbox.filterAnswered') },
          ] as Array<{ key: InboxFilter; label: string }>
        ).map((tab) => (
          <CoreButton
            key={tab.key}
            label={tab.label}
            size="sm"
            variant={statusFilter === tab.key ? 'primary' : 'default'}
            onPress={() => setStatusFilter(tab.key)}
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
          <Text style={{ color: theme.textMuted, fontSize: 13 }}>{t('inbox.emptyHint')}</Text>
        </SurfaceCard>
      ) : (
        <View style={{ gap: 12 }}>
          {items.map((item) => (
            <SectionCard
              key={item.id}
              title={`${item.trainingTitle ?? ''} · ${item.stepTitle ?? ''}`}
              icon="help-circle-outline"
              actionLabel={t('inbox.openStep')}
              onAction={() =>
                router.push(`/training/${item.trainingId}?mode=study&stepId=${item.stepId}` as any)
              }
            >
              <View style={styles.metaRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.subject, { color: theme.textPrimary }]}>{item.subject}</Text>
                  <Text style={{ color: theme.textMuted, fontSize: 12.5 }}>
                    {item.authorName} ({item.authorEmail}) · {formatLocalizedDate(item.createdAt)}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                  {item.isPrivate ? (
                    <StatusPill label={t('questions.privateBadge')} tone="neutral" />
                  ) : null}
                  <StatusPill
                    label={
                      item.status === 'answered'
                        ? t('inbox.statusAnswered')
                        : t('inbox.statusPending')
                    }
                    tone={item.status === 'answered' ? 'ok' : 'warn'}
                  />
                </View>
              </View>

              <Text style={[styles.questionBody, { color: theme.textSecondary }]}>
                {item.body}
              </Text>

              {item.answer ? (
                <View
                  style={[
                    styles.answerBox,
                    {
                      backgroundColor: theme.bgElevated,
                      borderLeftColor: theme.primary,
                      borderColor: theme.borderSubtle,
                    },
                  ]}
                >
                  <View style={styles.metaRow}>
                    <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 12 }}>
                      {t('questions.officialAnswer')}
                    </Text>
                    <Text style={{ color: theme.textMuted, fontSize: 11.5 }}>
                      {item.answeredByName ?? ''}
                      {item.answeredAt ? ` · ${formatLocalizedDate(item.answeredAt)}` : ''}
                    </Text>
                  </View>
                  <Text style={{ color: theme.textPrimary, fontSize: 13.5, marginTop: 4 }}>
                    {item.answer}
                  </Text>
                </View>
              ) : null}

              {replyingId === item.id ? (
                <View style={{ marginTop: 10, gap: 8 }}>
                  <CoreInput
                    value={replyText}
                    onChangeText={setReplyText}
                    placeholder={t('questions.answerPlaceholder')}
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
                      label={sendingReply ? t('common.saving') : t('questions.sendAnswerBtn')}
                      icon="send-outline"
                      size="sm"
                      variant="primary"
                      disabled={sendingReply || !replyText.trim()}
                      onPress={() => void handleSendAnswer(item)}
                    />
                  </View>
                </View>
              ) : (
                <View style={{ alignItems: 'flex-start', marginTop: 10 }}>
                  <CoreButton
                    label={
                      item.status === 'answered'
                        ? t('questions.editAnswerAction')
                        : t('questions.answerAction')
                    }
                    icon="return-down-forward-outline"
                    size="sm"
                    variant="tonal"
                    onPress={() => {
                      setReplyingId(item.id);
                      setReplyText(item.answer ?? '');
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
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: 8,
  },
  subject: { fontSize: 14.5, fontWeight: '700' },
  questionBody: { fontSize: 14, lineHeight: 21, marginTop: 8 },
  answerBox: {
    marginTop: 12,
    padding: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderLeftWidth: 3,
  },
});
