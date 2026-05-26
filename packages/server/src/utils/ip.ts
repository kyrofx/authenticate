// Private/loopback host detection used by the SSRF guards on client
// jwks_uri / backchannel_logout_uri (admin schema) and the runtime
// httpOptions hook in oidc-provider.
//
// The earlier ad-hoc string-prefix implementation missed two encodings:
//   - IPv4-mapped IPv6 (`::ffff:169.254.169.254`, normalized by WHATWG URL
//     to `::ffff:a9fe:a9fe`) — the recursion previously fed the hex pair
//     back into the IPv4 dotted-quad regex, which never matched.
//   - Compact 6to4 forms with a collapsed zero second hextet
//     (`[2002:7f00::1]` encodes 127.0.0.0) — `''.parseInt(16)` yielded NaN
//     and the embedded-v4 decode was skipped.
//
// This version expands the address into 8 hextets first, then decodes
// IPv4-mapped (::ffff:0:0/96) and 6to4 (2002::/16) explicitly.

function expandIPv6(input: string): number[] | null {
  const v6 = input.replace(/^\[|\]$/g, '').toLowerCase().split('%')[0];
  if (!v6.includes(':')) return null;

  // Trailing IPv4 in dotted-quad form (RFC 4291 §2.2-3): `::ffff:1.2.3.4`.
  let trailing: number[] | null = null;
  const dotIdx = v6.indexOf('.');
  let head = v6;
  if (dotIdx !== -1) {
    const lastColon = v6.lastIndexOf(':', dotIdx);
    if (lastColon === -1) return null;
    const v4 = v6.slice(lastColon + 1);
    const m = v4.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (!m) return null;
    const octets = m.slice(1).map((n) => Number.parseInt(n, 10));
    if (octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return null;
    trailing = [(octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]];
    head = v6.slice(0, lastColon);
  }

  const targetLen = trailing ? 6 : 8;

  let hextets: number[];
  if (head.includes('::')) {
    const parts = head.split('::');
    if (parts.length !== 2) return null;
    const left = parts[0] ? parts[0].split(':') : [];
    const right = parts[1] ? parts[1].split(':') : [];
    if (left.length + right.length > targetLen) return null;
    const fill = new Array(targetLen - left.length - right.length).fill('0');
    hextets = [...left, ...fill, ...right].map((h) => Number.parseInt(h, 16));
  } else {
    const parts = head ? head.split(':') : [];
    if (parts.length !== targetLen) return null;
    hextets = parts.map((h) => Number.parseInt(h, 16));
  }

  if (hextets.some((n) => Number.isNaN(n) || n < 0 || n > 0xffff)) return null;
  const full = trailing ? [...hextets, ...trailing] : hextets;
  return full.length === 8 ? full : null;
}

function ipv4FromOctets(o0: number, o1: number, o2: number, o3: number): string {
  return `${o0 & 0xff}.${o1 & 0xff}.${o2 & 0xff}.${o3 & 0xff}`;
}

function isPrivateIPv4(a: number, b: number): boolean {
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 0) return true;
  if (a >= 224) return true;
  return false;
}

export function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h === 'ip6-localhost' || h === 'ip6-loopback') return true;

  // IPv4 dotted-quad.
  const v4 = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const o = v4.slice(1).map((n) => Number.parseInt(n, 10));
    if (o.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
    return isPrivateIPv4(o[0], o[1]);
  }

  if (!h.includes(':')) return false;

  const hextets = expandIPv6(h);
  if (!hextets) {
    // Malformed IPv6 — block conservatively so a parser-difference smuggle
    // doesn't reach the network layer.
    return true;
  }

  // ::, ::1
  const isAllZero = hextets.every((x) => x === 0);
  if (isAllZero) return true;
  if (hextets.slice(0, 7).every((x) => x === 0) && hextets[7] === 1) return true;

  // Unique local fc00::/7 (RFC 4193)
  if ((hextets[0] & 0xfe00) === 0xfc00) return true;
  // Link-local fe80::/10
  if ((hextets[0] & 0xffc0) === 0xfe80) return true;

  // IPv4-mapped ::ffff:0:0/96 (RFC 4291 §2.5.5.2). Hextets 0-4 are zero,
  // hextet 5 is 0xffff, hextets 6-7 carry the v4 address.
  if (
    hextets[0] === 0 && hextets[1] === 0 && hextets[2] === 0 &&
    hextets[3] === 0 && hextets[4] === 0 && hextets[5] === 0xffff
  ) {
    const dotted = ipv4FromOctets(hextets[6] >> 8, hextets[6], hextets[7] >> 8, hextets[7]);
    return isPrivateOrLoopbackHost(dotted);
  }

  // IPv4-compatible ::a.b.c.d/96 (deprecated by RFC 4291 but still
  // routable on some stacks). Hextets 0-5 are zero, last two are the v4.
  if (hextets.slice(0, 6).every((x) => x === 0) && (hextets[6] !== 0 || hextets[7] !== 0)) {
    const dotted = ipv4FromOctets(hextets[6] >> 8, hextets[6], hextets[7] >> 8, hextets[7]);
    return isPrivateOrLoopbackHost(dotted);
  }

  // 6to4 prefix 2002::/16 — hextets[1..2] encode the v4 address.
  if (hextets[0] === 0x2002) {
    const dotted = ipv4FromOctets(hextets[1] >> 8, hextets[1], hextets[2] >> 8, hextets[2]);
    return isPrivateOrLoopbackHost(dotted);
  }

  // Teredo 2001::/32 — hextets[4..5] are the (XOR-obfuscated) server's v4,
  // hextets[6..7] are the (XOR-obfuscated) client's v4. The XOR mask is
  // 0xffff per hextet; decode and recurse.
  if (hextets[0] === 0x2001 && hextets[1] === 0) {
    const clientHi = hextets[6] ^ 0xffff;
    const clientLo = hextets[7] ^ 0xffff;
    const dotted = ipv4FromOctets(clientHi >> 8, clientHi, clientLo >> 8, clientLo);
    return isPrivateOrLoopbackHost(dotted);
  }

  return false;
}

export function isSafeExternalHttpsUrl(value: string): boolean {
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:') return false;
  if (u.username || u.password) return false;
  if (!u.hostname) return false;
  if (isPrivateOrLoopbackHost(u.hostname)) return false;
  return true;
}
