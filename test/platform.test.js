import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as library from '../src/index.js';
import { buildConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import { signBody } from '../src/webhook.js';
import { explainError } from '../src/errors.js';
import { GraphError, WhatsAppClient } from '../src/whatsapp.js';
import { createStore } from '../src/store.js';
import { createFetchHandler } from '../src/adapters.js';

const TO = '15550100001';
const LIVE = { WA_MODE: 'live', PORT: '0', WA_VERIFY_TOKEN: 'v', WA_APP_SECRET: 'platform-secret', WA_ACCESS_TOKEN: 'a', WA_PHONE_NUMBER_ID: '100000000000001', WA_MAX_SENDS_PER_SECOND: '0' };

function stub({ fail } = {}) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    const error = fail?.(calls.length);
    if (error) return { ok: false, status: 400, headers: new Headers(), text: async () => JSON.stringify({ error }) };
    return { ok: true, status: 200, headers: new Headers(), text: async () => JSON.stringify({ messages: [{ id: `wamid.p.${calls.length}` }] }) };
  };
  return { fetchImpl, calls };
}

const inbound = (id, text, from = TO) => ({
  object: 'whatsapp_business_account',
  entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '100000000000001' }, contacts: [{ wa_id: from, profile: { name: 'Nour Hassan' } }], messages: [{ from, id, timestamp: '1', type: 'text', text: { body: text } }] } }] }],
});
const statusWebhook = (id, status, errors) => ({
  object: 'whatsapp_business_account',
  entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '100000000000001' }, statuses: [{ id, status, timestamp: '1700000000', recipient_id: TO, ...(errors ? { errors } : {}) }] } }] }],
});

async function post(app, payload) {
  const raw = Buffer.from(JSON.stringify(payload));
  const response = await fetch(`${app.url}/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': signBody(raw, app.config.appSecret) }, body: raw });
  await app.idle();
  return response;
}

async function live(extra = {}, options = {}) {
  const app = await createApp(buildConfig({ ...LIVE, ...extra }), options);
  await app.start();
  return app;
}

// Error codes in words

test('Meta error codes are explained in English and Arabic, and GraphError carries the hint', async () => {
  assert.deepEqual(explainError(131047), { code: 131047, title: '24-hour window closed', hint: 'More than 24 hours since the customer last wrote. Send an approved template instead.', retry: false });
  assert.match(explainError('131047', { lang: 'ar' }).hint, /24 ساعة/);
  assert.equal(explainError(250).title, 'No valid access token');
  assert.equal(explainError(999999), null);
  assert.equal(explainError(130429).retry, true);
  const { fetchImpl } = stub({ fail: () => ({ message: 'Re-engagement message', code: 131047 }) });
  const client = new WhatsAppClient({ accessToken: 't', phoneNumberId: '1', fetchImpl });
  await assert.rejects(() => client.sendText(TO, 'hi'), (error) => error instanceof GraphError && error.hint.includes('approved template') && /24-hour window closed/.test(error.message));
});

test('a temporary Meta outage (131016) is retried; an unknown error (131000) is not', async () => {
  const flaky = stub({ fail: (n) => (n === 1 ? { message: 'Service unavailable', code: 131016 } : null) });
  const client = new WhatsAppClient({ accessToken: 't', phoneNumberId: '1', fetchImpl: flaky.fetchImpl, retryBaseMs: 1 });
  assert.equal((await client.sendText(TO, 'hi')).messageId, 'wamid.p.2');
  const unknown = stub({ fail: () => ({ message: 'Something went wrong', code: 131000 }) });
  await assert.rejects(() => new WhatsAppClient({ accessToken: 't', phoneNumberId: '1', fetchImpl: unknown.fetchImpl, retryBaseMs: 1 }).sendText(TO, 'hi'));
  assert.equal(unknown.calls.length, 1);
});

test('maxPerSecond spaces the sends so the number never goes faster than that', async () => {
  const { fetchImpl } = stub();
  const client = new WhatsAppClient({ accessToken: 't', phoneNumberId: '1', fetchImpl, maxPerSecond: 20 });
  const started = Date.now();
  await Promise.all([1, 2, 3, 4].map(() => client.sendText(TO, 'hi')));
  assert.ok(Date.now() - started >= 140, `4 sends at 20/s took ${Date.now() - started} ms`);
});

// Delivery status

test('status webhooks move a message forward, never back, and a failure is explained', () => {
  const store = createStore();
  store.recordSent('wamid.1', { to: TO, kind: 'text' });
  store.recordStatus({ id: 'wamid.1', status: 'read', timestamp: 2 });
  store.recordStatus({ id: 'wamid.1', status: 'delivered', timestamp: 1 });
  assert.equal(store.statuses.get('wamid.1').status, 'read');
  assert.deepEqual(store.statuses.get('wamid.1').history.map((h) => h.status), ['read', 'delivered']);
  store.recordStatus({ id: 'wamid.1', status: 'failed', error: { code: 131026 } });
  store.recordStatus({ id: 'wamid.1', status: 'delivered' });
  assert.equal(store.statuses.get('wamid.1').status, 'failed');
});

test('the app tracks each reply\'s status from Meta\'s webhooks, and GET /api/messages/:id shows it with the reason it failed', async () => {
  const { fetchImpl } = stub();
  const app = await live({ ADMIN_TOKEN: 'admin-for-tests' }, { fetchImpl });
  try {
    await post(app, inbound('wamid.in.status', 'hi'));
    const sent = app.state.events.filter((e) => e.direction === 'out').at(-1).messageId;
    assert.equal(app.store.statuses.get(sent).status, 'accepted');
    await post(app, statusWebhook(sent, 'delivered'));
    await post(app, statusWebhook(sent, 'failed', [{ code: 131047, title: 'Re-engagement message' }]));
    const response = await fetch(`${app.url}/api/messages/${sent}`, { headers: { Authorization: 'Bearer admin-for-tests' } });
    const { message } = await response.json();
    assert.equal(message.status, 'failed');
    assert.equal(message.error.code, 131047);
    assert.match(message.error.hint, /approved template/);
    assert.ok(app.state.events.some((e) => e.kind === 'status' && /131047: Re-engagement message\. More than 24 hours/.test(e.text)));
    assert.equal((await fetch(`${app.url}/api/messages/${sent}`)).status, 401);
  } finally {
    await app.stop();
  }
});

test('in mock mode a reply gets sent, delivered and read back as real signed webhooks, and /mock/status can fail one', async () => {
  const app = await createApp({ ...buildConfig({ WA_MODE: 'mock', PORT: '0' }), mockStatuses: true });
  await app.start();
  try {
    await fetch(`${app.url}/mock/inbound`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'hi' }) });
    const sent = app.state.events.filter((e) => e.direction === 'out').at(-1).messageId;
    for (let i = 0; i < 60 && app.store.statuses.get(sent)?.status !== 'read'; i += 1) await new Promise((r) => setTimeout(r, 25));
    assert.equal(app.store.statuses.get(sent).status, 'read');
    const state = await (await fetch(`${app.url}/mock/state`)).json();
    assert.equal(state.statuses[sent].status, 'read');

    await fetch(`${app.url}/mock/inbound`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'hello' }) });
    const second = app.state.events.filter((e) => e.direction === 'out').at(-1).messageId;
    const failed = await (await fetch(`${app.url}/mock/status`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messageId: second, status: 'failed', code: 131026 }) })).json();
    assert.equal(failed.status.status, 'failed');
    assert.match(failed.status.error.hint, /not on WhatsApp/);
  } finally {
    await app.stop();
  }
});

// Opt-out

test('STOP opts a customer out before any rule runs, blocks templates to them, and START brings them back', async () => {
  const { fetchImpl, calls } = stub();
  const app = await live({ ADMIN_TOKEN: 'admin-for-tests' }, { fetchImpl });
  const api = (body) => fetch(`${app.url}/api/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-for-tests' }, body: JSON.stringify(body) });
  try {
    await post(app, inbound('wamid.stop', ' Stop! '));
    assert.ok(app.store.optOuts.has(TO));
    assert.match(calls.at(-1).body.text.body, /START/);
    assert.ok(!app.state.events.some((e) => e.rule === 'fallback'));

    const template = await api({ to: TO, message: { kind: 'template', name: 'winter_sale' } });
    assert.equal(template.status, 409);
    assert.match((await template.json()).error, /opted out with "stop"/);
    const service = await api({ to: TO, message: { kind: 'text', text: 'Your order shipped.' } });
    assert.equal(service.status, 200, 'a reply inside the open window is still a service message');

    await post(app, inbound('wamid.ar.stop', 'إلغاء', '15550100002'));
    assert.ok(app.store.optOuts.has('15550100002'));

    await post(app, inbound('wamid.start', 'START'));
    assert.ok(!app.store.optOuts.has(TO));
    assert.equal((await api({ to: TO, message: { kind: 'template', name: 'winter_sale' } })).status, 200);
  } finally {
    await app.stop();
  }
});

test('a "start" from someone who never opted out is an ordinary message for the rules', async () => {
  const { fetchImpl } = stub();
  const app = await live({}, { fetchImpl });
  try {
    await post(app, inbound('wamid.start.only', 'start'));
    assert.equal(app.state.events.filter((e) => e.direction === 'out').at(-1).rule, 'menu', '"start" is one of the menu rule\'s words');
  } finally {
    await app.stop();
  }
});

// Sessions and persistence

test('ctx.session remembers a customer between messages, and endSession forgets them', async () => {
  const { fetchImpl } = stub();
  const app = await live({}, {
    fetchImpl,
    onMessage: async (message, { session, endSession }) => {
      if (message.text === 'reset') {
        endSession();
        return { kind: 'text', text: 'reset' };
      }
      session.count = Number(session.count ?? 0) + 1;
      return { kind: 'text', text: `message ${session.count}` };
    },
  });
  const said = () => app.state.events.filter((e) => e.direction === 'out').at(-1).text;
  try {
    await post(app, inbound('s1', 'a'));
    await post(app, inbound('s2', 'b'));
    assert.equal(said(), 'message 2');
    await post(app, inbound('s3', 'reset'));
    await post(app, inbound('s4', 'c'));
    assert.equal(said(), 'message 1');
  } finally {
    await app.stop();
  }
});

test('WA_STATE_FILE keeps dedupe ids, opt-outs, statuses and sessions across a restart', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'wa-state-')), 'nested', 'state.json');
  const onMessage = async (message, { session }) => {
    session.seen = (session.seen ?? 0) + 1;
    return { kind: 'text', text: `seen ${session.seen}` };
  };
  const first = await live({ WA_STATE_FILE: path }, { fetchImpl: stub().fetchImpl, onMessage });
  await post(first, inbound('wamid.persist', 'hello'));
  await post(first, inbound('wamid.persist.stop', 'stop', '15550100003'));
  await first.stop();
  assert.ok(existsSync(path));
  assert.equal(statSync(path).mode & 0o777, 0o600);
  assert.equal(JSON.parse(readFileSync(path, 'utf8')).version, 1);

  const { fetchImpl, calls } = stub();
  const second = await live({ WA_STATE_FILE: path }, { fetchImpl, onMessage });
  try {
    await post(second, inbound('wamid.persist', 'hello'));
    assert.equal(calls.length, 0, 'Meta\'s retry after the restart is still recognised');
    assert.ok(second.store.optOuts.has('15550100003'));
    assert.ok(second.store.statuses.size >= 1);
    await post(second, inbound('wamid.persist.2', 'again'));
    assert.equal(calls.at(-1).body.text.body, 'seen 2');
  } finally {
    await second.stop();
  }
});

test('a state file that is not JSON stops the app with a clear error instead of starting empty', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wa-state-bad-'));
  const path = join(dir, 'state.json');
  const { writeFileSync } = await import('node:fs');
  writeFileSync(path, '{broken');
  await assert.rejects(() => createApp(buildConfig({ ...LIVE, WA_STATE_FILE: path })), /cannot be read/);
});

// Running inside someone else's server

test('createFetchHandler serves the app as (Request) => Response, under a base path, with waitUntil for the replies', async () => {
  const { fetchImpl, calls } = stub();
  const app = await createApp(buildConfig(LIVE), { fetchImpl });
  const handler = createFetchHandler(app, { basePath: '/api/whatsapp' });
  const health = await handler(new Request('https://shop.example/api/whatsapp/health'));
  assert.equal(health.status, 200);
  assert.equal((await health.json()).mode, 'live');

  const handshake = await handler(new Request('https://shop.example/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=v&hub.challenge=777'));
  assert.equal(await handshake.text(), '777');

  const raw = JSON.stringify(inbound('wamid.fetch', 'hi'));
  const pending = [];
  const response = await handler(
    new Request('https://shop.example/api/whatsapp/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': signBody(Buffer.from(raw), 'platform-secret') }, body: raw }),
    { waitUntil: (promise) => pending.push(promise) }
  );
  assert.equal(response.status, 200);
  assert.equal(pending.length, 1);
  await Promise.all(pending);
  assert.equal(calls.length, 1);

  const forged = await handler(new Request('https://shop.example/api/whatsapp/webhook', { method: 'POST', headers: { 'x-hub-signature-256': `sha256=${'0'.repeat(64)}` }, body: raw }));
  assert.equal(forged.status, 401);
  await app.stop();
});

test('app.handle mounts under a path in an existing node:http server, the way Express mounts it', async () => {
  const { fetchImpl } = stub();
  const app = await createApp(buildConfig(LIVE), { fetchImpl });
  const host = createServer((req, res) => {
    if (req.url.startsWith('/whatsapp/')) {
      req.url = req.url.slice('/whatsapp'.length);
      return app.handle(req, res);
    }
    res.writeHead(200).end('the rest of the site');
  });
  await new Promise((resolve) => host.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${host.address().port}`;
  try {
    assert.equal(await (await fetch(`${base}/`)).text(), 'the rest of the site');
    assert.equal((await (await fetch(`${base}/whatsapp/health`)).json()).ok, true);
    const raw = Buffer.from(JSON.stringify(inbound('wamid.mounted', 'hi')));
    const response = await fetch(`${base}/whatsapp/webhook`, { method: 'POST', headers: { 'X-Hub-Signature-256': signBody(raw, 'platform-secret') }, body: raw });
    assert.equal(response.status, 200);
  } finally {
    await app.idle();
    await new Promise((resolve) => host.close(resolve));
    await app.stop();
  }
});

test('the package entry point exports the whole public API', () => {
  for (const name of ['createApp', 'buildConfig', 'WhatsAppClient', 'buildMessage', 'parseWebhook', 'verifySignature', 'explainError', 'createStore', 'createFetchHandler', 'generateFlowKeys', 'FlowTokenError', 'startMockGraph']) {
    assert.equal(typeof library[name], 'function', name);
  }
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.equal(pkg.exports['.'].default, './src/index.js');
  assert.ok(existsSync(pkg.types));
});
