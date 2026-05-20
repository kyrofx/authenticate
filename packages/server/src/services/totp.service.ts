import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';
import crypto from 'crypto';
import { nanoid } from 'nanoid';
import { getDb } from '../db/index.js';
import { encrypt, decryptIfEncrypted } from '../utils/crypto.js';
import type { User } from '../types/index.js';

const ISSUER = 'Aegis';
const RECOVERY_CODE_COUNT = 10;

const pendingTotpSecrets = new Map<string, { secret: string; expiresAt: number }>();

export function storePendingTotpSecret(userId: string, secret: string): void {
  pendingTotpSecrets.set(userId, {
    secret,
    expiresAt: Date.now() + 10 * 60 * 1000,
  });
}

export function getPendingTotpSecret(userId: string): string | null {
  const pending = pendingTotpSecrets.get(userId);
  if (!pending) return null;
  if (Date.now() > pending.expiresAt) {
    pendingTotpSecrets.delete(userId);
    return null;
  }
  return pending.secret;
}

export function clearPendingTotpSecret(userId: string): void {
  pendingTotpSecrets.delete(userId);
}

export function generateTotpSecret(user: User): {
  secret: string;
  uri: string;
} {
  const totp = new OTPAuth.TOTP({
    issuer: ISSUER,
    label: user.email,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: new OTPAuth.Secret({ size: 20 }),
  });

  return {
    secret: totp.secret.base32,
    uri: totp.toString(),
  };
}

export async function generateQrCode(uri: string): Promise<string> {
  return QRCode.toDataURL(uri, {
    width: 256,
    margin: 2,
    color: {
      dark: '#000000',
      light: '#ffffff',
    },
  });
}

export function verifyTotp(secret: string, token: string): boolean {
  const totp = new OTPAuth.TOTP({
    issuer: ISSUER,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secret),
  });

  const delta = totp.validate({ token, window: 1 });
  return delta !== null;
}

function hashRecoveryCode(code: string): string {
  const normalized = code.toUpperCase().replace(/[-\s]/g, '');
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export function generateRecoveryCodes(): string[] {
  const codes: string[] = [];
  for (let i = 0; i < RECOVERY_CODE_COUNT; i++) {
    codes.push(
      `${nanoid(4)}-${nanoid(4)}-${nanoid(4)}`.toUpperCase()
    );
  }
  return codes;
}

export function enableTotp(
  userId: string,
  secret: string,
  recoveryCodes: string[]
): void {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  const encryptedSecret = encrypt(secret, 'totp-secret');
  const hashedCodes = recoveryCodes.map(hashRecoveryCode);

  db.prepare(`
    UPDATE users SET
      totp_secret = ?,
      totp_enabled = 1,
      recovery_codes = ?,
      updated_at = ?
    WHERE id = ?
  `).run(encryptedSecret, JSON.stringify(hashedCodes), now, userId);
}

export function disableTotp(userId: string): void {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  db.prepare(`
    UPDATE users SET
      totp_secret = NULL,
      totp_enabled = 0,
      recovery_codes = NULL,
      updated_at = ?
    WHERE id = ?
  `).run(now, userId);
}

export function getDecryptedTotpSecret(user: User): string | null {
  if (!user.totp_secret) return null;
  return decryptIfEncrypted(user.totp_secret, 'totp-secret');
}

export function verifyRecoveryCode(user: User, code: string): boolean {
  if (!user.recovery_codes) return false;

  const codes: string[] = JSON.parse(user.recovery_codes);
  const inputHash = hashRecoveryCode(code);

  // Support both old plaintext codes and new hashed codes
  const isHashed = codes.length > 0 && /^[0-9a-f]{64}$/.test(codes[0]);

  let index: number;
  if (isHashed) {
    index = codes.findIndex((c) => c === inputHash);
  } else {
    const normalizedCode = code.toUpperCase().replace(/\s/g, '');
    index = codes.findIndex(
      (c) => c.replace(/-/g, '') === normalizedCode.replace(/-/g, '')
    );
  }

  if (index === -1) return false;

  codes.splice(index, 1);

  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  db.prepare(`
    UPDATE users SET
      recovery_codes = ?,
      updated_at = ?
    WHERE id = ?
  `).run(JSON.stringify(codes), now, user.id);

  return true;
}

export function regenerateRecoveryCodes(userId: string): string[] {
  const codes = generateRecoveryCodes();
  const hashedCodes = codes.map(hashRecoveryCode);
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  db.prepare(`
    UPDATE users SET
      recovery_codes = ?,
      updated_at = ?
    WHERE id = ?
  `).run(JSON.stringify(hashedCodes), now, userId);

  return codes;
}
