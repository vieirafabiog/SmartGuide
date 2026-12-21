import { describe, expect, it } from 'vitest';
import { getPgErrorCode, isPgForeignKeyViolation, isPgUniqueViolation } from '../src/db/pg-error.js';
import { validateMediaBuffer } from '../src/security/file-validator.js';
import { sanitizeRichTextHtml } from '../src/security/html-sanitizer.js';
import { assertSafeWebhookUrl, UnsafeWebhookUrlError } from '../src/security/ssrf.js';

describe('Enterprise Security & DB Helpers', () => {
  describe('Drizzle PG Error Unwrapping', () => {
    it('extracts code from direct pg error and DrizzleQueryError cause', () => {
      expect(getPgErrorCode({ code: '23505' })).toBe('23505');
      expect(getPgErrorCode({ message: 'Failed query', cause: { code: '23505' } })).toBe('23505');
      expect(isPgUniqueViolation({ cause: { code: '23505' } })).toBe(true);
      expect(isPgForeignKeyViolation({ cause: { code: '23503' } })).toBe(true);
      expect(getPgErrorCode(null)).toBeUndefined();
    });
  });

  describe('Webhook SSRF Protection', () => {
    it('rejects localhost, loopback, private RFC1918, and cloud metadata IPs', async () => {
      const blocked = [
        'http://localhost:3001/hook',
        'http://127.0.0.1/hook',
        'http://169.254.169.254/latest/meta-data/',
        'http://10.0.0.5/internal',
        'http://192.168.1.10/api',
        'http://172.16.0.1/api',
        'http://[::1]/hook',
        'http://service.internal/hook',
        'ftp://example.com/file',
      ];
      for (const url of blocked) {
        await expect(assertSafeWebhookUrl(url)).rejects.toThrow(UnsafeWebhookUrlError);
      }
    });

    it('accepts public https webhook URLs', async () => {
      const parsed = await assertSafeWebhookUrl('https://hooks.example.com/smart-guide');
      expect(parsed.protocol).toBe('https:');
    });
  });

  describe('File Validator Image-Only Enforcement', () => {
    it('rejects video buffers when allowVideos is false (covers / instance assets)', async () => {
      // Minimal ISO BMFF / MP4 ftyp header
      const mp4Header = Buffer.from([
        0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
        0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x02, 0x00,
        0x69, 0x73, 0x6f, 0x6d, 0x69, 0x73, 0x6f, 0x32,
      ]);
      await expect(
        validateMediaBuffer(
          mp4Header,
          'cover.mp4',
          { maxImageBytes: 5 * 1024 * 1024, maxVideoBytes: 50 * 1024 * 1024 },
          { allowDocuments: false, allowVideos: false },
        ),
      ).rejects.toThrow(/Only image files are allowed/i);
    });
  });

  describe('Rich Text HTML Sanitization', () => {
    it('strips script tags and inline event handlers', () => {
      const dirty = '<p onclick="alert(1)">Hello</p><script>alert(2)</script><img src="x" onerror="alert(3)">';
      const clean = sanitizeRichTextHtml(dirty);
      expect(clean).not.toContain('<script');
      expect(clean).not.toContain('onclick');
      expect(clean).not.toContain('onerror');
      expect(clean).toContain('Hello');
    });
  });
});
