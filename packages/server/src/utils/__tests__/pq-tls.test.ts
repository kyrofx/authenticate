import { describe, it, expect, afterEach } from 'vitest';
import tls from 'tls';
import {
  HYBRID_GROUP,
  applyOutboundKeyExchange,
  describeKeyExchange,
  isHybridKeyExchangeSupported,
  keyExchangeGroups,
} from '../pq-tls.js';

describe('hybrid post-quantum key exchange', () => {
  const original = tls.DEFAULT_ECDH_CURVE;
  afterEach(() => {
    tls.DEFAULT_ECDH_CURVE = original;
  });

  it('puts the hybrid group first and keeps a classical fallback', () => {
    expect(keyExchangeGroups('prefer-pq', true)).toBe('X25519MLKEM768:X25519:P-256:P-384');
    expect(keyExchangeGroups('require-pq', true)).toBe('X25519MLKEM768');
  });

  it('leaves the defaults alone when asked to, or when unsupported', () => {
    expect(keyExchangeGroups('default', true)).toBeUndefined();
    expect(keyExchangeGroups('prefer-pq', false)).toBeUndefined();
  });

  it('builds a group list the runtime accepts', () => {
    if (!isHybridKeyExchangeSupported()) return;
    for (const mode of ['prefer-pq', 'require-pq'] as const) {
      expect(() => tls.createSecureContext({ ecdhCurve: keyExchangeGroups(mode, true) })).not.toThrow();
    }
  });

  it('applies the preference to outbound TLS', () => {
    const status = applyOutboundKeyExchange('prefer-pq');
    if (status.supported) {
      expect(tls.DEFAULT_ECDH_CURVE.split(':')[0]).toBe(HYBRID_GROUP);
      expect(describeKeyExchange(status)).toContain('preferred');
    } else {
      expect(tls.DEFAULT_ECDH_CURVE).toBe(original);
      expect(describeKeyExchange(status)).toContain('not available');
    }
  });

  it('does not touch the defaults in default mode', () => {
    applyOutboundKeyExchange('default');
    expect(tls.DEFAULT_ECDH_CURVE).toBe(original);
  });
});
