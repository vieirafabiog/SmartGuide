import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';

const SALT = 'smart-guide-ai-kms-v1';
const ALGO = 'aes-256-gcm';
const VERSION = 'v1';

export function deriveAesKey(masterSecret: string): Buffer {
  if (!masterSecret || masterSecret.length < 16) {
    throw new Error('Master encryption secret must be at least 16 characters');
  }
  return scryptSync(masterSecret, SALT, 32);
}

/**
 * Encrypts a plaintext credential using AES-256-GCM.
 * Output format: `v1:<iv_base64>:<authTag_base64>:<ciphertext_base64>`
 */
export function encryptSecret(plaintext: string, masterSecret: string): string {
  const key = deriveAesKey(masterSecret);
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${VERSION}:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

/**
 * Decrypts a credential encrypted with `encryptSecret`. Throws if tampered or wrong key.
 */
export function decryptSecret(encoded: string, masterSecret: string): string {
  const parts = encoded.split(':');
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error('Unsupported encrypted credential format');
  }
  const [, ivB64, tagB64, cipherB64] = parts;
  const key = deriveAesKey(masterSecret);
  const iv = Buffer.from(ivB64!, 'base64');
  const tag = Buffer.from(tagB64!, 'base64');
  const ciphertext = Buffer.from(cipherB64!, 'base64');

  const decipher = createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Returns a safe display mask for an API key using only its stored last 4 characters.
 */
export function maskApiKey(last4: string | null | undefined): string | null {
  if (!last4) return null;
  return `••••••••${last4.slice(-4)}`;
}
