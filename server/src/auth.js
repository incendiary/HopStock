/**
 * Optional shared-token authentication.
 *
 * Inert unless HOPSTOCK_TOKEN is set (read per request). When set, everything
 * under /api and /uploads needs `Authorization: Bearer <token>` or the
 * `hopstock_token` HttpOnly cookie, except the routes mounted before
 * requireAuth in app.js (health, login, logout, status). The token is never
 * logged or returned. Wrong tokens are limited per client.
 */

import { Router } from 'express';
import { createHash, timingSafeEqual } from 'crypto';

const COOKIE = 'hopstock_token';
const COOKIE_MAX_AGE_S = 30 * 24 * 60 * 60;

const digest = (s) => createHash('sha256').update(s).digest();
// Hashing first gives equal-length buffers, so timingSafeEqual never throws or exits early
const safeEqual = (a, b) => timingSafeEqual(digest(a), digest(b));

function cookieValue(req) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === COOKIE) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

// Wrong tokens per client, so that guessing through a header or cookie is limited.
// Distinct values are counted: a stale cookie sent with every request is one guess.
const MAX_WRONG = 10;
const WRONG_WINDOW_MS = 15 * 60 * 1000;
const failures = new Map();

/** Milliseconds left on this client's block, or 0 */
function blockedFor(req) {
  const entry = failures.get(req.ip);
  return entry && entry.wrong.size >= MAX_WRONG ? Math.max(0, entry.resetAt - Date.now()) : 0;
}

function tooMany(res, ms) {
  res.set('Retry-After', String(Math.ceil(ms / 1000)));
  return res.status(429).json({ error: 'Too many requests' });
}

/** 'ok', 'denied' or 'blocked' */
function checkAuth(req) {
  const token = process.env.HOPSTOCK_TOKEN;
  if (!token) return 'ok';
  const header = req.headers.authorization ?? '';
  const bearer = /^Bearer (.+)$/i.exec(header)?.[1] ?? null;
  const supplied = [bearer, cookieValue(req)].filter((v) => v !== null);
  if (supplied.length === 0) return 'denied';

  const now = Date.now();
  let entry = failures.get(req.ip);
  if (!entry || entry.resetAt <= now) entry = { wrong: new Set(), resetAt: now + WRONG_WINDOW_MS };
  // Refuse even the right token once over the limit, or guessing could carry on
  if (entry.wrong.size >= MAX_WRONG) return 'blocked';

  // Evaluate all so timing does not depend on which credential was supplied
  if (supplied.map((v) => safeEqual(v, token)).includes(true)) return 'ok';
  for (const v of supplied) entry.wrong.add(digest(v).toString('base64'));
  failures.set(req.ip, entry);
  return 'denied';
}

export function requireAuth(req, res, next) {
  const result = checkAuth(req);
  if (result === 'ok') return next();
  if (result === 'blocked') return tooMany(res, blockedFor(req));
  res.status(401).json({ error: 'Authentication required' });
}

const LOOPBACK_HOST = /^(localhost|([a-z0-9-]+\.)+localhost|127(\.\d{1,3}){3}|\[::1\])(:\d+)?$/i;

/**
 * Without a token, answer only to loopback names. A web page can point its own domain at
 * 127.0.0.1 (DNS rebinding), and its requests then carry that domain in the Host header.
 */
export function loopbackHost(req, res, next) {
  if (process.env.HOPSTOCK_TOKEN || LOOPBACK_HOST.test(req.headers.host ?? '')) return next();
  res.status(403).json({ error: 'Set HOPSTOCK_TOKEN to use HopStock under this host name' });
}

/** Refuse writes that a browser says came from another web page. Scripts send no such header. */
export function sameOrigin(req, res, next) {
  const site = req.get('sec-fetch-site');
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !site) return next();
  if (site === 'same-origin' || site === 'none') return next();
  res.status(403).json({ error: 'Cross-site request refused' });
}

/**
 * Fixed-window counter keyed by req.ip.
 * ponytail: in-memory, single process, resets on restart; use a shared store if scaled out.
 */
export function rateLimit(max, windowMs) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    let entry = hits.get(req.ip);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(req.ip, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      return tooMany(res, entry.resetAt - now);
    }
    next();
  };
}

function setCookie(req, res, value, maxAge) {
  const secure = req.secure || req.get('x-forwarded-proto') === 'https';
  res.append(
    'Set-Cookie',
    `${COOKIE}=${encodeURIComponent(value)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`,
  );
}

export const authRouter = Router();

authRouter.post('/login', rateLimit(10, 15 * 60 * 1000), (req, res) => {
  const token = process.env.HOPSTOCK_TOKEN;
  if (!token) return res.json({ ok: true });
  // A cookie set now would be refused on every request
  if (blockedFor(req)) return tooMany(res, blockedFor(req));
  const supplied = req.body?.token;
  if (typeof supplied !== 'string' || !safeEqual(supplied, token)) {
    return res.status(401).json({ error: 'Invalid token' });
  }
  setCookie(req, res, token, COOKIE_MAX_AGE_S);
  res.json({ ok: true });
});

authRouter.post('/logout', (req, res) => {
  setCookie(req, res, '', 0);
  res.json({ ok: true });
});

authRouter.get('/status', (req, res) => {
  const required = !!process.env.HOPSTOCK_TOKEN;
  const authenticated = checkAuth(req) === 'ok';
  if (required && blockedFor(req)) return tooMany(res, blockedFor(req));
  res.json({ required, authenticated });
});
