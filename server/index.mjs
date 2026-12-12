import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { URL, fileURLToPath } from 'node:url';

const PORT = Number(process.env.PORT || 3456);
const JEV_MODEL = '~typesafe/jev-latest';
const OPENUI_MODEL = process.env.OPENUI_MODEL || 'deepseek/deepseek-v4.1-flash';
const KEY_FILE = path.join(os.homedir(), '.openui-arcade', 'openrouter-key.txt');

function readOpenRouterKey() {
  if (process.env.OPENROUTER_API_KEY && process.env.OPENROUTER_API_KEY.trim()) {
    return process.env.OPENROUTER_API_KEY.trim();
  }
  try {
    const raw = fs.readFileSync(KEY_FILE, 'utf8').trim();
    if (raw) return raw;
  } catch {
    // Key file not created yet — fail-closed to offline replay mode.
  }
  return null;
}

// Only this game, on this laptop, may use the key. A web page open in the browser can still send
// requests to 127.0.0.1, and a page on a domain that resolves to 127.0.0.1 can pass as same-site.
// So every request must name a local Host, and a request a browser sent must come from the game's
// own Vite page (dev 5173, preview 4173): browsers always add Origin to a cross-site POST, and any
// other Origin, another local dev server's or "null" included, is refused. Requests through the
// Vite proxy arrive with Host rewritten to this server (changeOrigin), so for those Vite's own
// allowed-hosts check is what stops a rebound domain.
const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);
const GAME_PAGE_PORTS = new Set(['5173', '4173']);

function parseAddress(address) {
  return URL.canParse(address) ? new URL(address) : null;
}

export function requestComesFromThisLaptop(headers) {
  const host = typeof headers.host === 'string' ? parseAddress(`http://${headers.host}`) : null;
  if (!host || !LOCAL_HOSTNAMES.has(host.hostname)) return false;
  if (headers.origin === undefined) return true;
  const origin = parseAddress(headers.origin);
  return Boolean(origin) && origin.protocol === 'http:' && LOCAL_HOSTNAMES.has(origin.hostname) && GAME_PAGE_PORTS.has(origin.port);
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

async function readJsonBody(req, maxBytes = 1024 * 256) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > maxBytes) {
      throw new Error('Request body too large');
    }
  }
  return raw ? JSON.parse(raw) : {};
}

function normalizeJevQuestions(questions) {
  const out = {};
  for (const [key, q] of Object.entries(questions || {})) {
    if (!q || typeof q !== 'object') continue;
    if (q.type === 'choice') {
      out[key] = { type: 'choice', instructions: q.instructions, criteria: q.criteria };
    } else if (q.type === 'score') {
      out[key] = { type: 'score', instructions: q.instructions, criteria: q.levels || q.criteria };
    } else if (q.type === 'noul' || q.type === 'boolean') {
      out[key] = { type: 'noul', instructions: q.instructions };
    }
  }
  return out;
}

function formatJevAnswers(rawAnswers) {
  const formatted = {};
  for (const [qid, val] of Object.entries(rawAnswers || {})) {
    if (!val || typeof val !== 'object') continue;
    if (typeof val.choice === 'string') {
      const probs = val.probabilities && typeof val.probabilities === 'object' ? val.probabilities : undefined;
      const conf = probs && typeof probs[val.choice] === 'number' ? probs[val.choice] : val.confidence;
      formatted[qid] = {
        type: 'choice',
        choice: val.choice,
        confidence: conf,
        probabilities: probs,
      };
    } else if (typeof val.score === 'number') {
      const probs = val.probabilities && typeof val.probabilities === 'object' ? val.probabilities : undefined;
      const rounded = String(Math.round(val.score));
      const conf = probs && typeof probs[rounded] === 'number' ? probs[rounded] : val.confidence;
      formatted[qid] = {
        type: 'score',
        score: val.score,
        confidence: conf,
        probabilities: probs,
      };
    } else if (typeof val.noul === 'number' || typeof val.probability === 'number') {
      const p = typeof val.noul === 'number' ? val.noul : val.probability;
      formatted[qid] = {
        type: 'noul',
        noul: p,
        confidence: p >= 0.5 ? p : 1 - p,
      };
    }
  }
  return formatted;
}

async function handleJev(req, res) {
  const key = readOpenRouterKey();
  if (!key) {
    return sendJson(res, 503, { error: 'OpenRouter API key not configured yet' });
  }
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    return sendJson(res, 400, { error: err instanceof Error ? err.message : 'Invalid JSON' });
  }

  const started = Date.now();
  try {
    const upstream = await fetch('https://openrouter.ai/api/alpha/decisions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: JEV_MODEL,
        state: body.state ?? {},
        questions: normalizeJevQuestions(body.questions ?? {}),
      }),
    });

    const text = await upstream.text();
    const latencyMs = Date.now() - started;
    if (!upstream.ok) {
      return sendJson(res, 502, {
        error: `OpenRouter Jev ${upstream.status}: ${text.slice(0, 260)}`,
        latencyMs,
      });
    }
    const parsed = JSON.parse(text);
    return sendJson(res, 200, {
      model: parsed.model || JEV_MODEL,
      latencyMs,
      mode: 'live',
      answers: formatJevAnswers(parsed.answers),
      usage: parsed.usage,
      raw: parsed,
    });
  } catch (err) {
    return sendJson(res, 502, {
      error: err instanceof Error ? err.message : 'Jev request failed',
      latencyMs: Date.now() - started,
    });
  }
}

async function handleOpenUIStream(req, res) {
  const key = readOpenRouterKey();
  if (!key) {
    return sendJson(res, 503, { error: 'OpenRouter API key not configured yet' });
  }
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    return sendJson(res, 400, { error: err instanceof Error ? err.message : 'Invalid JSON' });
  }

  const systemPrompt = typeof body.systemPrompt === 'string' && body.systemPrompt.length > 0
    ? body.systemPrompt
    : 'Respond ONLY in valid OpenUI Lang statements starting with root = Stack([...]).';
  const userPrompt = typeof body.userPrompt === 'string' ? body.userPrompt : 'Generate an RPG encounter HUD.';

  try {
    const upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
        'HTTP-Referer': 'https://burnthechat.com',
        'X-Title': 'OpenUI Arcade - Silicon Dungeon',
      },
      body: JSON.stringify({
        model: OPENUI_MODEL,
        stream: true,
        temperature: 0.35,
        max_tokens: 900,
        reasoning: { effort: 'none' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });

    if (!upstream.ok || !upstream.body) {
      const errText = await upstream.text();
      return sendJson(res, 502, { error: `OpenRouter stream ${upstream.status}: ${errText.slice(0, 260)}` });
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    res.flushHeaders?.();
    res.write(': ok\n\n');

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') {
          res.write('event: done\ndata: {}\n\n');
          continue;
        }
        try {
          const parsed = JSON.parse(payload);
          const delta = parsed?.choices?.[0]?.delta?.content;
          if (typeof delta === 'string' && delta.length > 0) {
            res.write(`data: ${JSON.stringify({ token: delta })}\n\n`);
          }
        } catch {
          // Ignore malformed SSE keepalives
        }
      }
    }
    res.write('event: done\ndata: {}\n\n');
    res.end();
  } catch (err) {
    if (!res.headersSent) {
      return sendJson(res, 502, { error: err instanceof Error ? err.message : 'Stream failed' });
    }
    res.write(`event: error\ndata: ${JSON.stringify({ error: 'Stream interrupted' })}\n\n`);
    res.end();
  }
}

export function createArcadeServer() {
  return http.createServer(async (req, res) => {
    if (!requestComesFromThisLaptop(req.headers)) {
      return sendJson(res, 403, { error: 'This server only answers the game page on this laptop (http://localhost:5173 or :4173)' });
    }
    const parsedUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
    if (req.method === 'GET' && parsedUrl.pathname === '/api/status') {
      return sendJson(res, 200, {
        liveReady: Boolean(readOpenRouterKey()),
        jevModel: JEV_MODEL,
        openuiModel: OPENUI_MODEL,
      });
    }
    if (req.method === 'POST' && parsedUrl.pathname === '/api/jev') {
      return handleJev(req, res);
    }
    if (req.method === 'POST' && parsedUrl.pathname === '/api/openui/stream') {
      return handleOpenUIStream(req, res);
    }
    return sendJson(res, 404, { error: 'Not found' });
  });
}

// Listens only when run as `node server/index.mjs`; tests import createArcadeServer instead.
// realpath on both sides, so a symlinked checkout still starts.
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  createArcadeServer().listen(PORT, '127.0.0.1', () => {
    console.log(`openui-arcade API server listening on http://127.0.0.1:${PORT}`);
  });
}
