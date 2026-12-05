import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import { setupTestDb, teardownTestDb } from '../../__tests__/helpers.js';
import { createInteractionRoutes } from '../interaction.routes.js';
import { createClient } from '../../services/client.service.js';

// The policy helmet sets in production (index.ts), reduced to what matters here.
const POLICY = "default-src 'self';form-action 'self' https:;frame-ancestors 'none'";

describe('form-action on interaction pages', () => {
  let server: Server;
  let base: string;
  let viewsDir: string;
  let clientId = '';
  let redirectUri = '';

  beforeAll(async () => {
    viewsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-test-views-'));
    for (const view of ['login', 'consent', 'error']) {
      fs.writeFileSync(path.join(viewsDir, `${view}.ejs`), '');
    }

    const provider = {
      interactionDetails: async (req: express.Request) => {
        if (req.params.uid === 'expired') {
          throw Object.assign(new Error('interaction session not found'), { name: 'SessionNotFound' });
        }
        return {
          uid: req.params.uid,
          params: { client_id: clientId, redirect_uri: redirectUri },
          prompt: { name: 'login', details: {} },
        };
      },
    };

    const app = express();
    app.set('views', viewsDir);
    app.set('view engine', 'ejs');
    app.engine('ejs', (_file: string, _options: object, cb: (err: Error | null, html?: string) => void) => cb(null, ''));
    app.use((_req, res, next) => {
      res.setHeader('Content-Security-Policy', POLICY);
      next();
    });
    app.use('/interaction', createInteractionRoutes(provider as never));

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(viewsDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    setupTestDb();
  });

  afterEach(() => {
    teardownTestDb();
  });

  async function policyFor(uri: string, uid = 'uid-1'): Promise<string | null> {
    redirectUri = uri;
    clientId = createClient({ name: 'App', redirectUris: [uri] }).client.client_id;
    const res = await fetch(`${base}/interaction/${uid}`, { redirect: 'manual' });
    await res.text();
    return res.headers.get('content-security-policy');
  }

  it('lets the login page redirect to a native app scheme', async () => {
    expect(await policyFor('dog.kyro.panoptes://oauth/callback')).toBe(
      "default-src 'self';form-action 'self' https: dog.kyro.panoptes:;frame-ancestors 'none'"
    );
  });

  it('keeps the policy unchanged for https redirect URIs', async () => {
    expect(await policyFor('https://rp.example/cb')).toBe(POLICY);
  });

  it('keeps the policy unchanged when the interaction has expired', async () => {
    expect(await policyFor('dog.kyro.panoptes://oauth/callback', 'expired')).toBe(POLICY);
  });
});
