import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../context/ThemeContext';
import {
  aiService,
  type AiAccessResponse,
  type AiConversationItem,
  type AiMessageItem,
} from '../../services/ai.service';
import { translateApiError } from '../../i18n/errorMapper';
import { showAlert, showConfirm } from '../../utils/dialog';
import {
  CoreButton,
  CoreInput,
  PageHeader,
  StatusPill,
  SurfaceCard,
} from '../../components/ui/CoreUI';
import { MarkdownMessage } from '../../components/MarkdownMessage';

export default function AssistantScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isWide = width >= 920;

  const [access, setAccess] = useState<AiAccessResponse | null>(null);
  const [loadingAccess, setLoadingAccess] = useState(true);
  const [conversations, setConversations] = useState<AiConversationItem[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiMessageItem[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);

  const scrollRef = useRef<ScrollView | null>(null);

  const loadInitial = useCallback(async () => {
    setLoadingAccess(true);
    try {
      const [acc, convs] = await Promise.all([
        aiService.getAccess(),
        aiService.listConversations().catch(() => []),
      ]);
      setAccess(acc);
      setConversations(convs);
      if (convs.length > 0 && !activeConvId) {
        setActiveConvId(convs[0]!.id);
      }
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setLoadingAccess(false);
    }
  }, [activeConvId, t]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    let active = true;
    setLoadingMessages(true);
    void aiService
      .getConversation(activeConvId)
      .then((res) => {
        if (active) setMessages(res.messages);
      })
      .catch(() => {
        if (active) setMessages([]);
      })
      .finally(() => {
        if (active) setLoadingMessages(false);
      });
    return () => {
      active = false;
    };
  }, [activeConvId]);

  const handleNewConversation = async () => {
    try {
      const conv = await aiService.createConversation();
      setConversations((prev) => [conv, ...prev]);
      setActiveConvId(conv.id);
      setMessages([]);
      setMobileHistoryOpen(false);
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    }
  };

  const handleRename = async (id: string) => {
    const clean = renameText.trim();
    if (!clean) return;
    try {
      const updated = await aiService.renameConversation(id, clean);
      setConversations((prev) => prev.map((c) => (c.id === id ? updated : c)));
      setRenamingId(null);
      setRenameText('');
    } catch (err) {
      showAlert(t('common.error'), translateApiError(err));
    }
  };

  const handleDelete = (conv: AiConversationItem) => {
    showConfirm(t('common.delete'), t('ai.deleteConversationConfirm', { title: conv.title }), async () => {
      try {
        await aiService.deleteConversation(conv.id);
        setConversations((prev) => {
          const next = prev.filter((c) => c.id !== conv.id);
          if (activeConvId === conv.id) {
            setActiveConvId(next[0]?.id ?? null);
          }
          return next;
        });
      } catch (err) {
        showAlert(t('common.error'), translateApiError(err));
      }
    });
  };

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? draft).trim();
    if (!text || sending) return;

    setSending(true);
    setDraft('');
    try {
      let convId = activeConvId;
      if (!convId) {
        const created = await aiService.createConversation(text.slice(0, 60));
        setConversations((prev) => [created, ...prev]);
        convId = created.id;
        setActiveConvId(convId);
      }

      const res = await aiService.sendMessage(convId, text);
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);

      // Refresh conversation list & quota
      const [convs, acc] = await Promise.all([
        aiService.listConversations().catch(() => conversations),
        aiService.getAccess().catch(() => access),
      ]);
      setConversations(convs);
      if (acc) setAccess(acc);

      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (err) {
      setDraft(text);
      showAlert(t('common.error'), translateApiError(err));
    } finally {
      setSending(false);
    }
  };

  if (loadingAccess) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bgCanvas }]}>
        <ActivityIndicator size="small" color={theme.primary} />
      </View>
    );
  }

  if (!access || !access.enabled || !access.canAccess) {
    return (
      <View style={[styles.page, { backgroundColor: theme.bgCanvas, padding: 20 }]}>
        <SurfaceCard style={styles.blockedCard}>
          <Ionicons name="sparkles-outline" size={30} color={theme.textMuted} />
          <Text style={[styles.blockedTitle, { color: theme.textPrimary }]}>
            {t('ai.unavailableTitle')}
          </Text>
          <Text style={[styles.blockedHint, { color: theme.textMuted }]}>
            {t('ai.unavailableHint')}
          </Text>
        </SurfaceCard>
      </View>
    );
  }

  const quickPrompts: string[] = [
    ...(access.capabilities.selfAnalytics ? [t('ai.quickPending'), t('ai.quickDeadlines')] : []),
    ...(access.capabilities.trainingQa ? [t('ai.quickProcedure')] : []),
    ...(access.capabilities.teamAnalytics ? [t('ai.quickTeamCompliance'), t('ai.quickOverdueDepts')] : []),
  ];

  const renderSidebar = () => (
    <SurfaceCard style={[styles.convSidebar, isWide && styles.convSidebarDesktop]}>
      <CoreButton
        label={t('ai.newConversation')}
        icon="add"
        size="sm"
        variant="primary"
        onPress={() => void handleNewConversation()}
      />
      <ScrollView style={{ maxHeight: isWide ? 520 : 240 }} contentContainerStyle={{ gap: 6, paddingTop: 10 }}>
        {conversations.length === 0 ? (
          <Text style={{ color: theme.textMuted, fontSize: 12.5, paddingVertical: 8 }}>
            {t('ai.noConversations')}
          </Text>
        ) : (
          conversations.map((conv) => {
            const isSelected = conv.id === activeConvId;
            return (
              <View
                key={conv.id}
                style={[
                  styles.convItem,
                  {
                    backgroundColor: isSelected ? theme.primaryContainer : 'transparent',
                    borderColor: isSelected ? theme.primary : theme.borderSubtle,
                  },
                ]}
              >
                {renamingId === conv.id ? (
                  <View style={{ flex: 1, gap: 6 }}>
                    <CoreInput value={renameText} onChangeText={setRenameText} />
                    <View style={{ flexDirection: 'row', gap: 6, justifyContent: 'flex-end' }}>
                      <CoreButton
                        label={t('common.cancel')}
                        size="sm"
                        variant="default"
                        onPress={() => setRenamingId(null)}
                      />
                      <CoreButton
                        label={t('common.save')}
                        size="sm"
                        variant="primary"
                        onPress={() => void handleRename(conv.id)}
                      />
                    </View>
                  </View>
                ) : (
                  <>
                    <Pressable
                      style={{ flex: 1 }}
                      onPress={() => {
                        setActiveConvId(conv.id);
                        setMobileHistoryOpen(false);
                      }}
                    >
                      <Text
                        style={{
                          color: isSelected ? theme.onPrimaryContainer : theme.textPrimary,
                          fontSize: 13,
                          fontWeight: isSelected ? '700' : '500',
                        }}
                        numberOfLines={1}
                      >
                        {conv.title}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        setRenamingId(conv.id);
                        setRenameText(conv.title);
                      }}
                      style={styles.iconBtn}
                    >
                      <Ionicons
                        name="pencil-outline"
                        size={14}
                        color={isSelected ? theme.onPrimaryContainer : theme.textMuted}
                      />
                    </Pressable>
                    <Pressable onPress={() => handleDelete(conv)} style={styles.iconBtn}>
                      <Ionicons name="trash-outline" size={14} color={theme.danger} />
                    </Pressable>
                  </>
                )}
              </View>
            );
          })
        )}
      </ScrollView>
    </SurfaceCard>
  );

  return (
    <View style={[styles.page, { backgroundColor: theme.bgCanvas }]}>
      <View style={styles.headerWrap}>
        <PageHeader
          title={t('ai.title')}
          subtitle={t('ai.subtitle')}
          actions={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {access.quota.dailyLimit > 0 ? (
                <StatusPill
                  label={t('ai.quotaBadge', {
                    used: access.quota.dailyUsed,
                    limit: access.quota.dailyLimit,
                  })}
                  tone={access.quota.dailyUsed >= access.quota.dailyLimit ? 'danger' : 'neutral'}
                />
              ) : null}
              {!isWide ? (
                <CoreButton
                  label={t('ai.historyBtn')}
                  icon="chatbubbles-outline"
                  size="sm"
                  variant="default"
                  onPress={() => setMobileHistoryOpen((v) => !v)}
                />
              ) : null}
            </View>
          }
        />
      </View>

      <View style={[styles.body, !isWide && styles.bodyStack]}>
        {isWide || mobileHistoryOpen ? renderSidebar() : null}

        <SurfaceCard style={styles.chatPane}>
          <ScrollView
            ref={scrollRef}
            style={{ flex: 1 }}
            contentContainerStyle={styles.messagesList}
          >
            {loadingMessages ? (
              <View style={styles.center}>
                <ActivityIndicator size="small" color={theme.primary} />
              </View>
            ) : messages.length === 0 ? (
              <View style={styles.welcomeBox}>
                <Ionicons name="sparkles-outline" size={28} color={theme.primary} />
                <Text style={[styles.welcomeTitle, { color: theme.textPrimary }]}>
                  {t('ai.welcomeTitle')}
                </Text>
                <Text style={[styles.welcomeHint, { color: theme.textMuted }]}>
                  {t('ai.welcomeHint')}
                </Text>
                {quickPrompts.length > 0 ? (
                  <View style={styles.quickRow}>
                    {quickPrompts.map((prompt) => (
                      <Pressable
                        key={prompt}
                        onPress={() => void handleSend(prompt)}
                        style={[
                          styles.quickChip,
                          {
                            backgroundColor: theme.bgElevated,
                            borderColor: theme.borderDefault,
                          },
                        ]}
                      >
                        <Text style={{ color: theme.textPrimary, fontSize: 12.5, fontWeight: '500' }}>
                          {prompt}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === 'user';
                const citations = Array.isArray(msg.citationsJson) ? msg.citationsJson : [];
                return (
                  <View
                    key={msg.id}
                    style={[
                      styles.msgWrap,
                      isUser ? styles.msgWrapUser : styles.msgWrapAssistant,
                    ]}
                  >
                    <View
                      style={[
                        styles.bubble,
                        isUser
                          ? { backgroundColor: theme.primary }
                          : {
                              backgroundColor: theme.bgElevated,
                              borderColor: theme.borderSubtle,
                              borderWidth: 1,
                            },
                      ]}
                    >
                      {isUser ? (
                        <Text
                          style={{
                            color: theme.onPrimary,
                            fontSize: 14,
                            lineHeight: 21,
                          }}
                        >
                          {msg.content}
                        </Text>
                      ) : (
                        <MarkdownMessage content={msg.content} />
                      )}

                      {!isUser && citations.length > 0 ? (
                        <View
                          style={[
                            styles.citationsWrap,
                            { borderTopColor: theme.borderSubtle },
                          ]}
                        >
                          <Text style={[styles.citationsLabel, { color: theme.textMuted }]}>
                            {t('ai.referencesTitle')}
                          </Text>
                          <View style={styles.citationsList}>
                            {citations.map((c) => (
                              <Pressable
                                key={`${msg.id}-${c.stepId}`}
                                onPress={() =>
                                  router.push(
                                    (c.trainingId === '__help__'
                                      ? '/help'
                                      : `/training/${c.trainingId}?mode=study&stepId=${c.stepId}`) as any,
                                  )
                                }
                                style={[
                                  styles.citationCard,
                                  {
                                    backgroundColor: theme.bgSurface,
                                    borderColor: theme.borderDefault,
                                  },
                                ]}
                              >
                                <Ionicons name="book-outline" size={14} color={theme.primary} />
                                <View style={{ flex: 1 }}>
                                  <Text
                                    style={{ color: theme.primary, fontSize: 12.5, fontWeight: '600' }}
                                    numberOfLines={1}
                                  >
                                    {c.trainingTitle}
                                  </Text>
                                  <Text
                                    style={{ color: theme.textMuted, fontSize: 11.5 }}
                                    numberOfLines={1}
                                  >
                                    {t('ai.stepRef', { num: c.stepOrder + 1, title: c.stepTitle })}
                                  </Text>
                                </View>
                                <Ionicons name="open-outline" size={13} color={theme.textMuted} />
                              </Pressable>
                            ))}
                          </View>
                        </View>
                      ) : null}
                    </View>
                  </View>
                );
              })
            )}

            {sending ? (
              <View style={[styles.msgWrap, styles.msgWrapAssistant]}>
                <View
                  style={[
                    styles.bubble,
                    {
                      backgroundColor: theme.bgElevated,
                      borderColor: theme.borderSubtle,
                      borderWidth: 1,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                    },
                  ]}
                >
                  <ActivityIndicator size="small" color={theme.primary} />
                  <Text style={{ color: theme.textMuted, fontSize: 13 }}>{t('ai.thinking')}</Text>
                </View>
              </View>
            ) : null}
          </ScrollView>

          <View style={[styles.composerRow, { borderTopColor: theme.borderSubtle }]}>
            <CoreInput
              value={draft}
              onChangeText={setDraft}
              placeholder={t('ai.inputPlaceholder')}
              multiline
              style={{ flex: 1, maxHeight: 110 }}
              onKeyPress={(e: any) => {
                if (Platform.OS === 'web' && e?.nativeEvent?.key === 'Enter' && !e?.nativeEvent?.shiftKey) {
                  e.preventDefault?.();
                  void handleSend();
                }
              }}
            />
            <CoreButton
              label={t('ai.sendBtn')}
              icon="send-outline"
              variant="primary"
              disabled={sending || !draft.trim()}
              onPress={() => void handleSend()}
            />
          </View>
        </SurfaceCard>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  headerWrap: { paddingHorizontal: 20, paddingTop: 6 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 40 },
  blockedCard: { alignItems: 'center', paddingVertical: 44, gap: 8 },
  blockedTitle: { fontSize: 16, fontWeight: '700' },
  blockedHint: { fontSize: 13.5, textAlign: 'center', maxWidth: 460 },
  body: {
    flex: 1,
    flexDirection: 'row',
    gap: 14,
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  bodyStack: { flexDirection: 'column' },
  convSidebar: { width: '100%' },
  convSidebarDesktop: { width: 270 },
  convItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
  },
  iconBtn: { padding: 4 },
  chatPane: {
    flex: 1,
    minHeight: 480,
    padding: 0,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  messagesList: {
    padding: 16,
    gap: 12,
    flexGrow: 1,
  },
  welcomeBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    gap: 8,
  },
  welcomeTitle: { fontSize: 16, fontWeight: '700' },
  welcomeHint: { fontSize: 13.5, textAlign: 'center', maxWidth: 520 },
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 12,
  },
  quickChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  msgWrap: { flexDirection: 'row' },
  msgWrapUser: { justifyContent: 'flex-end' },
  msgWrapAssistant: { justifyContent: 'flex-start' },
  bubble: {
    maxWidth: '86%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    gap: 8,
  },
  citationsWrap: {
    borderTopWidth: 1,
    paddingTop: 8,
    gap: 6,
  },
  citationsLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  citationsList: { gap: 6 },
  citationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 6,
    borderWidth: 1,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    padding: 12,
    borderTopWidth: 1,
  },
});
