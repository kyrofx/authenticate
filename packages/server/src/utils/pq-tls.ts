import tls from 'tls';

// Hybrid post-quantum key exchange for TLS 1.3.
//
// X25519MLKEM768 combines classical X25519 with ML-KEM-768 (FIPS 203): the
// session key is safe unless both are broken, which protects traffic that is
// recorded today against decryption by a future quantum computer.
//
// It needs OpenSSL 3.5 or later (Node.js 24+). Where it is available it is
// already among OpenSSL's defaults; the list below makes the preference
// explicit rather than leaving it to the library's defaults.

export const HYBRID_GROUP = 'X25519MLKEM768';

// Classical groups kept as a fallback for peers without ML-KEM.
const CLASSICAL_GROUPS = ['X25519', 'P-256', 'P-384'];

export type KeyExchangeMode = 'prefer-pq' | 'require-pq' | 'default';

export function isHybridKeyExchangeSupported(): boolean {
  try {
    tls.createSecureContext({ ecdhCurve: HYBRID_GROUP });
    return true;
  } catch {
    return false;
  }
}

// The TLS group list for a mode, or undefined to leave OpenSSL's defaults.
//   prefer-pq   hybrid first, classical groups as fallback
//   require-pq  hybrid only: handshakes with peers that lack it fail
//   default     no change
export function keyExchangeGroups(mode: KeyExchangeMode, supported = isHybridKeyExchangeSupported()): string | undefined {
  if (mode === 'default' || !supported) return undefined;
  if (mode === 'require-pq') return HYBRID_GROUP;
  return [HYBRID_GROUP, ...CLASSICAL_GROUPS].join(':');
}

export interface KeyExchangeStatus {
  mode: KeyExchangeMode;
  supported: boolean;
  // Group list applied to outbound TLS; undefined when left at the default.
  groups: string | undefined;
}

// Apply the mode to every outbound TLS connection this process makes
// (fetch, the OIDC provider's requests, SMTP). Must run before the first
// connection: sockets opened earlier, and pooled ones, keep their settings.
export function applyOutboundKeyExchange(mode: KeyExchangeMode): KeyExchangeStatus {
  const supported = isHybridKeyExchangeSupported();
  if (mode === 'require-pq' && !supported) {
    throw new Error(
      `TLS_KEY_EXCHANGE=require-pq needs ${HYBRID_GROUP}, which this Node.js runtime does not provide. ` +
      'Use Node.js 24 or later, or set TLS_KEY_EXCHANGE=prefer-pq.'
    );
  }
  const groups = keyExchangeGroups(mode, supported);
  if (groups) tls.DEFAULT_ECDH_CURVE = groups;
  return { mode, supported, groups };
}

export function describeKeyExchange(status: KeyExchangeStatus): string {
  if (status.mode === 'default') return 'TLS key exchange: runtime defaults (TLS_KEY_EXCHANGE=default).';
  if (!status.supported) {
    return `TLS key exchange: ${HYBRID_GROUP} is not available in this Node.js runtime (24 or later is required); using classical key exchange.`;
  }
  return status.mode === 'require-pq'
    ? `TLS key exchange: ${HYBRID_GROUP} required. Connections to peers without it will fail.`
    : `TLS key exchange: hybrid post-quantum ${HYBRID_GROUP} preferred, classical fallback allowed.`;
}
