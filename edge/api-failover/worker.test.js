// Run: node --test edge/api-failover/
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import worker, { STANDBY_ORIGIN } from './worker.js';

let calls;
let replies;
beforeEach(() => {
  calls = [];
  replies = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: url instanceof Request ? url.url : String(url), method: init.method, host: new Headers(init.headers).get('host'), body: init.body ? Buffer.from(init.body).toString() : null });
    const next = replies.shift();
    if (next instanceof Error) throw next;
    return new Response(next.body ?? 'ok', { status: next.status, headers: next.headers });
  };
});

const req = (path, init) => new Request(`https://api.recruitkr.com${path}`, init);

test('office answers: response passes through, standby untouched', async () => {
  replies.push({ status: 200, body: 'office' });
  const res = await worker.fetch(req('/api/v1/jobs?limit=2'));
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'office');
  assert.equal(res.headers.get('x-rk-upstream'), 'office');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.recruitkr.com/api/v1/jobs?limit=2');
});

for (const status of [502, 521, 522, 523, 530]) {
  test(`office can't be reached (${status}): same request goes to Render`, async () => {
    replies.push({ status }, { status: 200, body: 'render' });
    const res = await worker.fetch(req('/api/v1/jobs?limit=2'));
    assert.equal(await res.text(), 'render');
    assert.equal(res.headers.get('x-rk-upstream'), 'standby');
    assert.equal(calls[1].url, `${STANDBY_ORIGIN}/api/v1/jobs?limit=2`);
  });
}

test('Render request never carries the office Host header', async () => {
  replies.push({ status: 530 }, { status: 200 });
  await worker.fetch(req('/api/v1/ping', { headers: { host: 'api.recruitkr.com' } }));
  assert.equal(calls[1].host, null);
});

test('network error to office: goes to Render', async () => {
  replies.push(new Error('connect failed'), { status: 200, body: 'render' });
  const res = await worker.fetch(req('/api/v1/ping'));
  assert.equal(await res.text(), 'render');
});

test('POST body reaches Render unchanged', async () => {
  replies.push({ status: 530 }, { status: 201 });
  const body = JSON.stringify({ code: 'abc', verifier: 'xyz' });
  const res = await worker.fetch(req('/api/auth/oauth/exchange', { method: 'POST', body, headers: { 'content-type': 'application/json' } }));
  assert.equal(res.status, 201);
  assert.equal(calls[0].body, body);
  assert.deepEqual([calls[1].method, calls[1].body], ['POST', body]);
});

for (const status of [400, 401, 404, 500, 503, 504, 524]) {
  test(`office answered or may have (${status}): no retry on Render`, async () => {
    replies.push({ status });
    const res = await worker.fetch(req('/api/v1/applications', { method: 'POST', body: '{}' }));
    assert.equal(res.status, status);
    assert.equal(calls.length, 1);
  });
}

test('redirects are passed back, not followed', async () => {
  replies.push({ status: 302, headers: { location: 'https://accounts.google.com/o/oauth2/v2/auth' } });
  const res = await worker.fetch(req('/api/auth/google'));
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), 'https://accounts.google.com/o/oauth2/v2/auth');
});

test('websocket upgrades go to the office untouched', async () => {
  replies.push({ status: 200 });
  const upgrade = req('/socket.io/?EIO=4&transport=websocket', { headers: { upgrade: 'websocket' } });
  await worker.fetch(upgrade);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.recruitkr.com/socket.io/?EIO=4&transport=websocket');
});
