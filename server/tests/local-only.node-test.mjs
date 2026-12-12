// Run with: npm run test:server (node's own test runner, so it needs no installed packages).
// The server must refuse any request a web page on another site could send to this laptop.
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import { createArcadeServer, requestComesFromThisLaptop } from '../index.mjs';

test('a request is local only when its Host and any Origin are this laptop', () => {
  assert.equal(requestComesFromThisLaptop({ host: '127.0.0.1:3456' }), true);
  assert.equal(requestComesFromThisLaptop({ host: 'localhost:3456', origin: 'http://localhost:5173' }), true);
  assert.equal(requestComesFromThisLaptop({ host: '[::1]:3456', origin: 'http://127.0.0.1:5173' }), true);

  assert.equal(requestComesFromThisLaptop({}), false);
  assert.equal(requestComesFromThisLaptop({ host: 'rebound.example.com:3456' }), false, 'DNS rebinding');
  assert.equal(requestComesFromThisLaptop({ host: 'localhost.example.com:3456' }), false);
  assert.equal(requestComesFromThisLaptop({ host: '127.0.0.1:3456', origin: 'https://example.com' }), false, 'cross-site page');
  assert.equal(requestComesFromThisLaptop({ host: '127.0.0.1:3456', origin: 'null' }), false, 'sandboxed or file page');
  assert.equal(requestComesFromThisLaptop({ host: '127.0.0.1:3456', origin: 'http://localhost.example.com' }), false);
  assert.equal(requestComesFromThisLaptop({ host: '127.0.0.1:3456', origin: 'http://localhost:8888' }), false, 'another local dev server');
  assert.equal(requestComesFromThisLaptop({ host: '127.0.0.1:3456', origin: 'http://localhost:4173' }), true, 'vite preview');
});

function sendRequest(port, { method, path, headers, body }) {
  return new Promise((resolve, reject) => {
    const request = http.request({ host: '127.0.0.1', port, method, path, headers }, (response) => {
      response.resume();
      response.on('end', () => resolve(response.statusCode));
    });
    request.on('error', reject);
    request.end(body);
  });
}

test('the server answers 403 to a cross-site page or a rebound domain', async () => {
  const savedKey = process.env.OPENROUTER_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  const server = createArcadeServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  try {
    const crossSitePost = await sendRequest(port, {
      method: 'POST',
      path: '/api/openui/stream',
      headers: { host: `127.0.0.1:${port}`, origin: 'https://example.com', 'content-type': 'text/plain' },
      body: '{"userPrompt":"hi"}',
    });
    assert.equal(crossSitePost, 403);
    const reboundStatus = await sendRequest(port, { method: 'GET', path: '/api/status', headers: { host: `rebound.example.com:${port}` } });
    assert.equal(reboundStatus, 403);
    const localStatus = await sendRequest(port, { method: 'GET', path: '/api/status', headers: { host: `localhost:${port}`, origin: 'http://localhost:5173' } });
    assert.equal(localStatus, 200);
  } finally {
    server.close();
    if (savedKey !== undefined) process.env.OPENROUTER_API_KEY = savedKey;
  }
});

test('the server writes with its own model, whatever model a caller names', async () => {
  const savedKey = process.env.OPENROUTER_API_KEY;
  const savedFetch = globalThis.fetch;
  process.env.OPENROUTER_API_KEY = 'test-key-not-real';
  const upstreamBodies = [];
  globalThis.fetch = async (url, init) => {
    upstreamBodies.push(JSON.parse(init.body));
    return new Response('data: [DONE]\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  const server = createArcadeServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  try {
    const status = await sendRequest(port, {
      method: 'POST',
      path: '/api/openui/stream',
      headers: { host: `localhost:${port}`, origin: 'http://localhost:5173', 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'some/costlier-model', userPrompt: 'hi' }),
    });
    assert.equal(status, 200);
    assert.equal(upstreamBodies.length, 1);
    assert.notEqual(upstreamBodies[0].model, 'some/costlier-model');
    assert.equal(upstreamBodies[0].model, process.env.OPENUI_MODEL || 'deepseek/deepseek-v4.1-flash');
  } finally {
    server.close();
    globalThis.fetch = savedFetch;
    if (savedKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = savedKey;
  }
});
