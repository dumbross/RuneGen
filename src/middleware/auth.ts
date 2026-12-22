import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  getOrCreateAuthenticatedVisitor,
  touchVisitor,
  type VisitorIdentity,
} from '../db/universeStore.ts';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return process.env['VISITOR_TOKEN_SECRET'] || EPHEMERAL_FALLBACK_SECRET;
}

export function issueVisitorToken(visitorId: string): string {
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(visitorId)
    .digest('base64url');
  return `vis.${visitorId}.${sig}`;
}

export function verifyVisitorToken(token: string): string | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'vis') return null;
  const visitorId = parts[1];
  const providedSig = parts[2];
  if (!visitorId || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(visitorId)
    .digest('base64url');

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  return visitorId;
}

export interface VisitorRequest extends Request {
  visitor?: VisitorIdentity;
}

/**
 * Resolves either an authenticated Firebase Google user (via Bearer ID token)
 * or an anonymous participant (via server-signed X-Visitor-Token).
 * Never requires login to explore or participate.
 */
export const resolveVisitor = async (
  req: VisitorRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const idToken = authHeader.slice('Bearer '.length).trim();
      if (idToken) {
        try {
          const decoded = await adminAuth.verifyIdToken(idToken);
          const displayAlias =
            typeof decoded.name === 'string' && decoded.name.trim()
              ? decoded.name.trim().slice(0, 32)
              : typeof decoded.email === 'string'
                ? decoded.email.split('@')[0].slice(0, 24)
                : 'Traveler';
          req.visitor = await getOrCreateAuthenticatedVisitor(
            decoded.uid,
            decoded.email ?? '',
            displayAlias
          );
          next();
          return;
        } catch (err) {
          console.error('Firebase ID token verification failed:', err);
          res.status(401).json({ error: 'Unauthorized: Invalid sign-in token' });
          return;
        }
      }
    }

    const rawVisitorToken = req.headers['x-visitor-token'];
    if (typeof rawVisitorToken === 'string' && rawVisitorToken.trim()) {
      const verifiedId = verifyVisitorToken(rawVisitorToken.trim());
      if (verifiedId) {
        const existing = await touchVisitor(verifiedId);
        if (existing) {
          req.visitor = existing;
          next();
          return;
        }
      }
    }

    next();
  } catch (err) {
    console.error('Visitor resolution error:', err);
    res.status(500).json({ error: 'Failed to resolve visitor session' });
  }
};

export const requireVisitor = (
  req: VisitorRequest,
  res: Response,
  next: NextFunction
): void => {
  if (!req.visitor) {
    res
      .status(401)
      .json({ error: 'Visitor session required. Please reload or sign in.' });
    return;
  }
  next();
};

export const requireAuthenticated = (
  req: VisitorRequest,
  res: Response,
  next: NextFunction
): void => {
  if (!req.visitor || req.visitor.kind !== 'authenticated') {
    res.status(401).json({ error: 'Google sign-in required for this action.' });
    return;
  }
  next();
};

// Lightweight per-visitor / per-IP token-bucket rate limiter to stop automated spam
interface RateBucket {
  tokens: number;
  lastRefill: number;
}

const writeBuckets = new Map<string, RateBucket>();
const MAX_TOKENS = 40;
const REFILL_PER_MS = 40 / 60_000; // 40 write operations per minute sustained

export const rateLimitWrites = (
  req: VisitorRequest,
  res: Response,
  next: NextFunction
): void => {
  const key = req.visitor?.id ?? req.ip ?? 'unknown';
  const now = Date.now();
  const bucket = writeBuckets.get(key) ?? {
    tokens: MAX_TOKENS,
    lastRefill: now,
  };

  const elapsed = Math.max(0, now - bucket.lastRefill);
  bucket.tokens = Math.min(MAX_TOKENS, bucket.tokens + elapsed * REFILL_PER_MS);
  bucket.lastRefill = now;

  if (bucket.tokens < 1) {
    writeBuckets.set(key, bucket);
    res.status(429).json({
      error: 'Too many changes in a short period. Pause a moment and try again.',
    });
    return;
  }

  bucket.tokens -= 1;
  writeBuckets.set(key, bucket);

  // Periodically prune stale buckets to keep memory bounded
  if (writeBuckets.size > 2000) {
    for (const [k, b] of writeBuckets.entries()) {
      if (now - b.lastRefill > 300_000) writeBuckets.delete(k);
    }
  }

  next();
};
