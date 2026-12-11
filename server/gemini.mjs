import express from 'express';
import { config, isGeminiConfigured } from './config.mjs';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

const DEFAULT_FLASH_LITE_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-flash-lite-latest',
];

function isTextFlashLiteModel(modelName) {
  const lower = String(modelName || '').toLowerCase();
  return (
    lower.includes('flash-lite') &&
    !lower.includes('2.5') &&
    !lower.includes('image') &&
    !lower.includes('tts')
  );
}

export function createGeminiRouter() {
  const router = express.Router();

  // Check Gemini status and available Flash-Lite models (API key stays server-side)
  router.get('/status', async (_req, res) => {
    if (!isGeminiConfigured()) {
      return res.json({
        online: false,
        models: [...DEFAULT_FLASH_LITE_MODELS],
        activeModel: config.geminiDefaultModel,
      });
    }

    try {
      const apiRes = await fetch(`${GEMINI_API_BASE}/models`, {
        headers: { 'x-goog-api-key': config.geminiApiKey },
        signal: AbortSignal.timeout(5000),
      });

      if (apiRes.ok) {
        const data = await apiRes.json();
        const fetched = (data.models || [])
          .map((m) => String(m.name || '').replace(/^models\//, ''))
          .filter((name) => isTextFlashLiteModel(name));

        const models = fetched.length > 0 ? fetched : [...DEFAULT_FLASH_LITE_MODELS];
        const activeModel = models.includes(config.geminiDefaultModel)
          ? config.geminiDefaultModel
          : models[0];

        return res.json({ online: true, models, activeModel });
      }
    } catch {
      // Fall through to offline indicator
    }

    return res.json({
      online: false,
      models: [...DEFAULT_FLASH_LITE_MODELS],
      activeModel: config.geminiDefaultModel,
    });
  });

  // Stream or return Gemini Flash-Lite responses securely without exposing GEMINI_API_KEY
  router.post('/', async (req, res) => {
    if (!isGeminiConfigured()) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
        code: 'GEMINI_NOT_CONFIGURED',
      });
    }

    const requestedModel = String(req.body?.model || config.geminiDefaultModel);
    const modelId = isTextFlashLiteModel(requestedModel)
      ? requestedModel
      : config.geminiDefaultModel;

    const systemInstruction = req.body?.systemInstruction;
    const contents = req.body?.contents;
    const stream = Boolean(req.body?.stream);

    if (!Array.isArray(contents) || contents.length === 0) {
      return res.status(400).json({ error: 'Conversation contents are required.' });
    }

    const payload = JSON.stringify({
      systemInstruction,
      contents,
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 1024,
      },
    });

    try {
      if (stream) {
        const streamUrl = `${GEMINI_API_BASE}/models/${encodeURIComponent(modelId)}:streamGenerateContent?alt=sse`;
        const upstream = await fetch(streamUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': config.geminiApiKey,
          },
          body: payload,
        });

        if (!upstream.ok || !upstream.body) {
          const errText = await upstream.text().catch(() => '');
          return res.status(upstream.status || 502).json({
            error: 'Gemini streaming request failed.',
            details: errText.slice(0, 300),
          });
        }

        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');

        const reader = upstream.body.getReader();
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) {
            res.write(value);
          }
        }
        return res.end();
      }

      const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(modelId)}:generateContent`;
      const upstream = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': config.geminiApiKey,
        },
        body: payload,
      });

      const data = await upstream.json();
      if (!upstream.ok) {
        return res.status(upstream.status).json(data);
      }
      return res.json(data);
    } catch (err) {
      console.error('[Gemini] Proxy error:', err);
      if (!res.headersSent) {
        return res.status(502).json({ error: 'Failed to reach Gemini API.' });
      }
      return res.end();
    }
  });

  return router;
}
