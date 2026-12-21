import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import QRCode from 'qrcode';
import type { CertificateItem, CertificateTemplate } from './certificates.service';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function interpolateTemplate(
  template: string,
  vars: Record<string, string>,
): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, key: string) => vars[key] ?? '');
}

export function buildCertificateHtml(
  cert: {
    code: string;
    holderName: string;
    trainingTitle: string;
    issuerName: string;
    signerName?: string | null;
    signerRole?: string | null;
    scorePercentage?: number | null;
    estimatedMinutes?: number | null;
    issuedAt: string;
    expiresAt?: string | null;
    templateSnapshot?: Partial<CertificateTemplate> | null;
  },
  options?: { footerText?: string | null; qrSvg?: string; verifyUrl?: string },
): string {
  const tpl = cert.templateSnapshot ?? {};
  const layout = tpl.layout ?? 'executive';
  const safeHex = (val: string | undefined, fallback: string) =>
    val && /^#[0-9a-fA-F]{3,8}$/.test(val.trim()) ? val.trim() : fallback;
  const primary = safeHex(tpl.primaryColor, '#D97706');
  const secondary = safeHex(tpl.secondaryColor, '#0F172A');
  const accent = safeHex(tpl.accentColor, '#F59E0B');
  const bg = safeHex(tpl.backgroundColor, '#FFFFFF');
  const textColor = safeHex(tpl.textColor, '#111C2A');
  const borderStyle = tpl.borderStyle || 'double';

  const titleText = tpl.titleText || 'Certificado de Conclusão';
  const subtitleText = tpl.subtitleText || 'Certificamos para os devidos fins que';
  const bodyTemplate =
    tpl.bodyTemplate ||
    'concluiu com êxito o treinamento "{{trainingTitle}}" em {{completedDate}}, atendendo integralmente aos requisitos e critérios de aproveitamento estabelecidos.';
  const footerText = tpl.footerText || options?.footerText || '';

  const signerName = tpl.signerName || cert.signerName || cert.issuerName || 'Coordenação de Treinamento';
  const signerRole = tpl.signerRole || cert.signerRole || 'Responsável Técnico';
  const secondarySignerName = tpl.secondarySignerName || null;
  const secondarySignerRole = tpl.secondarySignerRole || null;

  const showQr = tpl.showQrCode !== false;
  const showScore = tpl.showScore !== false && cert.scorePercentage != null;
  const showDuration = tpl.showDuration !== false && cert.estimatedMinutes != null && cert.estimatedMinutes > 0;

  const issuedDate = new Date(cert.issuedAt).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const durationLabel = cert.estimatedMinutes
    ? cert.estimatedMinutes >= 60
      ? `${(cert.estimatedMinutes / 60).toFixed(1).replace(/\.0$/, '')}h`
      : `${cert.estimatedMinutes} min`
    : '—';

  const bodyResolved = interpolateTemplate(bodyTemplate, {
    holderName: cert.holderName,
    trainingTitle: cert.trainingTitle,
    completedDate: issuedDate,
    duration: durationLabel,
    score: cert.scorePercentage != null ? `${cert.scorePercentage}%` : '—',
    code: cert.code,
    issuerName: cert.issuerName,
  });

  const frameCss =
    borderStyle === 'double'
      ? `border: 3px solid ${primary}; box-shadow: inset 0 0 0 8px ${bg}, inset 0 0 0 10px ${accent}66;`
      : borderStyle === 'frame'
        ? `border: 12px solid ${secondary}; outline: 2px solid ${primary}; outline-offset: -18px;`
        : borderStyle === 'accent_top'
          ? `border: 1px solid #cbd5e1; border-top: 12px solid ${primary};`
          : borderStyle === 'accent_left'
            ? `border: 1px solid #cbd5e1; border-left: 18px solid ${primary};`
            : `border: 1px solid #e2e8f0;`;

  const isClassic = layout === 'classic';
  const isModern = layout === 'modern';
  const isMinimal = layout === 'minimal';

  const headerAlignment = isClassic || layout === 'executive' ? 'center' : 'left';
  const fontHeading = isClassic ? '"Georgia", "Times New Roman", serif' : '"Roboto", -apple-system, sans-serif';

  const bgImageCss = tpl.backgroundImageUrl
    ? `background-image: linear-gradient(rgba(255,255,255,0.88), rgba(255,255,255,0.88)), url('${escapeHtml(tpl.backgroundImageUrl)}'); background-size: cover; background-position: center;`
    : '';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(titleText)} — ${escapeHtml(cert.trainingTitle)}</title>
  <style>
    @page { size: A4 landscape; margin: 0; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "Roboto", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: #e2e8f0;
      color: ${textColor};
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      padding: 20px;
    }
    .sheet {
      position: relative;
      width: 1060px;
      min-height: 740px;
      background: ${bg};
      ${bgImageCss}
      ${frameCss}
      border-radius: ${isMinimal ? '6px' : '12px'};
      padding: 52px 64px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
    }
    .corner-accent {
      position: absolute;
      width: 140px;
      height: 140px;
      pointer-events: none;
      opacity: ${isMinimal ? '0' : '0.14'};
    }
    .corner-tl {
      top: -40px; left: -40px;
      background: radial-gradient(circle, ${primary} 0%, transparent 70%);
    }
    .corner-br {
      bottom: -40px; right: -40px;
      background: radial-gradient(circle, ${secondary} 0%, transparent 70%);
    }
    .top-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: ${isModern ? `2px solid ${primary}33` : 'none'};
      padding-bottom: ${isModern ? '18px' : '0'};
      margin-bottom: 18px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .brand img {
      max-height: 44px;
      max-width: 160px;
      object-fit: contain;
    }
    .issuer-name {
      font-size: 15px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: ${secondary};
    }
    .seal {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 7px 14px;
      border-radius: 999px;
      background: ${primary}14;
      border: 1px solid ${primary}55;
      color: ${primary};
      font-size: 11.5px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .main {
      text-align: ${headerAlignment};
      padding: 12px 0;
    }
    .cert-title {
      font-family: ${fontHeading};
      font-size: ${isClassic ? '40px' : '36px'};
      font-weight: 700;
      letter-spacing: ${isClassic ? '0.02em' : '-0.01em'};
      color: ${secondary};
      margin: 0 0 12px 0;
    }
    .divider {
      width: 96px;
      height: 3px;
      background: linear-gradient(90deg, ${primary}, ${accent});
      margin: ${headerAlignment === 'center' ? '0 auto 22px auto' : '0 0 22px 0'};
      border-radius: 2px;
    }
    .subtitle {
      font-size: 15px;
      color: ${textColor}bb;
      margin: 0 0 10px 0;
      letter-spacing: 0.02em;
    }
    .holder {
      font-family: ${fontHeading};
      font-size: 36px;
      font-weight: 700;
      color: ${primary};
      margin: 6px 0 18px 0;
      line-height: 1.2;
    }
    .body-text {
      font-size: 16px;
      line-height: 1.7;
      color: ${textColor}dd;
      max-width: 780px;
      margin: ${headerAlignment === 'center' ? '0 auto 22px auto' : '0 0 22px 0'};
    }
    .pills {
      display: flex;
      flex-wrap: wrap;
      justify-content: ${headerAlignment === 'center' ? 'center' : 'flex-start'};
      gap: 10px;
      margin-bottom: 14px;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 14px;
      border-radius: 6px;
      background: ${secondary}0d;
      border: 1px solid ${secondary}22;
      font-size: 13px;
      font-weight: 600;
      color: ${secondary};
    }
    .footer {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 24px;
      border-top: 1px solid ${secondary}20;
      padding-top: 22px;
      margin-top: 16px;
    }
    .signers {
      display: flex;
      gap: 44px;
      flex-wrap: wrap;
    }
    .sig {
      min-width: 200px;
    }
    .sig-line {
      border-top: 1.5px solid ${secondary}66;
      padding-top: 8px;
      font-size: 14px;
      font-weight: 700;
      color: ${secondary};
    }
    .sig-role {
      font-size: 12px;
      color: ${textColor}99;
      margin-top: 2px;
    }
    .verify {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .verify-meta {
      text-align: right;
      font-size: 11.5px;
      color: ${textColor}99;
      line-height: 1.5;
    }
    .code {
      font-family: "Roboto Mono", monospace;
      font-size: 12.5px;
      font-weight: 700;
      color: ${secondary};
    }
    .qr-box {
      padding: 5px;
      background: #ffffff;
      border: 1px solid ${secondary}22;
      border-radius: 6px;
    }
    .footnote {
      text-align: center;
      font-size: 11.5px;
      color: ${textColor}88;
      margin-top: 10px;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .sheet { width: 100%; min-height: 100vh; border-radius: 0; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="corner-accent corner-tl"></div>
    <div class="corner-accent corner-br"></div>

    <div class="top-bar">
      <div class="brand">
        ${tpl.logoUrl ? `<img src="${escapeHtml(tpl.logoUrl)}" alt="Logo" />` : ''}
        <div class="issuer-name">${escapeHtml(cert.issuerName)}</div>
      </div>
      <div class="seal">★ Certificado Oficial</div>
    </div>

    <div class="main">
      <h1 class="cert-title">${escapeHtml(titleText)}</h1>
      <div class="divider"></div>
      <p class="subtitle">${escapeHtml(subtitleText)}</p>
      <div class="holder">${escapeHtml(cert.holderName)}</div>
      <p class="body-text">${escapeHtml(bodyResolved)}</p>

      <div class="pills">
        <span class="pill">Emissão: ${escapeHtml(issuedDate)}</span>
        ${showDuration ? `<span class="pill">Carga horária: ${escapeHtml(durationLabel)}</span>` : ''}
        ${showScore ? `<span class="pill">Aproveitamento: ${cert.scorePercentage}%</span>` : ''}
        ${cert.expiresAt ? `<span class="pill">Validade: ${new Date(cert.expiresAt).toLocaleDateString('pt-BR')}</span>` : ''}
      </div>
    </div>

    <div>
      <div class="footer">
        <div class="signers">
          <div class="sig">
            <div class="sig-line">${escapeHtml(signerName)}</div>
            <div class="sig-role">${escapeHtml(signerRole)}</div>
          </div>
          ${
            secondarySignerName
              ? `<div class="sig">
                  <div class="sig-line">${escapeHtml(secondarySignerName)}</div>
                  <div class="sig-role">${escapeHtml(secondarySignerRole || '')}</div>
                </div>`
              : ''
          }
        </div>

        ${
          showQr
            ? `<div class="verify">
                <div class="verify-meta">
                  <div>Verificação de autenticidade</div>
                  <div class="code">${escapeHtml(cert.code)}</div>
                  ${options?.verifyUrl ? `<div>${escapeHtml(options.verifyUrl)}</div>` : ''}
                </div>
                ${options?.qrSvg ? `<div class="qr-box">${options.qrSvg}</div>` : ''}
              </div>`
            : `<div class="verify-meta"><div class="code">${escapeHtml(cert.code)}</div></div>`
        }
      </div>
      ${footerText ? `<div class="footnote">${escapeHtml(footerText)}</div>` : ''}
    </div>
  </div>
</body>
</html>`;
}

export const certificatePdfService = {
  async downloadCertificatePdf(
    cert: CertificateItem,
    options?: { footerText?: string | null; verifyBaseUrl?: string },
  ): Promise<void> {
    const baseUrl =
      options?.verifyBaseUrl ||
      (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : '');
    const verifyUrl = baseUrl ? `${baseUrl}/verify/${cert.code}` : cert.code;

    const qrSvg = await QRCode.toString(verifyUrl, {
      type: 'svg',
      margin: 1,
      width: 92,
      color: { dark: '#111c2a', light: '#ffffff' },
    });

    const html = buildCertificateHtml(cert, {
      footerText: options?.footerText,
      qrSvg,
      verifyUrl,
    });

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const w = window.open('', '_blank', 'width=1140,height=800');
      if (w) {
        w.document.open();
        w.document.write(html);
        w.document.close();
        setTimeout(() => {
          w.focus();
          w.print();
        }, 350);
        return;
      }
      // Fallback when browser popup blocker blocks window.open
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.srcdoc = html;
      document.body.appendChild(iframe);
      iframe.onload = () => {
        setTimeout(() => {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          setTimeout(() => {
            if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
          }, 1500);
        }, 250);
      };
      return;
    }

    const { uri } = await Print.printToFileAsync({ html });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: `Certificado - ${cert.trainingTitle}`,
      });
    }
  },
};
