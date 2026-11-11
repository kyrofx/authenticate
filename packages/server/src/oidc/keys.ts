import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { config } from '../config.js';

// Single source of truth for the token-signing key pair.
//
// JWT_PRIVATE_KEY_PATH is authoritative. The public key is always derived
// from it in memory; JWT_PUBLIC_KEY_PATH is only a convenience export for
// operators and external tooling. Previously the provider built its JWKS from
// the private file while /api/v1/verify-token read the public file
// separately, so a stale or replaced public.pem made the two silently
// disagree. Nothing in the server reads the public file any more, and it is
// rewritten here whenever it is missing or does not match the private key.

interface SigningKeyPair {
  privateKey: crypto.KeyObject;
  publicKey: crypto.KeyObject;
}

let cached: SigningKeyPair | null = null;

function exportPublicPem(publicKey: crypto.KeyObject): string {
  return publicKey.export({ type: 'spki', format: 'pem' }) as string;
}

function publicFileMatches(publicKeyPath: string, publicKey: crypto.KeyObject): boolean {
  try {
    const onDisk = crypto.createPublicKey(fs.readFileSync(publicKeyPath, 'utf-8'));
    const a = onDisk.export({ type: 'spki', format: 'der' });
    const b = publicKey.export({ type: 'spki', format: 'der' });
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function loadSigningKeyPair(): SigningKeyPair {
  if (cached) return cached;

  const privateKeyPath = config.resolvePath(config.JWT_PRIVATE_KEY_PATH);
  const publicKeyPath = config.resolvePath(config.JWT_PUBLIC_KEY_PATH);

  if (!fs.existsSync(privateKeyPath)) {
    console.log('Generating new RSA key pair...');
    const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });

    const keyDir = path.dirname(privateKeyPath);
    if (!fs.existsSync(keyDir)) {
      fs.mkdirSync(keyDir, { recursive: true, mode: 0o700 });
    }

    fs.writeFileSync(
      privateKeyPath,
      privateKey.export({ type: 'pkcs8', format: 'pem' }),
      { mode: 0o600 }
    );
    console.log('Key pair generated');
  }

  // Some platforms ignore mode on file creation, and older builds wrote the
  // key with looser permissions; enforce explicitly.
  try { fs.chmodSync(privateKeyPath, 0o600); } catch { /* best effort */ }

  const privateKey = crypto.createPrivateKey(fs.readFileSync(privateKeyPath, 'utf-8'));
  const publicKey = crypto.createPublicKey(privateKey);

  if (!publicFileMatches(publicKeyPath, publicKey)) {
    const existed = fs.existsSync(publicKeyPath);
    try {
      fs.mkdirSync(path.dirname(publicKeyPath), { recursive: true });
      fs.writeFileSync(publicKeyPath, exportPublicPem(publicKey), { mode: 0o644 });
      try { fs.chmodSync(publicKeyPath, 0o644); } catch { /* best effort */ }
      if (existed) {
        console.warn(
          `JWT public key at ${publicKeyPath} did not match the signing key and was rewritten from the private key.`
        );
      }
    } catch (error) {
      console.warn(
        `Could not write JWT public key to ${publicKeyPath}: ${(error as Error).message}. ` +
        'The server derives the public key from the private key, so verification is unaffected.'
      );
    }
  }

  cached = { privateKey, publicKey };
  return cached;
}

export function getSigningPublicKey(): crypto.KeyObject {
  return loadSigningKeyPair().publicKey;
}

// Test hook.
export function _resetSigningKeyCache(): void {
  cached = null;
}
