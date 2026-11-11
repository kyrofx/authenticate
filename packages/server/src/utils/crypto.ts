import crypto from 'crypto';
import { config } from '../config.js';

// Ciphertext envelope versions:
//   v0 (legacy):  iv(12) || tag(16) || ct
//                 key = SHA-256(ADMIN_SESSION_SECRET) — no domain separation.
//                 Kept only for backward-compat reads of pre-migration data.
//   v1 (current): 0xAE 0x01 || iv(12) || tag(16) || ct
//                 key = HKDF-SHA256(ADMIN_SESSION_SECRET, salt=ENVELOPE_SALT,
//                                   info=`aegis-encrypt:${purpose}`)
//                 The 2-byte magic header lets us distinguish v0 from v1 on
//                 decrypt; collisions with a legacy IV are 1/65536 and the
//                 GCM auth tag will catch any false-positive routing.

const V1_MAGIC = Buffer.from([0xae, 0x01]);
const ENVELOPE_SALT = Buffer.from('aegis-encryption-v1', 'utf-8');

export type EncryptionPurpose = 'client-secret' | 'totp-secret';

const _legacyKey: { current: Buffer | null } = { current: null };
const _v1KeyCache = new Map<EncryptionPurpose, Buffer>();

function getLegacyKey(): Buffer {
  if (!_legacyKey.current) {
    _legacyKey.current = crypto
      .createHash('sha256')
      .update(config.ADMIN_SESSION_SECRET)
      .digest();
  }
  return _legacyKey.current;
}

function getV1Key(purpose: EncryptionPurpose): Buffer {
  const cached = _v1KeyCache.get(purpose);
  if (cached) return cached;
  const ikm = Buffer.from(config.ADMIN_SESSION_SECRET, 'utf-8');
  const info = Buffer.from(`aegis-encrypt:${purpose}`, 'utf-8');
  const key = Buffer.from(crypto.hkdfSync('sha256', ikm, ENVELOPE_SALT, info, 32));
  _v1KeyCache.set(purpose, key);
  return key;
}

export function encrypt(plaintext: string, purpose: EncryptionPurpose): string {
  const key = getV1Key(purpose);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([V1_MAGIC, iv, tag, encrypted]).toString('base64');
}

function decryptV1(buf: Buffer, purpose: EncryptionPurpose): string {
  const key = getV1Key(purpose);
  const iv = buf.subarray(2, 14);
  const tag = buf.subarray(14, 30);
  const encrypted = buf.subarray(30);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return decipher.update(encrypted, undefined, 'utf8') + decipher.final('utf8');
}

function decryptV0(buf: Buffer): string {
  const key = getLegacyKey();
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const encrypted = buf.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return decipher.update(encrypted, undefined, 'utf8') + decipher.final('utf8');
}

export function decrypt(ciphertext: string, purpose: EncryptionPurpose): string {
  const buf = Buffer.from(ciphertext, 'base64');
  if (buf.length >= 30 && buf[0] === V1_MAGIC[0] && buf[1] === V1_MAGIC[1]) {
    try {
      return decryptV1(buf, purpose);
    } catch {
      // Fall through: this could be a v0 ciphertext whose first two random
      // bytes happen to match the v1 magic. The GCM tag check guarantees
      // we won't return wrong plaintext.
    }
  }
  return decryptV0(buf);
}

// Values written before at-rest encryption existed (and the demo client
// secret older seeds inserted) are plaintext. They are recognised strictly by
// their generated shape, never by "decryption failed":
//   client-secret: nanoid(48)        -> 48 URL-safe characters
//   totp-secret:   20-byte base32    -> 32 characters of A-Z / 2-7
// An envelope produced by encrypt() can never match either shape: it is
// standard base64 of at least 30 bytes plus the plaintext, i.e. >= 84
// characters for a client secret and >= 76 for a TOTP secret.
const LEGACY_PLAINTEXT: Record<EncryptionPurpose, RegExp> = {
  'client-secret': /^[A-Za-z0-9_-]{48}$/,
  'totp-secret': /^[A-Z2-7]{32}$/,
};

export function isLegacyPlaintextSecret(value: string, purpose: EncryptionPurpose): boolean {
  return LEGACY_PLAINTEXT[purpose].test(value);
}

// Resolve a stored secret to its plaintext, failing closed.
//
// The previous implementation returned the stored value whenever
// authenticated decryption threw. After ADMIN_SESSION_SECRET drift that made
// the ciphertext itself the live credential, so anyone able to read the
// database could authenticate with what they read. Now a value that is not
// recognisably legacy plaintext must decrypt or this throws, and callers
// treat the secret as unusable.
export function decryptStoredSecret(value: string, purpose: EncryptionPurpose): string {
  if (!value) {
    throw new Error('Stored secret is empty');
  }
  if (isLegacyPlaintextSecret(value, purpose)) {
    return value;
  }
  return decrypt(value, purpose);
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}
