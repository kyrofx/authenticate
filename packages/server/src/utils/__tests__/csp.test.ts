import { describe, it, expect } from 'vitest';
import type { Response } from 'express';
import { addFormActionSource, formActionSourceFor } from '../csp.js';

describe('formActionSourceFor', () => {
  it('allows the scheme of a native app redirect URI', () => {
    expect(formActionSourceFor('dog.kyro.panoptes://oauth/callback')).toBe('dog.kyro.panoptes:');
    expect(formActionSourceFor('com.Example.App:/cb')).toBe('com.example.app:');
  });

  it('allows the origin of a loopback http redirect URI', () => {
    expect(formActionSourceFor('http://127.0.0.1:49152/callback')).toBe('http://127.0.0.1:49152');
  });

  it('adds nothing for https, which the policy already allows', () => {
    expect(formActionSourceFor('https://rp.example/cb')).toBeNull();
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,hi',
    'file:///etc/passwd',
    'not a uri',
    '',
  ])('rejects %s', (uri) => {
    expect(formActionSourceFor(uri)).toBeNull();
  });

  it('rejects non-strings', () => {
    expect(formActionSourceFor(undefined)).toBeNull();
    expect(formActionSourceFor(['dog.kyro.panoptes://cb'])).toBeNull();
  });
});

describe('addFormActionSource', () => {
  function fakeResponse(header?: string) {
    const headers: Record<string, string> = {};
    if (header !== undefined) headers['content-security-policy'] = header;
    return {
      getHeader: (name: string) => headers[name.toLowerCase()],
      setHeader: (name: string, value: string) => {
        headers[name.toLowerCase()] = value;
      },
      headers,
    };
  }

  it('appends the source to form-action only', () => {
    const res = fakeResponse("default-src 'self';form-action 'self' https:;img-src 'self' https:");
    addFormActionSource(res as unknown as Response, 'dog.kyro.panoptes:');
    expect(res.headers['content-security-policy']).toBe(
      "default-src 'self';form-action 'self' https: dog.kyro.panoptes:;img-src 'self' https:"
    );
  });

  it('leaves a response without a CSP header alone', () => {
    const res = fakeResponse();
    addFormActionSource(res as unknown as Response, 'dog.kyro.panoptes:');
    expect(res.headers['content-security-policy']).toBeUndefined();
  });

  it('leaves a policy without form-action alone', () => {
    const res = fakeResponse("default-src 'self'");
    addFormActionSource(res as unknown as Response, 'dog.kyro.panoptes:');
    expect(res.headers['content-security-policy']).toBe("default-src 'self'");
  });
});
