import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type ProviderId = 'openrouter' | 'agentrouter' | 'ollama' | 'openai' | 'custom';

interface ProviderConfig {
  endpoint: string;
  apiKey: string;
  defaultModel: string;
  requiresKey: boolean;
  extraHeaders?: Record<string, string>;
}

const VALID_PROVIDERS = new Set<ProviderId>([
  'openrouter',
  'agentrouter',
  'ollama',
  'openai',
  'custom',
]);

const MODEL_PATTERN = /^[a-zA-Z0-9._:/-]{1,120}$/;
const MAX_TRANSCRIPT_LEN = 4000;
const REQUEST_TIMEOUT_MS = 12000;

function normalizeProvider(raw: string | undefined): ProviderId {
  const val = (raw || 'openrouter').trim().toLowerCase() as ProviderId;
  return VALID_PROVIDERS.has(val) ? val : 'openrouter';
}

function normalizeCustomEndpoint(rawBase: string | undefined): string {
  const trimmed = (rawBase || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    // Append /chat/completions if only base URL was supplied in server env
    const cleanedPath = parsed.pathname.replace(/\/+$/, '');
    parsed.pathname = cleanedPath.endsWith('/chat/completions')
      ? cleanedPath
      : `${cleanedPath}/chat/completions`;
    return parsed.toString();
  } catch {
    return '';
  }
}

function getProviderConfig(provider: ProviderId): ProviderConfig {
  const sharedKey = (process.env.LLM_API_KEY || '').trim();
  const sharedModel = (process.env.LLM_MODEL || '').trim();

  switch (provider) {
    case 'openrouter':
      return {
        endpoint: 'https://openrouter.ai/api/v1/chat/completions',
        apiKey: (process.env.OPENROUTER_API_KEY || sharedKey).trim(),
        defaultModel: sharedModel || 'meta-llama/llama-3.3-70b-instruct:free',
        requiresKey: true,
        extraHeaders: {
          'HTTP-Referer': 'https://verselistener.com',
          'X-Title': 'VerseListener',
        },
      };
    case 'agentrouter':
      return {
        endpoint: 'https://agentrouter.org/v1/chat/completions',
        apiKey: (process.env.AGENTROUTER_API_KEY || sharedKey).trim(),
        defaultModel: sharedModel || 'gpt-4o-mini',
        requiresKey: true,
      };
    case 'openai':
      return {
        endpoint: 'https://api.openai.com/v1/chat/completions',
        apiKey: (process.env.OPENAI_API_KEY || sharedKey).trim(),
        defaultModel: sharedModel || 'gpt-4o-mini',
        requiresKey: true,
      };
    case 'ollama':
      return {
        endpoint: 'http://127.0.0.1:11434/v1/chat/completions',
        apiKey: '',
        defaultModel: sharedModel || 'llama3.2:3b',
        requiresKey: false,
      };
    case 'custom':
      return {
        endpoint: normalizeCustomEndpoint(process.env.LLM_BASE_URL),
        apiKey: sharedKey,
        defaultModel: sharedModel || 'default',
        requiresKey: false,
      };
  }
}

function isProviderConfigured(provider: ProviderId): boolean {
  const cfg = getProviderConfig(provider);
  if (!cfg.endpoint) return false;
  if (cfg.requiresKey && !cfg.apiKey) return false;
  return true;
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  const candidates = [trimmed];
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) candidates.unshift(fenced[1].trim());
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const cand of candidates) {
    try {
      const parsed: unknown = JSON.parse(cand);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.use(express.json({ limit: '32kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'verselistener' });
  });

  // Expose non-sensitive provider status only (never returns keys or custom secret URLs)
  app.get('/api/llm/status', (_req, res) => {
    const activeProvider = normalizeProvider(process.env.LLM_PROVIDER);
    const activeConfig = getProviderConfig(activeProvider);
    const configuredProviders: Record<ProviderId, boolean> = {
      openrouter: isProviderConfigured('openrouter'),
      agentrouter: isProviderConfigured('agentrouter'),
      ollama: isProviderConfigured('ollama'),
      openai: isProviderConfigured('openai'),
      custom: isProviderConfigured('custom'),
    };
    const available = configuredProviders[activeProvider];
    res.json({
      provider: activeProvider,
      model: activeConfig.defaultModel,
      available,
      configuredProviders,
      note: available
        ? `Ready via server-side ${activeProvider} configuration.`
        : `Set credentials for ${activeProvider} in server environment (.env) to enable LLM passage matching.`,
    });
  });

  // Provider-agnostic scripture matching proxy
  app.post('/api/llm/match', async (req, res) => {
    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ ok: false, error: 'Invalid JSON request body.' });
      return;
    }

    const transcript = typeof body.transcript === 'string' ? body.transcript.trim() : '';
    if (!transcript || transcript.length > MAX_TRANSCRIPT_LEN) {
      res.status(400).json({
        ok: false,
        error: `Transcript must be between 1 and ${MAX_TRANSCRIPT_LEN} characters.`,
      });
      return;
    }

    const requestedProvider =
      typeof body.provider === 'string' && body.provider.trim()
        ? body.provider.trim().toLowerCase()
        : process.env.LLM_PROVIDER || 'openrouter';

    if (!VALID_PROVIDERS.has(requestedProvider as ProviderId)) {
      res.status(400).json({ ok: false, error: 'Unsupported LLM provider.' });
      return;
    }
    const provider = requestedProvider as ProviderId;
    const cfg = getProviderConfig(provider);

    if (!cfg.endpoint) {
      res.status(503).json({
        ok: false,
        error: 'Custom LLM endpoint is not configured on the server (set LLM_BASE_URL).',
      });
      return;
    }
    if (cfg.requiresKey && !cfg.apiKey) {
      res.status(503).json({
        ok: false,
        error: `Server API key missing for ${provider}. Configure it in .env (local keyword matching remains active).`,
      });
      return;
    }

    const requestedModel = typeof body.model === 'string' ? body.model.trim() : '';
    const model = requestedModel || cfg.defaultModel;
    if (!MODEL_PATTERN.test(model)) {
      res.status(400).json({ ok: false, error: 'Invalid model identifier format.' });
      return;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(cfg.extraHeaders || {}),
    };
    if (cfg.apiKey) {
      headers.Authorization = `Bearer ${cfg.apiKey}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const upstream = await fetch(cfg.endpoint, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_tokens: 180,
          messages: [
            {
              role: 'system',
              content:
                'You are a Bible scripture reference detector for a church presentation booth. Given a spoken sermon excerpt, identify the single most likely Bible verse or short range (e.g. "Romans 8:28" or "Psalms 23:1-3"). Respond ONLY with strict JSON: {"reference":"Book Chapter:Verse","confidence":0.85,"reason":"Brief reason"}. If no scripture matches clearly, return {"reference":"","confidence":0,"reason":"No clear match"}.',
            },
            {
              role: 'user',
              content: transcript,
            },
          ],
        }),
      });

      if (!upstream.ok) {
        res.status(502).json({
          ok: false,
          error: `Upstream ${provider} returned status ${upstream.status}.`,
        });
        return;
      }

      const payload = (await upstream.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = payload.choices?.[0]?.message?.content || '';
      const parsed = extractJsonObject(rawContent);
      if (!parsed) {
        res.status(502).json({
          ok: false,
          error: 'Provider returned an unreadable scripture match response.',
        });
        return;
      }

      const reference =
        typeof parsed.reference === 'string' ? parsed.reference.trim().slice(0, 80) : '';
      const rawConf = Number(parsed.confidence);
      const confidence = Number.isFinite(rawConf)
        ? Math.max(0, Math.min(1, rawConf > 1 ? rawConf / 100 : rawConf))
        : 0;
      const reason =
        typeof parsed.reason === 'string' ? parsed.reason.trim().slice(0, 240) : '';

      if (!reference) {
        res.status(404).json({
          ok: false,
          error: reason || 'No clear scripture passage found for the recent context.',
        });
        return;
      }

      res.json({
        ok: true,
        match: {
          reference,
          confidence,
          reason,
          provider,
          model,
        },
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'AbortError'
          ? `Request to ${provider} timed out.`
          : `Could not reach ${provider}.`;
      res.status(502).json({ ok: false, error: msg });
    } finally {
      clearTimeout(timer);
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`VerseListener server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start VerseListener server:', err);
  process.exit(1);
});
