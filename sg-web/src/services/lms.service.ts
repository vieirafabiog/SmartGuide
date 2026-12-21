import { Platform } from 'react-native';
import { apiClient, ApiError, getApiAuthToken } from './apiClient';
import { getApiBaseUrl } from './serverConfig.service';

export interface LearningPathItem {
  id: string;
  trainingId: string;
  itemOrder: number;
  isRequired: boolean;
  trainingTitle: string;
  trainingStatus: string;
  estimatedMinutes: number | null;
  totalSteps: number;
  completedSteps: number;
  progressPercent: number;
  isCompleted: boolean;
  isUnlocked: boolean;
}

export interface LearningPath {
  id: string;
  title: string;
  description: string;
  status: string;
  isPublic: boolean;
  enforceOrder: boolean;
  estimatedMinutes: number | null;
  totalItems: number;
  completedItems: number;
  progressPercent: number;
  items: LearningPathItem[];
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  linkPath: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface GlobalSearchResult {
  trainings: Array<{ id: string; title: string; status: string }>;
  steps: Array<{
    stepId: string;
    stepTitle: string;
    stepOrder: number;
    trainingId: string;
    trainingTitle: string;
  }>;
}

export interface AnalyticsOverviewResponse {
  overview: {
    totalUsers: number;
    activeUsers: number;
    publishedTrainings: number;
    draftTrainings: number;
    certificatesIssued: number;
    pendingQuizReviews: number;
    avgQuizScore: number;
    quizPassRate: number;
    overdueAssignments: number;
    totalCompletedSteps: number;
    overallComplianceRate: number;
    unansweredQuestions: number;
  };
  activitySeries: Array<{
    date: string;
    stepsCompleted: number;
    certificatesIssued: number;
    quizAttempts: number;
  }>;
  complianceByGroup: Array<{
    groupId: string;
    groupName: string;
    memberCount: number;
    assignedTrainingsCount: number;
    completedCount: number;
    expectedCount: number;
    overdueCount: number;
    complianceRate: number;
  }>;
  trainingPerformance: Array<{
    trainingId: string;
    title: string;
    level: string;
    stepCount: number;
    learnersStarted: number;
    learnersCompleted: number;
    completionRate: number;
    avgQuizScore: number | null;
    ratingAverage: number;
    ratingCount: number;
    certificatesCount: number;
  }>;
  overdueItems: Array<{
    assignmentId: string;
    trainingId: string;
    trainingTitle: string;
    targetName: string;
    targetType: 'user' | 'group';
    dueDate: string;
    daysOverdue: number;
    pendingCount: number;
  }>;
  topLearners: Array<{
    userId: string;
    name: string;
    email: string;
    completedSteps: number;
    certificatesCount: number;
    avgScore: number | null;
  }>;
}

export interface EmployeeDossierResponse {
  employee: { id: string; name: string; email: string; role: string; isActive: boolean };
  groups: Array<{ id: string; name: string }>;
  certificates: Array<{
    id: string;
    code: string;
    trainingTitle: string;
    issuedAt: string;
    scorePercentage: number | null;
  }>;
  quizAttempts: Array<{
    id: string;
    quizTitle: string;
    trainingTitle: string;
    percentage: number;
    passed: boolean;
    status: string;
    submittedAt: string;
  }>;
  acknowledgements: Array<{
    id: string;
    trainingTitle: string;
    versionNumber: number;
    acknowledgedAt: string;
  }>;
  completedStepsCount: number;
}

export interface WebhookItem {
  id: string;
  name: string;
  url: string;
  secret: string;
  events: string[];
  isActive: boolean;
  lastTriggeredAt: string | null;
  createdAt: string;
}

export interface InboxReplyItem {
  id: string;
  parentId: string | null;
  authorName: string;
  content: string;
  createdAt: string;
}

export interface InboxCommentItem {
  id: string;
  trainingId: string;
  trainingTitle: string;
  stepId: string;
  stepTitle: string;
  authorName: string;
  authorEmail: string;
  content: string;
  isPrivate: boolean;
  createdAt: string;
  replies: InboxReplyItem[];
  replyCount: number;
  isAnswered: boolean;
}

export const lmsService = {
  // Learning Paths
  async listPaths(): Promise<LearningPath[]> {
    const res = await apiClient.get<{ paths: LearningPath[] }>('/api/v1/learning-paths');
    return res.paths;
  },
  async getPath(id: string): Promise<LearningPath> {
    const res = await apiClient.get<{ path: LearningPath }>(`/api/v1/learning-paths/${id}`);
    return res.path;
  },
  async createPath(payload: {
    title: string;
    description?: string;
    enforceOrder?: boolean;
    trainingIds: string[];
  }) {
    return apiClient.post('/api/v1/learning-paths', payload);
  },
  async updatePath(
    id: string,
    payload: { title: string; description?: string; enforceOrder?: boolean; trainingIds: string[] },
  ) {
    return apiClient.put(`/api/v1/learning-paths/${id}`, payload);
  },
  async deletePath(id: string) {
    await apiClient.delete(`/api/v1/learning-paths/${id}`);
  },

  // Notifications
  async listNotifications(): Promise<{ notifications: NotificationItem[]; unreadCount: number }> {
    return apiClient.get('/api/v1/notifications');
  },
  async markNotificationRead(id: string) {
    await apiClient.patch(`/api/v1/notifications/${id}/read`, {});
  },
  async markAllNotificationsRead() {
    await apiClient.post('/api/v1/notifications/read-all', {});
  },

  // Password Reset
  async forgotPassword(email: string) {
    return apiClient.post('/api/v1/auth/forgot-password', { email });
  },
  async resetPassword(token: string, newPassword: string) {
    return apiClient.post('/api/v1/auth/reset-password', { token, newPassword });
  },

  // Global Full-Text Search
  async search(q: string): Promise<GlobalSearchResult> {
    return apiClient.get(`/api/v1/search?q=${encodeURIComponent(q)}`);
  },

  // Analytics & Dossier
  async getAnalyticsOverview(params?: {
    days?: number;
    groupId?: string | null;
  }): Promise<AnalyticsOverviewResponse> {
    const sp = new URLSearchParams();
    if (params?.days) sp.set('days', String(params.days));
    if (params?.groupId) sp.set('groupId', params.groupId);
    const qs = sp.toString();
    return apiClient.get(`/api/v1/analytics/overview${qs ? `?${qs}` : ''}`);
  },
  async getUserDossier(userId: string): Promise<EmployeeDossierResponse> {
    return apiClient.get(`/api/v1/analytics/users/${encodeURIComponent(userId)}/dossier`);
  },

  // Webhooks
  async listWebhooks(): Promise<WebhookItem[]> {
    const res = await apiClient.get<{ webhooks: WebhookItem[] }>('/api/v1/webhooks');
    return res.webhooks;
  },
  async createWebhook(payload: { name: string; url: string; events: string[] }) {
    return apiClient.post<{ webhook: WebhookItem }>('/api/v1/webhooks', payload);
  },
  async updateWebhook(
    id: string,
    payload: { name?: string; url?: string; events?: string[]; isActive?: boolean },
  ) {
    return apiClient.patch<{ webhook: WebhookItem }>(`/api/v1/webhooks/${id}`, payload);
  },
  async testWebhook(id: string) {
    return apiClient.post<{ ok: boolean; statusCode: number; message: string }>(
      `/api/v1/webhooks/${id}/test`,
      {},
    );
  },
  async deleteWebhook(id: string) {
    await apiClient.delete(`/api/v1/webhooks/${id}`);
  },

  // Binary .sg Package Export (includes all embedded cover & step files)
  async downloadSgPackage(trainingId: string, fallbackName = 'treinamento'): Promise<void> {
    const baseUrl = await getApiBaseUrl();
    const token = getApiAuthToken();
    const res = await fetch(`${baseUrl}/api/v1/trainings/${trainingId}/export-sg`, {
      method: 'GET',
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!res.ok) {
      throw new ApiError(res.status, `HTTP ${res.status}`, 'EXPORT_FAILED');
    }
    const blob = await res.blob();
    const disp = res.headers.get('content-disposition') || '';
    const match = /filename="([^"]+)"/i.exec(disp);
    const fileName = match?.[1] || `${fallbackName.replace(/[^a-z0-9-_]+/gi, '_')}.sg`;

    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } else {
      const FileSystem = await import('expo-file-system/legacy');
      const Sharing = await import('expo-sharing');
      const targetUri = `${FileSystem.cacheDirectory ?? ''}${fileName}`;
      await FileSystem.downloadAsync(`${baseUrl}/api/v1/trainings/${trainingId}/export-sg`, targetUri, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(targetUri, { mimeType: 'application/zip' });
      }
    }
  },

  // Binary .sg File Upload Import
  async importSgFile(
    file: File | Blob | { uri: string; name: string; type?: string },
    fileName?: string,
  ): Promise<{ training: { id: string; title: string } }> {
    const baseUrl = await getApiBaseUrl();
    const token = getApiAuthToken();
    const form = new FormData();
    if (Platform.OS === 'web' && (file instanceof Blob || file instanceof File)) {
      form.append('file', file, fileName || (file instanceof File ? file.name : 'package.sg'));
    } else {
      form.append('file', file as unknown as Blob);
    }

    const res = await fetch(`${baseUrl}/api/v1/trainings/import-sg`, {
      method: 'POST',
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    });
    const text = await res.text();
    let parsed: any = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      // ignore
    }
    if (!res.ok) {
      throw new ApiError(
        res.status,
        parsed?.message || `HTTP ${res.status}`,
        parsed?.errorCode || 'IMPORT_FAILED',
      );
    }
    return parsed;
  },

  // Versioning & Acknowledgement
  async createVersionDraft(trainingId: string, changelog: string) {
    return apiClient.post(`/api/v1/trainings/${trainingId}/versions`, { changelog });
  },
  async publishVersion(trainingId: string, versionId: string) {
    return apiClient.post(`/api/v1/trainings/${trainingId}/versions/${versionId}/publish`, {});
  },
  async restoreVersion(trainingId: string, versionId: string) {
    return apiClient.post(`/api/v1/trainings/${trainingId}/versions/${versionId}/restore`, {});
  },
  async deleteDraftVersion(trainingId: string, versionId: string) {
    await apiClient.delete(`/api/v1/trainings/${trainingId}/versions/${versionId}`);
  },
  async listVersions(trainingId: string) {
    const res = await apiClient.get<{
      versions: Array<{
        id: string;
        versionNumber: number;
        status: 'draft' | 'published' | 'archived';
        changelog: string;
        publishedByName: string | null;
        publishedAt: string | null;
        createdAt: string;
      }>;
    }>(`/api/v1/trainings/${trainingId}/versions`);
    return res.versions;
  },
  async getAcknowledgementStatus(trainingId: string) {
    return apiClient.get<{
      requireAcknowledgement: boolean;
      acknowledged: boolean;
      versionNumber: number;
      acknowledgedAt: string | null;
    }>(`/api/v1/trainings/${trainingId}/acknowledge`);
  },
  async acknowledgeTraining(trainingId: string) {
    return apiClient.post<{
      acknowledged: boolean;
      versionNumber: number;
      acknowledgedAt: string;
      certificate?: { code: string } | null;
    }>(`/api/v1/trainings/${trainingId}/acknowledge`, {});
  },

  // Group Permissions
  async listGroupPermissions(trainingId: string) {
    const res = await apiClient.get<{
      permissions: Array<{ id: string; groupId: string; groupName: string; permission: string }>;
    }>(`/api/v1/trainings/${trainingId}/group-permissions`);
    return res.permissions;
  },
  async setGroupPermission(trainingId: string, groupId: string, permission: string) {
    return apiClient.post(`/api/v1/trainings/${trainingId}/group-permissions`, { groupId, permission });
  },
  async removeGroupPermission(trainingId: string, groupId: string) {
    await apiClient.delete(`/api/v1/trainings/${trainingId}/group-permissions/${groupId}`);
  },

  // Instructor Q&A Inbox
  async listInboxQuestions(params?: {
    status?: 'all' | 'unanswered' | 'answered';
    search?: string;
    trainingId?: string | null;
  }): Promise<InboxCommentItem[]> {
    const sp = new URLSearchParams();
    if (params?.status) sp.set('status', params.status);
    if (params?.search?.trim()) sp.set('search', params.search.trim());
    if (params?.trainingId) sp.set('trainingId', params.trainingId);
    const qs = sp.toString();
    const res = await apiClient.get<{ items: InboxCommentItem[] }>(
      `/api/v1/comments/inbox${qs ? `?${qs}` : ''}`,
    );
    return res.items;
  },

  // Offline Batch Progress Sync
  async syncOfflineProgress(
    items: Array<{ trainingId: string; stepId: string; completed: boolean; completedAt?: string }>,
  ) {
    return apiClient.post('/api/v1/progress/sync', { items });
  },
};
