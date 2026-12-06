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
    // 3072 bits (~128-bit classical security). Existing 2048-bit keys keep
    // working; this only applies to keys generated from now on.
    const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 3072 });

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

// ---------------------------------------------------------------------------
// Post-quantum signing key
//
// RSA signatures can be forged by a large enough quantum computer. ML-DSA-65
// (FIPS 204, NIST security category 3) is published in the JWKS alongside
// the RSA key so relying parties can move to it without a flag day: RS256
// stays the default, ML-DSA-65 is opt-in per client (ID tokens) and per
// deployment (access tokens).

export const PQ_SIGNING_ALG = 'ML-DSA-65';

let pqCached: SigningKeyPair | null | undefined;

function generateMlDsaPrivateKey(): crypto.KeyObject {
  // Not in the @types/node release this project builds against.
  const generate = crypto.generateKeyPairSync as unknown as (
    type: string
  ) => { privateKey: crypto.KeyObject };
  return generate('ml-dsa-65').privateKey;
}

function pqPrivateKeyPath(): string {
  if (config.JWT_PQ_PRIVATE_KEY_PATH) return config.resolvePath(config.JWT_PQ_PRIVATE_KEY_PATH);
  return path.join(
    path.dirname(config.resolvePath(config.JWT_PRIVATE_KEY_PATH)),
    'private-ml-dsa-65.pem'
  );
}

// The ML-DSA-65 key pair, or null when the runtime has no ML-DSA support
// (Node.js older than 24.7 / OpenSSL older than 3.5).
export function loadPqSigningKeyPair(): SigningKeyPair | null {
  if (pqCached !== undefined) return pqCached;

  const keyPath = pqPrivateKeyPath();

  if (!fs.existsSync(keyPath)) {
    let generated: crypto.KeyObject;
    try {
      generated = generateMlDsaPrivateKey();
    } catch {
      console.warn(
        'ML-DSA-65 is not available in this Node.js runtime (24.7 or later is required). ' +
        'Tokens will be signed with RS256 only.'
      );
      pqCached = null;
      return pqCached;
    }
    // A key that cannot be stored would change on every restart and break
    // verification of tokens already issued, so a write failure is fatal.
    fs.mkdirSync(path.dirname(keyPath), { recursive: true, mode: 0o700 });
    fs.writeFileSync(
      keyPath,
      generated.export({ type: 'pkcs8', format: 'pem' }),
      { mode: 0o600 }
    );
    console.log('Generated ML-DSA-65 signing key');
  }

  try { fs.chmodSync(keyPath, 0o600); } catch { /* best effort */ }

  let privateKey: crypto.KeyObject;
  try {
    privateKey = crypto.createPrivateKey(fs.readFileSync(keyPath, 'utf-8'));
  } catch (error) {
    // A key exists but cannot be used. Tokens may already have been signed
    // with it, so do not carry on as if it were never there.
    throw new Error(
      `Could not load the ML-DSA-65 signing key at ${keyPath}: ${(error as Error).message}. ` +
      'ML-DSA needs Node.js 24.7 or later.'
    );
  }
  if ((privateKey.asymmetricKeyType as string) !== 'ml-dsa-65') {
    throw new Error(`${keyPath} is not an ML-DSA-65 private key`);
  }

  pqCached = { privateKey, publicKey: crypto.createPublicKey(privateKey) };
  return pqCached;
}

export function getPqSigningPublicKey(): crypto.KeyObject | null {
  return loadPqSigningKeyPair()?.publicKey ?? null;
}

// Test hook.
export function _resetSigningKeyCache(): void {
  cached = null;
  pqCached = undefined;
}
