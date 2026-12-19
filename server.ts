import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import type {NextFunction, Request, Response} from 'express';
import PocketBase, {BaseAuthStore} from 'pocketbase';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const DEFAULT_PB_URL = 'https://pb-portal.bructa.de';
const PIN_REGEX = /^\d{6}$/;
const MAX_PIN_ATTEMPTS = 3;
const LOCKOUT_MS = 15 * 60 * 1000;
const GATE_TOKEN_TTL_MS = 8 * 60 * 60 * 1000;

function resolvePocketBaseUrl(): string {
  const raw = (process.env.POCKETBASE_URL || process.env.VITE_POCKETBASE_URL || DEFAULT_PB_URL).trim();
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_PB_URL;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return DEFAULT_PB_URL;
  }
}

const POCKETBASE_URL = resolvePocketBaseUrl();
const GATE_SIGNING_SECRET =
  process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 16
    ? process.env.ADMIN_SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

interface ClaimedPin {
  salt: string;
  hash: string;
  claimedBy: string;
}

interface AttemptRecord {
  count: number;
  lockedUntil: number | null;
}

let claimedPin: ClaimedPin | null = null;
const pinAttempts = new Map<string, AttemptRecord>();

function getEnvPin(): string {
  const value = (process.env.ADMIN_PIN || '').trim();
  return PIN_REGEX.test(value) ? value : '';
}

function hashPin(pin: string, salt: string): Buffer {
  return crypto.scryptSync(pin, salt, 64);
}

function timingSafeCompareStrings(a: string, b: string): boolean {
  const bufA = crypto.createHash('sha256').update(a).digest();
  const bufB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyPinValue(pin: string): boolean {
  const envPin = getEnvPin();
  if (envPin) {
    return timingSafeCompareStrings(pin, envPin);
  }
  if (!claimedPin) {
    return false;
  }
  const derived = hashPin(pin, claimedPin.salt);
  const expected = Buffer.from(claimedPin.hash, 'hex');
  if (derived.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expected);
}

function signGateToken(userId: string): {token: string; expiresAt: number} {
  const expiresAt = Date.now() + GATE_TOKEN_TTL_MS;
  const payload = Buffer.from(JSON.stringify({sub: userId, exp: expiresAt})).toString('base64url');
  const sig = crypto.createHmac('sha256', GATE_SIGNING_SECRET).update(payload).digest('base64url');
  return {token: `${payload}.${sig}`, expiresAt};
}

function getAttemptKey(userId: string, req: Request): string {
  const ip = req.ip || 'unknown';
  return `${userId}:${ip}`;
}

function getAttemptState(key: string): AttemptRecord {
  const now = Date.now();
  const current = pinAttempts.get(key);
  if (!current) {
    return {count: 0, lockedUntil: null};
  }
  if (current.lockedUntil && current.lockedUntil <= now) {
    pinAttempts.delete(key);
    return {count: 0, lockedUntil: null};
  }
  return current;
}

interface VerifiedAdmin {
  id: string;
  email: string;
  collection: '_superusers' | 'users';
}

async function verifyPocketBaseAdmin(req: Request): Promise<VerifiedAdmin | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token || token.length > 4096) {
    return null;
  }

  const rawCollection = req.headers['x-pb-auth-collection'];
  const preferred: Array<'_superusers' | 'users'> =
    rawCollection === '_superusers' ? ['_superusers', 'users'] : ['users', '_superusers'];

  for (const collection of preferred) {
    const client = new PocketBase(POCKETBASE_URL, new BaseAuthStore());
    client.autoCancellation(false);
    client.authStore.save(token, null);
    try {
      const refreshed = await client.collection(collection).authRefresh();
      const record = refreshed.record as Record<string, unknown>;
      const id = typeof record.id === 'string' ? record.id : '';
      const email = typeof record.email === 'string' ? record.email : '';
      if (!id) continue;

      if (collection === '_superusers') {
        return {id, email, collection};
      }
      if (collection === 'users' && record.role === 'admin') {
        return {id, email, collection};
      }
      return null;
    } catch {
      // Try next allowed collection if token belongs to the other auth type
    }
  }
  return null;
}

interface AdminRequest extends Request {
  verifiedAdmin?: VerifiedAdmin;
}

async function requirePocketBaseAdmin(
  req: AdminRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const admin = await verifyPocketBaseAdmin(req);
    if (!admin) {
      res.status(401).json({error: 'Nicht autorisiert. Bitte als Administrator anmelden.'});
      return;
    }
    req.verifiedAdmin = admin;
    next();
  } catch {
    res.status(502).json({error: 'Authentifizierung mit PocketBase fehlgeschlagen.'});
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.use('/api', express.json({limit: '16kb'}));
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({status: 'ok'});
  });

  app.get('/api/admin/pin/status', requirePocketBaseAdmin, (req: AdminRequest, res: Response) => {
    const admin = req.verifiedAdmin!;
    const envPin = getEnvPin();
    const state = getAttemptState(getAttemptKey(admin.id, req));
    res.json({
      configured: Boolean(envPin || claimedPin),
      source: envPin ? 'env' : claimedPin ? 'claimed' : 'unset',
      lockedUntil: state.lockedUntil,
      remainingAttempts: Math.max(0, MAX_PIN_ATTEMPTS - state.count),
    });
  });

  app.post('/api/admin/pin/setup', requirePocketBaseAdmin, (req: AdminRequest, res: Response) => {
    const admin = req.verifiedAdmin!;
    if (getEnvPin() || claimedPin) {
      res.status(409).json({error: 'Ein Admin-PIN ist bereits eingerichtet.'});
      return;
    }

    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    const confirmPin = typeof req.body?.confirmPin === 'string' ? req.body.confirmPin.trim() : '';
    if (!PIN_REGEX.test(pin)) {
      res.status(400).json({error: 'Der PIN muss genau aus 6 Ziffern bestehen.'});
      return;
    }
    if (pin !== confirmPin) {
      res.status(400).json({error: 'Die eingegebenen PINs stimmen nicht überein.'});
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPin(pin, salt).toString('hex');
    claimedPin = {salt, hash, claimedBy: admin.id};

    const gate = signGateToken(admin.id);
    res.status(201).json({
      verified: true,
      token: gate.token,
      expiresAt: gate.expiresAt,
      source: 'claimed',
    });
  });

  app.post('/api/admin/pin/verify', requirePocketBaseAdmin, (req: AdminRequest, res: Response) => {
    const admin = req.verifiedAdmin!;
    if (!getEnvPin() && !claimedPin) {
      res.status(409).json({error: 'Bitte zuerst einen 6-stelligen Admin-PIN festlegen.'});
      return;
    }

    const key = getAttemptKey(admin.id, req);
    const state = getAttemptState(key);
    const now = Date.now();
    if (state.lockedUntil && state.lockedUntil > now) {
      const remainingSeconds = Math.ceil((state.lockedUntil - now) / 1000);
      res.status(429).json({
        error: 'Zu viele Fehlversuche. Bitte später erneut versuchen.',
        lockedUntil: state.lockedUntil,
        remainingSeconds,
      });
      return;
    }

    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!PIN_REGEX.test(pin)) {
      res.status(400).json({error: 'Bitte einen gültigen 6-stelligen PIN eingeben.'});
      return;
    }

    if (verifyPinValue(pin)) {
      pinAttempts.delete(key);
      const gate = signGateToken(admin.id);
      res.json({verified: true, token: gate.token, expiresAt: gate.expiresAt});
      return;
    }

    const nextCount = state.count + 1;
    if (nextCount >= MAX_PIN_ATTEMPTS) {
      const lockedUntil = now + LOCKOUT_MS;
      pinAttempts.set(key, {count: nextCount, lockedUntil});
      res.status(429).json({
        error: 'Falscher PIN. Zugang für 15 Minuten gesperrt.',
        lockedUntil,
        remainingAttempts: 0,
      });
      return;
    }

    pinAttempts.set(key, {count: nextCount, lockedUntil: null});
    res.status(401).json({
      error: `Falscher PIN. Noch ${MAX_PIN_ATTEMPTS - nextCount} Versuch${MAX_PIN_ATTEMPTS - nextCount === 1 ? '' : 'e'}.`,
      remainingAttempts: MAX_PIN_ATTEMPTS - nextCount,
      lockedUntil: null,
    });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({error: 'Endpunkt nicht gefunden.'});
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir, {index: false}));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BRUCTA Portal server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
