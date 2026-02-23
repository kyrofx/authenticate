import crypto from 'crypto';
import { config } from '../config.js';

let _encryptionKey: Buffer | null = null;

function getEncryptionKey(): Buffer {
  if (!_encryptionKey) {
    _encryptionKey = crypto
      .createHash('sha256')
      .update(config.ADMIN_SESSION_SECRET)
      .digest();
  }
  return _encryptionKey;
}

export function encrypt(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64');
}

export function decrypt(ciphertext: string): string {
  const key = getEncryptionKey();
  const buf = Buffer.from(ciphertext, 'base64');
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const encrypted = buf.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return decipher.update(encrypted, undefined, 'utf8') + decipher.final('utf8');
}

export function isEncrypted(value: string): boolean {
  if (!value) return false;
  try {
    const buf = Buffer.from(value, 'base64');
    // Encrypted values have: 12 bytes IV + 16 bytes auth tag + at least 1 byte ciphertext = 29+
    return buf.length >= 29;
  } catch {
    return false;
  }
}

export function decryptIfEncrypted(value: string): string {
  if (!value) return value;
  try {
    const buf = Buffer.from(value, 'base64');
    if (buf.length >= 29) {
      return decrypt(value);
    }
  } catch {
    // Not encrypted, return as-is
  }
  return value;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}
