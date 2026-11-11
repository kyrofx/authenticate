import { describe, it, expect } from 'vitest';
import crypto from 'crypto';
import { nanoid } from 'nanoid';
import { encrypt, decryptStoredSecret, isLegacyPlaintextSecret } from '../crypto.js';

describe('decryptStoredSecret', () => {
  it('round-trips an encrypted client secret', () => {
    const secret = nanoid(48);
    expect(decryptStoredSecret(encrypt(secret, 'client-secret'), 'client-secret')).toBe(secret);
  });

  it('fails closed when the envelope cannot be authenticated', () => {
    const envelope = Buffer.from(encrypt(nanoid(48), 'client-secret'), 'base64');
    envelope[envelope.length - 1] ^= 0xff;
    expect(() => decryptStoredSecret(envelope.toString('base64'), 'client-secret')).toThrow();
  });

  it('never returns a ciphertext produced under a different key', () => {
    // Simulates ADMIN_SESSION_SECRET drift: a well-formed v1 envelope
    // encrypted with a key this process does not have.
    const key = crypto.randomBytes(32);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ct = Buffer.concat([cipher.update(nanoid(48), 'utf8'), cipher.final()]);
    const foreign = Buffer.concat([Buffer.from([0xae, 0x01]), iv, cipher.getAuthTag(), ct]).toString('base64');

    expect(() => decryptStoredSecret(foreign, 'client-secret')).toThrow();
    expect(isLegacyPlaintextSecret(foreign, 'client-secret')).toBe(false);
  });

  it('does not decrypt a secret under the wrong purpose', () => {
    const stored = encrypt('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', 'totp-secret');
    expect(() => decryptStoredSecret(stored, 'client-secret')).toThrow();
  });

  it('accepts only exactly-shaped legacy plaintext', () => {
    const legacyClientSecret = nanoid(48);
    expect(decryptStoredSecret(legacyClientSecret, 'client-secret')).toBe(legacyClientSecret);
    expect(decryptStoredSecret('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', 'totp-secret')).toBe('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP');

    // An encrypted envelope is never mistaken for legacy plaintext.
    expect(isLegacyPlaintextSecret(encrypt(nanoid(48), 'client-secret'), 'client-secret')).toBe(false);
    expect(isLegacyPlaintextSecret(encrypt('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', 'totp-secret'), 'totp-secret')).toBe(false);
    // Arbitrary other strings must decrypt or throw.
    expect(() => decryptStoredSecret('not-a-secret', 'client-secret')).toThrow();
    expect(() => decryptStoredSecret('', 'client-secret')).toThrow();
  });
});
