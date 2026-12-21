import { apiClient } from './apiClient';

export type CertificateLayout = 'executive' | 'classic' | 'modern' | 'minimal';
export type CertificateBorderStyle = 'double' | 'frame' | 'accent_top' | 'accent_left' | 'none';

export interface CertificateTemplate {
  id: string;
  name: string;
  description: string;
  isDefault: boolean;
  layout: CertificateLayout;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  backgroundColor: string;
  textColor: string;
  borderStyle: CertificateBorderStyle;
  titleText: string;
  subtitleText: string;
  bodyTemplate: string;
  footerText: string;
  signerName: string | null;
  signerRole: string | null;
  secondarySignerName: string | null;
  secondarySignerRole: string | null;
  logoUrl: string | null;
  backgroundImageUrl: string | null;
  showQrCode: boolean;
  showScore: boolean;
  showDuration: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CertificateItem {
  id: string;
  code: string;
  userId: string;
  trainingId: string;
  templateId?: string | null;
  templateSnapshot?: Partial<CertificateTemplate> | null;
  estimatedMinutes?: number | null;
  holderName: string;
  trainingTitle: string;
  issuerName: string;
  signerName: string | null;
  signerRole: string | null;
  scorePercentage: number | null;
  issuedAt: string;
  expiresAt: string | null;
}

export interface PublicCertificateVerification {
  valid: boolean;
  certificate?: {
    code: string;
    holderName: string;
    trainingTitle: string;
    issuerName: string;
    issuerLogoUrl: string | null;
    signerName: string | null;
    signerRole: string | null;
    footerText: string | null;
    scorePercentage: number | null;
    estimatedMinutes?: number | null;
    templateSnapshot?: Partial<CertificateTemplate> | null;
    issuedAt: string;
    expiresAt: string | null;
  };
}

export const certificatesService = {
  async listTemplates(params?: { search?: string; page?: number; pageSize?: number }): Promise<{
    templates: CertificateTemplate[];
    pagination: { page: number; pageSize: number; total: number; totalPages: number };
  }> {
    const q = new URLSearchParams();
    if (params?.search?.trim()) q.set('search', params.search.trim());
    if (params?.page) q.set('page', String(params.page));
    if (params?.pageSize) q.set('pageSize', String(params.pageSize));
    const qs = q.toString();
    return apiClient.get(`/api/v1/certificate-templates${qs ? `?${qs}` : ''}`);
  },

  async createTemplate(payload: Partial<CertificateTemplate> & { name: string }): Promise<CertificateTemplate> {
    const res = await apiClient.post<{ template: CertificateTemplate }>('/api/v1/certificate-templates', payload);
    return res.template;
  },

  async updateTemplate(id: string, payload: Partial<CertificateTemplate>): Promise<CertificateTemplate> {
    const res = await apiClient.patch<{ template: CertificateTemplate }>(
      `/api/v1/certificate-templates/${id}`,
      payload,
    );
    return res.template;
  },

  async deleteTemplate(id: string): Promise<void> {
    await apiClient.delete(`/api/v1/certificate-templates/${id}`);
  },

  async listMine(): Promise<{
    certificates: CertificateItem[];
    footerText: string | null;
    issuerLogoUrl: string | null;
  }> {
    return apiClient.get('/api/v1/certificates/me');
  },

  async issueForTraining(trainingId: string): Promise<{ certificate: CertificateItem }> {
    return apiClient.post(`/api/v1/trainings/${trainingId}/certificate`, {});
  },

  async verifyPublic(code: string): Promise<PublicCertificateVerification> {
    return apiClient.get(`/api/v1/certificates/verify/${encodeURIComponent(code)}`);
  },
};
