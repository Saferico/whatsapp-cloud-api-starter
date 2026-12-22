import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildConfig, ConfigError, maskSecret } from '../src/config.js';
import { loadEnvFile } from '../src/env.js';
import { createApp } from '../src/app.js';
import { checkHandshake, signBody, verifySignature } from '../src/webhook.js';
import { DEFAULT_GRAPH_VERSION, ValidationError, WhatsAppClient } from '../src/whatsapp.js';
import { inspectorPage } from '../src/inspector.js';

const LIVE = {
  WA_MODE: 'live',
  PORT: '0',
  WA_VERIFY_TOKEN: 'verify-token-for-tests',
  WA_APP_SECRET: 'app-secret-for-tests',
  WA_ACCESS_TOKEN: 'access-token-for-tests',
  WA_PHONE_NUMBER_ID: '100000000000001',
};

function graphStub({ delayMs = 0 } = {}) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    calls.push({ url, body: JSON.parse(options.body) });
    return { ok: true, status: 200, text: async () => JSON.stringify({ messages: [{ id: `wamid.stub.${calls.length}` }] }) };
  };
  return { fetchImpl, calls };
}

function inbound({ id, text = 'hi', phoneNumberId }) {
  return {
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ field: 'messages', value: {
      metadata: { phone_number_id: phoneNumberId },
      contacts: [{ profile: { name: 'Nour' }, wa_id: '15550100001' }],
      messages: [{ from: '15550100001', id, timestamp: '1', type: 'text', text: { body: text } }],
    } }] }],
  };
}

async function post(app, path, body, headers = {}) {
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  return fetch(`${app.url}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: raw });
}

async function signedWebhook(app, payload) {
  const raw = Buffer.from(JSON.stringify(payload));
  return fetch(`${app.url}/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': signBody(raw, app.config.appSecret) },
    body: raw,
  });
}

// Config and secrets

test('the default Graph version is one Meta still serves (v21.0 stops on 21 January 2027)', () => {
  assert.equal(DEFAULT_GRAPH_VERSION, 'v26.0');
  assert.equal(buildConfig({ WA_MODE: 'mock' }).graphVersion, 'v26.0');
});

test('maskSecret never shows the start of a secret, and short secrets show nothing', () => {
  assert.equal(maskSecret(''), '(unset)');
  assert.equal(maskSecret('abcdefghi'), '********');
  assert.equal(maskSecret('mock-access-token'), '********');
  const long = 'EAAG' + 'x'.repeat(40) + 'WXYZ';
  assert.equal(maskSecret(long), '********WXYZ');
  assert.ok(!maskSecret(long).includes('EAAG'));
});

test('mock mode uses the mock values even when .env holds real ones', () => {
  const config = buildConfig({ WA_ACCESS_TOKEN: 'a-real-token', WA_APP_SECRET: 'a-real-secret', WA_PHONE_NUMBER_ID: '999' }, { mode: 'mock' });
  assert.equal(config.accessToken, 'mock-access-token');
  assert.equal(config.appSecret, 'mock-app-secret');
  assert.notEqual(config.phoneNumberId, '999');
});

test('live mode refuses a plain-http Graph URL, a display number and a malformed version', () => {
  assert.throws(() => buildConfig({ ...LIVE, WA_GRAPH_BASE_URL: 'http://graph.facebook.com' }), (e) => e instanceof ConfigError && /https/.test(e.message));
  assert.throws(() => buildConfig({ ...LIVE, WA_PHONE_NUMBER_ID: '+1 555 010 0000' }), /numeric id/);
  assert.throws(() => buildConfig({ ...LIVE, WA_GRAPH_VERSION: '21' }), /WA_GRAPH_VERSION/);
  assert.equal(buildConfig({ ...LIVE }).mode, 'live');
});

test('the .env reader takes "export", inline comments and quoted hashes, and never overrides the environment', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wa-env-'));
  const path = join(dir, '.env');
  writeFileSync(path, 'export PORT=4000\nHOST=127.0.0.1   # loopback\nWA_VERIFY_TOKEN="has # inside"\nWA_RULES=from-file\n9BAD=x\n');
  const env = loadEnvFile(path, { WA_RULES: 'from-env' });
  assert.equal(env.PORT, '4000');
  assert.equal(env.HOST, '127.0.0.1');
  assert.equal(env.WA_VERIFY_TOKEN, 'has # inside');
  assert.equal(env.WA_RULES, 'from-env');
  assert.equal(env['9BAD'], undefined);
});

// Webhook

test('the signature check takes uppercase hex, and refuses a malformed or doubled header', () => {
  const raw = Buffer.from('{"a":1}');
  const good = signBody(raw, 's3cret');
  assert.equal(verifySignature(raw, good.toUpperCase().replace('SHA256=', 'sha256='), 's3cret').ok, true);
  assert.equal(verifySignature(raw, 'sha256=abc', 's3cret').ok, false);
  assert.equal(verifySignature(raw, [good, good], 's3cret').ok, false);
  assert.equal(verifySignature(raw, good, '').ok, false);
});

test('the handshake does not echo a challenge with markup in it', () => {
  const query = new URLSearchParams({ 'hub.mode': 'subscribe', 'hub.verify_token': 't', 'hub.challenge': '<script>alert(1)</script>' });
  assert.equal(checkHandshake(query, 't').ok, false);
  assert.equal(checkHandshake(new URLSearchParams({ 'hub.mode': 'subscribe', 'hub.verify_token': 't', 'hub.challenge': '1158201444' }), 't').body, '1158201444');
});

test('Meta gets its 200 before the reply is sent, so a slow Graph API never causes a retry', async () => {
  const stub = graphStub({ delayMs: 400 });
  const app = await createApp(buildConfig({ ...LIVE }), { fetchImpl: stub.fetchImpl });
  await app.start();
  try {
    const started = Date.now();
    const response = await signedWebhook(app, inbound({ id: 'wamid.fast.1', phoneNumberId: LIVE.WA_PHONE_NUMBER_ID }));
    const elapsed = Date.now() - started;
    assert.equal(response.status, 200);
    assert.ok(elapsed < 300, `webhook took ${elapsed} ms`);
    assert.equal(stub.calls.length, 0);
    await app.idle();
    assert.equal(stub.calls.length, 1);
    assert.equal(stub.calls[0].body.to, '15550100001');
  } finally {
    await app.stop();
  }
});

test('a message to another number on the same business account is not answered', async () => {
  const stub = graphStub();
  const app = await createApp(buildConfig({ ...LIVE }), { fetchImpl: stub.fetchImpl });
  await app.start();
  try {
    const response = await signedWebhook(app, inbound({ id: 'wamid.other.1', phoneNumberId: '100000000000999' }));
    assert.equal(response.status, 200);
    await app.idle();
    assert.equal(stub.calls.length, 0);
    assert.ok(app.state.events.some((event) => event.kind === 'ignored'));
  } finally {
    await app.stop();
  }
});

test('a body whose Content-Length is over the limit is refused with 413 before it is read', async () => {
  const app = await createApp(buildConfig({ WA_MODE: 'mock', PORT: '0', WA_BODY_LIMIT: '100' }));
  await app.start();
  try {
    const response = await post(app, '/webhook', 'x'.repeat(5000), { 'X-Hub-Signature-256': `sha256=${'0'.repeat(64)}` }).catch(() => ({ status: 0 }));
    assert.ok(response.status === 413 || response.status === 0, `got ${response.status}`);
  } finally {
    await app.stop();
  }
});

test('WA_MARK_READ marks the message read with the typing indicator before replying', async () => {
  const stub = graphStub();
  const app = await createApp(buildConfig({ ...LIVE, WA_MARK_READ: 'true' }), { fetchImpl: stub.fetchImpl });
  await app.start();
  try {
    await signedWebhook(app, inbound({ id: 'wamid.read.1', phoneNumberId: LIVE.WA_PHONE_NUMBER_ID }));
    await app.idle();
    assert.equal(stub.calls.length, 2);
    assert.deepEqual(stub.calls[0].body, {
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: 'wamid.read.1',
      typing_indicator: { type: 'text' },
    });
    assert.equal(stub.calls[1].body.type, 'text');
  } finally {
    await app.stop();
  }
});

// Send API

test('live mode keeps the send API shut until ADMIN_TOKEN is set', async () => {
  const stub = graphStub();
  const open = await createApp(buildConfig({ ...LIVE }), { fetchImpl: stub.fetchImpl });
  await open.start();
  try {
    const response = await post(open, '/api/send', { to: '15550100002', text: 'hi' });
    assert.equal(response.status, 403);
    assert.match((await response.json()).error, /ADMIN_TOKEN/);
    assert.equal(stub.calls.length, 0);
  } finally {
    await open.stop();
  }

  const locked = await createApp(buildConfig({ ...LIVE, ADMIN_TOKEN: 'admin-token-for-tests' }), { fetchImpl: stub.fetchImpl });
  await locked.start();
  try {
    assert.equal((await post(locked, '/api/send', { to: '15550100002', text: 'hi' }, { Authorization: 'Bearer wrong' })).status, 401);
    assert.equal((await post(locked, '/api/send', { to: '15550100002', text: 'hi' }, { Authorization: 'Bearer admin-token-for-tests' })).status, 200);
    assert.equal(stub.calls.length, 1);
  } finally {
    await locked.stop();
  }
});

test('the send API answers bad input with 400 and sends nothing', async () => {
  const app = await createApp(buildConfig({ WA_MODE: 'mock', PORT: '0' }));
  await app.start();
  try {
    const cases = [
      ['/api/send', { to: '15550100002', text: 'x'.repeat(4097) }, /4096/],
      ['/api/send', { to: '15550100002', text: 42 }, /must not be empty/],
      ['/api/send', [1, 2], /JSON object/],
      ['/api/send-template', { to: '15550100002', name: 'Order Update' }, /lowercase/],
      ['/api/send-template', { to: '15550100002', name: 'order_update', bodyParams: 'Nour' }, /array/],
      ['/api/send-template', { to: '15550100002', name: 'order_update', bodyParams: [{}] }, /string or a number/],
      ['/api/send-template', { to: '15550100002', name: 'order_update', language: 'english' }, /language/],
    ];
    for (const [path, body, pattern] of cases) {
      const response = await post(app, path, body);
      assert.equal(response.status, 400, `${path} ${JSON.stringify(body).slice(0, 60)}`);
      assert.match((await response.json()).error, pattern);
    }
    const { count } = await (await fetch(`${app.state.mockGraphUrl}/_requests`)).json();
    assert.equal(count, 0);
  } finally {
    await app.stop();
  }
});

test('a Graph API that never answers fails with a timeout message, not "aborted"', async () => {
  const hang = (url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('This operation was aborted'))));
  const client = new WhatsAppClient({ accessToken: 't', phoneNumberId: '1', fetchImpl: hang, timeoutMs: 50 });
  await assert.rejects(() => client.sendText('15550100001', 'hi'), /timed out after 50 ms/);
});

test('validation errors are ValidationError with status 400', async () => {
  const client = new WhatsAppClient({ accessToken: 't', phoneNumberId: '1', fetchImpl: graphStub().fetchImpl });
  await assert.rejects(() => client.markRead(''), (error) => error instanceof ValidationError && error.status === 400);
});

// Inspector

test('the inspector page cannot be broken out of by a rule description', () => {
  const rules = [{ name: 'x', description: '</script><script>alert(1)</script>', enabled: true, reply: { kind: 'text' } }];
  const { html } = inspectorPage({ config: { version: '1', phoneNumberId: '1' }, rules });
  assert.ok(!html.includes('</script><script>alert(1)'));
});
