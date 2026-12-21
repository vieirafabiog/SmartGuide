import { apiClient } from './apiClient';

export interface GroupItem {
  id: string;
  name: string;
  description: string;
  managerId: string | null;
  managerName?: string | null;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface GroupMember {
  userId: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  joinedAt: string;
}

export const groupsService = {
  async list(): Promise<GroupItem[]> {
    const res = await apiClient.get<{ groups: GroupItem[] }>('/api/v1/groups');
    return res.groups;
  },

  async listPaginated(params?: { search?: string; page?: number; pageSize?: number }): Promise<{
    groups: GroupItem[];
    pagination: { page: number; pageSize: number; total: number; totalPages: number };
  }> {
    const q = new URLSearchParams();
    if (params?.search?.trim()) q.set('search', params.search.trim());
    if (params?.page) q.set('page', String(params.page));
    if (params?.pageSize) q.set('pageSize', String(params.pageSize));
    const qs = q.toString();
    const res = await apiClient.get<{
      groups: GroupItem[];
      pagination?: { page: number; pageSize: number; total: number; totalPages: number };
    }>(`/api/v1/groups${qs ? `?${qs}` : ''}`);
    const list = res.groups ?? [];
    return {
      groups: list,
      pagination: res.pagination ?? {
        page: 1,
        pageSize: list.length || 20,
        total: list.length,
        totalPages: 1,
      },
    };
  },

  async create(payload: { name: string; description?: string; managerId?: string | null }) {
    const res = await apiClient.post<{ group: GroupItem }>('/api/v1/groups', payload);
    return res.group;
  },

  async update(id: string, payload: { name?: string; description?: string; managerId?: string | null }) {
    const res = await apiClient.patch<{ group: GroupItem }>(`/api/v1/groups/${id}`, payload);
    return res.group;
  },

  async remove(id: string) {
    await apiClient.delete(`/api/v1/groups/${id}`);
  },

  async listMembers(groupId: string): Promise<GroupMember[]> {
    const res = await apiClient.get<{ members: GroupMember[] }>(`/api/v1/groups/${groupId}/members`);
    return res.members;
  },

  async addMembers(groupId: string, userIds: string[]) {
    return apiClient.post<{ added: number }>(`/api/v1/groups/${groupId}/members`, { userIds });
  },

  async removeMember(groupId: string, userId: string) {
    await apiClient.delete(`/api/v1/groups/${groupId}/members/${userId}`);
  },
};
