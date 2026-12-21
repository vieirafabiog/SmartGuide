import { apiClient } from './apiClient';

export type AiProviderType = 'anthropic' | 'openai' | 'gemini' | 'openai_compatible';
export type AiManagerScope = 'managed_groups' | 'global';
export type AiOverrideMode = 'allow' | 'deny';

export interface AiCitation {
  trainingId: string;
  trainingTitle: string;
  stepId: string;
  stepTitle: string;
  stepOrder: number;
  excerpt: string;
}

export interface AiAccessResponse {
  enabled: boolean;
  canAccess: boolean;
  reason: string | null;
  capabilities: {
    trainingQa: boolean;
    selfAnalytics: boolean;
    teamAnalytics: boolean;
  };
  quota: {
    dailyUsed: number;
    dailyLimit: number;
    monthlyTokensUsed: number;
    monthlyTokenLimit: number;
  };
  activeModel: string | null;
}

export interface AiConversationItem {
  id: string;
  userId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiMessageItem {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  citationsJson: AiCitation[];
  providerName?: string | null;
  model?: string | null;
  inputTokens?: number;
  outputTokens?: number;
  createdAt: string;
}

export interface AiProviderItem {
  id: string;
  name: string;
  providerType: AiProviderType;
  model: string;
  baseUrl: string | null;
  hasApiKey: boolean;
  apiKeyMasked: string | null;
  customHeaders: Record<string, string> | null;
  maxTokens: number;
  temperature: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AiSettingsItem {
  id: number;
  isEnabled: boolean;
  activeProviderId: string | null;
  allowedRoles: string[];
  allowedGroupIds: string[];
  allowTrainingQa: boolean;
  allowSelfAnalytics: boolean;
  allowTeamAnalytics: boolean;
  managerScope: AiManagerScope;
  dailyMessageLimit: number;
  monthlyTokenLimit: number;
  systemInstructions: string;
  lastIndexedAt: string | null;
  updatedAt: string;
}

export interface AiUserOverrideItem {
  userId: string;
  userName: string;
  userEmail: string;
  userRole: string;
  mode: AiOverrideMode;
  dailyMessageLimitOverride: number | null;
  reason: string;
  updatedAt: string;
}

export interface AiAuditLogItem {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  providerName: string;
  model: string;
  status: 'success' | 'error' | 'blocked' | 'quota_exceeded';
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  consultedTrainingIds: string[];
  toolsUsed: string[];
  errorCode: string | null;
  createdAt: string;
}

export const aiService = {
  // User endpoints
  async getAccess(): Promise<AiAccessResponse> {
    return apiClient.get<AiAccessResponse>('/api/v1/ai/access');
  },
  async listConversations(): Promise<AiConversationItem[]> {
    const res = await apiClient.get<{ conversations: AiConversationItem[] }>('/api/v1/ai/conversations');
    return res.conversations;
  },
  async createConversation(title?: string): Promise<AiConversationItem> {
    const res = await apiClient.post<{ conversation: AiConversationItem }>('/api/v1/ai/conversations', {
      ...(title ? { title } : {}),
    });
    return res.conversation;
  },
  async getConversation(id: string): Promise<{ conversation: AiConversationItem; messages: AiMessageItem[] }> {
    return apiClient.get<{ conversation: AiConversationItem; messages: AiMessageItem[] }>(
      `/api/v1/ai/conversations/${id}`,
    );
  },
  async renameConversation(id: string, title: string): Promise<AiConversationItem> {
    const res = await apiClient.patch<{ conversation: AiConversationItem }>(
      `/api/v1/ai/conversations/${id}`,
      { title },
    );
    return res.conversation;
  },
  async deleteConversation(id: string): Promise<void> {
    await apiClient.delete(`/api/v1/ai/conversations/${id}`);
  },
  async sendMessage(
    conversationId: string,
    content: string,
  ): Promise<{
    userMessage: AiMessageItem;
    assistantMessage: AiMessageItem;
    citations: AiCitation[];
    usage: { inputTokens: number; outputTokens: number };
  }> {
    return apiClient.post(`/api/v1/ai/conversations/${conversationId}/messages`, { content });
  },

  // Admin endpoints
  async getSettings(): Promise<AiSettingsItem> {
    const res = await apiClient.get<{ settings: AiSettingsItem }>('/api/v1/ai/admin/settings');
    return res.settings;
  },
  async updateSettings(patch: Partial<AiSettingsItem>): Promise<AiSettingsItem> {
    const res = await apiClient.patch<{ settings: AiSettingsItem }>('/api/v1/ai/admin/settings', patch);
    return res.settings;
  },
  async listProviders(): Promise<AiProviderItem[]> {
    const res = await apiClient.get<{ providers: AiProviderItem[] }>('/api/v1/ai/admin/providers');
    return res.providers;
  },
  async createProvider(payload: {
    name: string;
    providerType: AiProviderType;
    model: string;
    baseUrl?: string | null;
    apiKey?: string | null;
    maxTokens?: number;
    temperature?: number;
    isActive?: boolean;
  }): Promise<AiProviderItem> {
    const res = await apiClient.post<{ provider: AiProviderItem }>('/api/v1/ai/admin/providers', payload);
    return res.provider;
  },
  async updateProvider(
    id: string,
    payload: {
      name?: string;
      providerType?: AiProviderType;
      model?: string;
      baseUrl?: string | null;
      apiKey?: string | null;
      maxTokens?: number;
      temperature?: number;
    },
  ): Promise<AiProviderItem> {
    const res = await apiClient.patch<{ provider: AiProviderItem }>(
      `/api/v1/ai/admin/providers/${id}`,
      payload,
    );
    return res.provider;
  },
  async activateProvider(id: string): Promise<void> {
    await apiClient.post(`/api/v1/ai/admin/providers/${id}/activate`, {});
  },
  async deleteProvider(id: string): Promise<void> {
    await apiClient.delete(`/api/v1/ai/admin/providers/${id}`);
  },
  async testProvider(payload: {
    providerId?: string;
    providerType?: AiProviderType;
    model?: string;
    baseUrl?: string | null;
    apiKey?: string | null;
  }): Promise<{ ok: boolean; latencyMs: number; model: string; message: string }> {
    return apiClient.post('/api/v1/ai/admin/providers/test', payload);
  },
  async listOverrides(): Promise<AiUserOverrideItem[]> {
    const res = await apiClient.get<{ overrides: AiUserOverrideItem[] }>('/api/v1/ai/admin/overrides');
    return res.overrides;
  },
  async upsertOverride(
    userId: string,
    payload: { mode: AiOverrideMode; dailyMessageLimitOverride?: number | null; reason?: string },
  ): Promise<void> {
    await apiClient.put(`/api/v1/ai/admin/overrides/${encodeURIComponent(userId)}`, payload);
  },
  async deleteOverride(userId: string): Promise<void> {
    await apiClient.delete(`/api/v1/ai/admin/overrides/${encodeURIComponent(userId)}`);
  },
  async listAuditLogs(params?: {
    userId?: string | null;
    status?: string;
    days?: number;
    page?: number;
    pageSize?: number;
  }): Promise<{
    logs: AiAuditLogItem[];
    summary: { totalRequests: number; totalTokens: number };
    pagination: { page: number; pageSize: number; total: number; totalPages: number };
  }> {
    const sp = new URLSearchParams();
    if (params?.userId) sp.set('userId', params.userId);
    if (params?.status && params.status !== 'all') sp.set('status', params.status);
    if (params?.days) sp.set('days', String(params.days));
    if (params?.page) sp.set('page', String(params.page));
    if (params?.pageSize) sp.set('pageSize', String(params.pageSize));
    const qs = sp.toString();
    return apiClient.get(`/api/v1/ai/admin/audit${qs ? `?${qs}` : ''}`);
  },
  async getKnowledgeStatus(): Promise<{ indexedSteps: number; lastIndexedAt: string | null }> {
    return apiClient.get('/api/v1/ai/admin/knowledge/status');
  },
  async reindexKnowledge(): Promise<{ indexedSteps: number; indexedAt: string }> {
    return apiClient.post('/api/v1/ai/admin/knowledge/reindex', {});
  },
};
