import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import {
  config,
  isCognitoConfigured,
  isDynamoConfigured,
  isGeminiConfigured,
} from './config.mjs';
import { createAuthRouter, requireAuth } from './auth.mjs';
import {
  ensureUserProfile,
  getSavedSchemes,
  saveSavedSchemes,
  saveUserProfile,
} from './db.mjs';
import { createGeminiRouter } from './gemini.mjs';
import { createNotificationsRouter } from './notifications.mjs';
import {
  getMahadbtSyncMeta,
  getStoredMahadbtGrs,
  getStoredMahadbtSchemes,
  isSyncDue,
  syncAllMahadbt2Schemes,
} from './mahadbtSync.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, '../dist');

const app = express();
app.disable('x-powered-by');

// Trust AWS App Runner / reverse proxy headers so req.secure & Secure cookies work
app.set('trust proxy', 1);

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  next();
});

// Lightweight per-IP rate limiter for API protection
const createRateLimiter = (windowMs, maxRequests) => {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || 'unknown';
    const entry = hits.get(key);
    if (!entry || now > entry.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > maxRequests) {
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
      });
    }
    return next();
  };
};

app.use('/api/auth', createRateLimiter(5 * 60 * 1000, 30));
app.use('/api/chat', createRateLimiter(5 * 60 * 1000, 40));
app.use('/api', createRateLimiter(5 * 60 * 1000, 200));

app.use(
  compression({
    threshold: 1024,
    filter: (req, res) => {
      // Never buffer SSE streaming from Gemini Flash-Lite
      if (req.path === '/api/chat' && req.method === 'POST') {
        return false;
      }
      return compression.filter(req, res);
    },
  })
);

app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// Health check for AWS App Runner & Docker HEALTHCHECK
app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    services: {
      cognito: isCognitoConfigured(),
      dynamodb: isDynamoConfigured(),
      gemini: isGeminiConfigured(),
    },
  });
});

// Auth routes (Cognito)
app.use('/api/auth', createAuthRouter());

// Gemini Flash-Lite chat proxy
app.use('/api/chat', createGeminiRouter());

// Email & SMS Notification routes
app.use('/api/notifications', createNotificationsRouter(requireAuth));

// Protected DynamoDB Citizen Profile routes
app.get('/api/profile', requireAuth, async (req, res) => {
  try {
    const { profile } = await ensureUserProfile(req.user.userId, {
      email: req.user.email,
      fullName: req.user.fullName,
    });
    return res.json({ profile });
  } catch (err) {
    console.error('[Profile] GET error:', err);
    return res.status(500).json({ error: 'Failed to load profile from DynamoDB.' });
  }
});

app.put('/api/profile', requireAuth, async (req, res) => {
  try {
    const incoming = req.body?.profile || req.body || {};
    const saved = await saveUserProfile(req.user.userId, {
      ...incoming,
      id: req.user.userId,
      email: incoming.email || req.user.email,
    });
    return res.json({ profile: saved });
  } catch (err) {
    console.error('[Profile] PUT error:', err);
    return res.status(500).json({ error: 'Failed to save profile to DynamoDB.' });
  }
});

// Protected DynamoDB Saved Schemes routes
app.get('/api/saved-schemes', requireAuth, async (req, res) => {
  try {
    const schemeIds = await getSavedSchemes(req.user.userId);
    return res.json({ schemeIds });
  } catch (err) {
    console.error('[SavedSchemes] GET error:', err);
    return res.status(500).json({ error: 'Failed to load saved schemes.' });
  }
});

app.put('/api/saved-schemes', requireAuth, async (req, res) => {
  try {
    const schemeIds = await saveSavedSchemes(req.user.userId, req.body?.schemeIds);
    return res.json({ schemeIds });
  } catch (err) {
    console.error('[SavedSchemes] PUT error:', err);
    return res.status(500).json({ error: 'Failed to save schemes.' });
  }
});

// Public MahaDBT2 live schemes + 7-day auto-sync endpoints
app.get('/api/schemes/mahadbt', async (_req, res) => {
  try {
    if (isSyncDue()) {
      const result = await syncAllMahadbt2Schemes();
      return res.json(result);
    }
    return res.json({
      schemes: getStoredMahadbtSchemes(),
      meta: getMahadbtSyncMeta(),
    });
  } catch (err) {
    console.warn('[MahaDBT2] Live sync fallback to stored JSON:', err?.message || err);
    return res.json({
      schemes: getStoredMahadbtSchemes(),
      meta: getMahadbtSyncMeta(),
    });
  }
});

app.get('/api/schemes/gr-notifications', (_req, res) => {
  return res.json({
    grs: getStoredMahadbtGrs(),
    meta: getMahadbtSyncMeta(),
  });
});

app.post('/api/schemes/mahadbt/sync', async (_req, res) => {
  try {
    const result = await syncAllMahadbt2Schemes();
    return res.json(result);
  } catch (err) {
    console.error('[MahaDBT2] Manual sync failed:', err);
    return res.status(500).json({ error: 'Failed to sync schemes from MahaDBT2.' });
  }
});

// Serve built Vite SPA assets in production
if (fs.existsSync(distDir)) {
  app.use(
    '/assets',
    express.static(path.join(distDir, 'assets'), {
      maxAge: '1y',
      immutable: true,
    })
  );

  app.use(express.static(distDir, { index: false }));

  // SPA fallback (excludes /api and /health)
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/') || req.path === '/health') {
      return next();
    }
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(config.port, '0.0.0.0', () => {
  console.log(
    `[Scheme Sathi Server] Listening on http://0.0.0.0:${config.port} ` +
      `(Cognito: ${isCognitoConfigured()}, DynamoDB: ${isDynamoConfigured()}, Gemini: ${isGeminiConfigured()})`
  );

  const checkAndSyncMahadbt = async () => {
    if (!isSyncDue()) return;
    try {
      const { meta } = await syncAllMahadbt2Schemes();
      console.log(`[MahaDBT2 Auto-Sync] Synced ${meta.totalCount} schemes (next sync after ${meta.nextSyncAfter})`);
    } catch (err) {
      console.warn('[MahaDBT2 Auto-Sync] Note:', err?.message || err);
    }
  };

  // Catch up on startup if 7+ days have passed, then check every 12 hours
  setTimeout(checkAndSyncMahadbt, 5000);
  setInterval(checkAndSyncMahadbt, 12 * 60 * 60 * 1000);
});
