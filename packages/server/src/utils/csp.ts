import type { Response } from 'express';

// Browsers check CSP form-action against every redirect that follows a form
// submission. After the login or consent form is posted, the provider
// redirects to the client's redirect_uri. "'self' https:" does not cover a
// native app's custom scheme (dog.example.app://callback) or a loopback
// http:// URI, so the browser stops at that last redirect and the app never
// receives the authorization code.

const BLOCKED_SCHEMES = new Set(['javascript:', 'data:', 'blob:', 'file:', 'filesystem:', 'about:']);

/**
 * The form-action source needed to let the browser follow a redirect to
 * `redirectUri`, or null if "'self' https:" already covers it or it is not a
 * URI we would ever allow. Pass only a redirect_uri the provider has already
 * matched against the client's registered redirect URIs.
 */
export function formActionSourceFor(redirectUri: unknown): string | null {
  if (typeof redirectUri !== 'string') return null;
  let url: URL;
  try {
    url = new URL(redirectUri);
  } catch {
    return null;
  }
  const scheme = url.protocol.toLowerCase();
  if (scheme === 'https:') return null;
  if (scheme === 'http:') return url.origin;
  if (BLOCKED_SCHEMES.has(scheme) || !/^[a-z][a-z0-9+.-]*:$/.test(scheme)) return null;
  return scheme;
}

/** Adds `source` to the form-action directive of the CSP header already set on `res`. */
export function addFormActionSource(res: Response, source: string): void {
  const header = res.getHeader('Content-Security-Policy');
  if (typeof header !== 'string') return;
  const updated = header.replace(
    /(^|;)(\s*form-action)([^;]*)/i,
    (_match, separator: string, name: string, sources: string) => `${separator}${name}${sources} ${source}`
  );
  res.setHeader('Content-Security-Policy', updated);
}
