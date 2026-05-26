import { describe, it, expect } from 'vitest';
import { isPrivateOrLoopbackHost, isSafeExternalHttpsUrl } from '../ip.js';

describe('isPrivateOrLoopbackHost', () => {
  it.each([
    'localhost',
    '127.0.0.1',
    '10.0.0.1',
    '172.16.0.1',
    '172.31.0.1',
    '192.168.0.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '::1',
    '::',
    'fc00::1',
    'fd00::1',
    'fe80::1',
    // IPv4-mapped IPv6 — the previous regex-prefix guard recursed with a hex
    // pair and missed these.
    '[::ffff:169.254.169.254]',
    '[::ffff:a9fe:a9fe]',
    '[::ffff:127.0.0.1]',
    '[::ffff:10.0.0.1]',
    '[0:0:0:0:0:ffff:a9fe:a9fe]',
    // IPv4-compatible IPv6 (deprecated but still routable on some stacks).
    '[::a9fe:a9fe]',
    // 6to4 — both decompressed and forms where the second hextet collapses
    // to empty under `::` (previous guard skipped these via NaN).
    '[2002:a9fe:fefe::1]',
    '[2002:7f00:1::1]',
    '[2002:7f00::1]',
    '[2002:a9fe::1]',
  ])('blocks %s', (host) => {
    expect(isPrivateOrLoopbackHost(host)).toBe(true);
  });

  it.each([
    '8.8.8.8',
    '1.1.1.1',
    'example.com',
    '[2001:4860:4860::8888]',
    '[2606:4700:4700::1111]',
  ])('allows %s', (host) => {
    expect(isPrivateOrLoopbackHost(host)).toBe(false);
  });

  it('blocks malformed IPv6 conservatively', () => {
    expect(isPrivateOrLoopbackHost('[2002:::1]')).toBe(true);
    expect(isPrivateOrLoopbackHost('[gggg::1]')).toBe(true);
  });
});

describe('isSafeExternalHttpsUrl', () => {
  it('rejects non-HTTPS', () => {
    expect(isSafeExternalHttpsUrl('http://example.com/')).toBe(false);
    expect(isSafeExternalHttpsUrl('ftp://example.com/')).toBe(false);
  });

  it('rejects userinfo', () => {
    expect(isSafeExternalHttpsUrl('https://user:pass@example.com/')).toBe(false);
  });

  it('rejects private/loopback hosts', () => {
    expect(isSafeExternalHttpsUrl('https://127.0.0.1/')).toBe(false);
    expect(isSafeExternalHttpsUrl('https://[::ffff:169.254.169.254]/')).toBe(false);
    expect(isSafeExternalHttpsUrl('https://[2002:7f00::1]/')).toBe(false);
  });

  it('allows ordinary public HTTPS', () => {
    expect(isSafeExternalHttpsUrl('https://example.com/path')).toBe(true);
    expect(isSafeExternalHttpsUrl('https://[2001:4860:4860::8888]/')).toBe(true);
  });
});
