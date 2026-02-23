import type { Request } from 'express';

export function getClientIp(req: Request): string | null {
  return req.ip || req.socket.remoteAddress || null;
}

export function getUserAgent(req: Request): string | null {
  return req.headers['user-agent'] || null;
}
