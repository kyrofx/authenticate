import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';
import { nanoid } from 'nanoid';
import { getDb } from '../db/index.js';
import type { User } from '../types/index.js';

const ISSUER = 'Aegis';
const RECOVERY_CODE_COUNT = 10;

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

  db.prepare(`
    UPDATE users SET
      totp_secret = ?,
      totp_enabled = 1,
      recovery_codes = ?,
      updated_at = ?
    WHERE id = ?
  `).run(secret, JSON.stringify(recoveryCodes), now, userId);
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

export function verifyRecoveryCode(user: User, code: string): boolean {
  if (!user.recovery_codes) return false;

  const codes: string[] = JSON.parse(user.recovery_codes);
  const normalizedCode = code.toUpperCase().replace(/\s/g, '');
  const index = codes.findIndex(
    (c) => c.replace(/-/g, '') === normalizedCode.replace(/-/g, '')
  );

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
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  db.prepare(`
    UPDATE users SET
      recovery_codes = ?,
      updated_at = ?
    WHERE id = ?
  `).run(JSON.stringify(codes), now, userId);

  return codes;
}
