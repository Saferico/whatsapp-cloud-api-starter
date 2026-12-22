import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import { signBody } from '../src/webhook.js';

function mockConfig(overrides = {}) {
  return buildConfig({ WA_MODE: 'mock', PORT: '0', ...overrides });
}

let app;
before(async () => {
  app = await createApp(mockConfig());
  await app.start();
});
after(async () => {
  await app.stop();
});

function webhookPayload({ id = 'wamid.in.1', text = 'hi', type = 'text', from = '15550100001', name = 'Nour Hassan' } = {}) {
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'mock-waba',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: { display_phone_number: '15550100000', phone_number_id: app.config.phoneNumberId },
              contacts: [{ profile: { name }, wa_id: from }],
              messages: [
                {
                  from,
                  id,
                  timestamp: String(Math.floor(Date.now() / 1000)),
                  type,
                  ...(type === 'text' ? { text: { body: text } } : {}),
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

async function postWebhook(payload, { signed = true } = {}) {
  const raw = Buffer.from(JSON.stringify(payload));
  const response = await fetch(`${app.url}/webhook`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(signed ? { 'X-Hub-Signature-256': signBody(raw, app.config.appSecret) } : {}),
    },
    body: raw,
  });
  // The webhook answers Meta before it replies, so wait for the reply to go out.
  await app.idle();
  return response;
}

const outbound = () => app.state.events.filter((event) => event.direction === 'out');

test('health answers with the mode, the rule count and the counters', async () => {
  const response = await fetch(`${app.url}/health`);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.mode, 'mock');
  assert.equal(body.rules, app.rules.length);
});

test('the verify-token handshake answers with the challenge as plain text', async () => {
  const response = await fetch(`${app.url}/webhook?hub.mode=subscribe&hub.verify_token=${app.config.verifyToken}&hub.challenge=1158201444`);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '1158201444');

  const wrong = await fetch(`${app.url}/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1158201444`);
  assert.equal(wrong.status, 403);
});

test('a signed webhook gets an answer, and the answer goes out through the Graph call', async () => {
  const before = outbound().length;
  const response = await postWebhook(webhookPayload({ id: 'wamid.signed.1', text: 'Do you deliver to Alexandria?' }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).messages, 1);

  const sent = outbound();
  assert.equal(sent.length, before + 1);
  assert.equal(sent.at(-1).rule, 'delivery');
  assert.match(sent.at(-1).text, /Alexandria and Cairo next day/);
  assert.match(sent.at(-1).messageId, /^wamid\.mock\./);
});

test('the reply is exactly what the mock Graph API received', async () => {
  const response = await fetch(`${app.state.mockGraphUrl}/_requests`);
  const { requests } = await response.json();
  const last = requests.at(-1);
  assert.equal(last.version, app.config.graphVersion);
  assert.equal(last.phoneNumberId, app.config.phoneNumberId);
  assert.equal(last.body.messaging_product, 'whatsapp');
  assert.equal(last.body.type, 'text');
  assert.equal(last.body.to, '15550100001');
  assert.match(last.body.text.body, /Alexandria and Cairo next day/);
  assert.equal(last.authorization, 'Bearer ***', 'the token is not kept in the log');
});

test('an unsigned webhook is refused and produces no send', async () => {
  const before = outbound().length;
  const response = await postWebhook(webhookPayload({ id: 'wamid.unsigned.1' }), { signed: false });
  assert.equal(response.status, 401);
  assert.equal(outbound().length, before);
  assert.ok(app.state.events.some((event) => event.kind === 'rejected'));
});

test('a webhook signed with the wrong secret is refused', async () => {
  const raw = Buffer.from(JSON.stringify(webhookPayload({ id: 'wamid.bad.1' })));
  const response = await fetch(`${app.url}/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': signBody(raw, 'not-the-secret') },
    body: raw,
  });
  assert.equal(response.status, 401);
});

test('Meta retries the same message id: the second delivery is not answered twice', async () => {
  const payload = webhookPayload({ id: 'wamid.dupe.1', text: 'hello' });
  const first = await postWebhook(payload);
  const second = await postWebhook(payload);
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  const replies = app.state.events.filter((event) => event.kind === 'text' && event.messageId && event.rule === 'greeting');
  assert.equal(replies.length, 1);
  assert.ok(app.state.events.some((event) => event.kind === 'duplicate'));
});

test('an order question sends the template, with the parameters filled in', async () => {
  const response = await postWebhook(webhookPayload({ id: 'wamid.template.1', text: 'order status please' }));
  assert.equal(response.status, 200);
  const requests = (await (await fetch(`${app.state.mockGraphUrl}/_requests`)).json()).requests;
  const template = requests.at(-1).body;
  assert.equal(template.type, 'template');
  assert.equal(template.template.name, 'order_update');
  assert.deepEqual(template.template.components[0].parameters.map((p) => p.text), ['Nour', '#1042', 'out for delivery today']);
});

test('a photo is acknowledged by the media rule, not the text fallback', async () => {
  const response = await postWebhook(webhookPayload({ id: 'wamid.image.1', type: 'image' }));
  assert.equal(response.status, 200);
  assert.equal(outbound().at(-1).rule, 'media-received');
});

test('POST /api/send sends a text without a webhook', async () => {
  const response = await fetch(`${app.url}/api/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ to: '15550100002', text: 'Your order is on the way.' }),
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.match(body.messageId, /^wamid\.mock\./);
});

test('POST /api/send-template sends a template', async () => {
  const response = await fetch(`${app.url}/api/send-template`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ to: '15550100002', name: 'hello_world', language: 'en_US' }),
  });
  assert.equal(response.status, 200);
  const requests = (await (await fetch(`${app.state.mockGraphUrl}/_requests`)).json()).requests;
  assert.equal(requests.at(-1).body.type, 'template');
});

test('a bad recipient is a 400 from the API, with the reason, and nothing is sent', async () => {
  const before = (await (await fetch(`${app.state.mockGraphUrl}/_requests`)).json()).count;
  const response = await fetch(`${app.url}/api/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ to: '+15550100002', text: 'hi' }),
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /digits only/);
  const after = (await (await fetch(`${app.state.mockGraphUrl}/_requests`)).json()).count;
  assert.equal(after, before);
});

test('an admin token, when set, is required on the send endpoints', async () => {
  const guarded = await createApp(mockConfig({ ADMIN_TOKEN: 'secret-admin-token' }));
  await guarded.start();
  try {
    const refused = await fetch(`${guarded.url}/api/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: '15550100002', text: 'hi' }),
    });
    assert.equal(refused.status, 401);
    const allowed = await fetch(`${guarded.url}/api/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret-admin-token' },
      body: JSON.stringify({ to: '15550100002', text: 'hi' }),
    });
    assert.equal(allowed.status, 200);
  } finally {
    await guarded.stop();
  }
});

test('a body over the limit is refused with 413', async () => {
  const small = await createApp(mockConfig({ WA_BODY_LIMIT: '200' }));
  await small.start();
  try {
    const response = await fetch(`${small.url}/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': 'sha256=00' },
      body: 'x'.repeat(2000),
    }).catch((error) => ({ status: 0, error }));
    assert.ok(response.status === 413 || response.status === 0, `expected 413 or a dropped socket, got ${response.status}`);
  } finally {
    await small.stop();
  }
});

test('a rules file with no catch-all leaves unmatched messages alone', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wa-rules-'));
  const path = join(dir, 'rules.json');
  writeFileSync(path, JSON.stringify({ rules: [{ name: 'only', match: { equals_any: ['yes'] }, reply: { kind: 'text', text: 'ok' } }] }));

  const narrow = await createApp(mockConfig({ WA_RULES: path }));
  await narrow.start();
  try {
    const raw = Buffer.from(
      JSON.stringify({
        entry: [
          {
            changes: [
              {
                value: {
                  contacts: [{ profile: { name: 'Nour' }, wa_id: '15550100001' }],
                  messages: [{ from: '15550100001', id: 'wamid.narrow.1', timestamp: '1', type: 'text', text: { body: 'maybe' } }],
                },
              },
            ],
          },
        ],
      })
    );
    const response = await fetch(`${narrow.url}/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': signBody(raw, narrow.config.appSecret) },
      body: raw,
    });
    assert.equal(response.status, 200);
    await narrow.idle();
    assert.equal(narrow.state.counts.unmatched, 1);
    assert.equal(narrow.state.events.filter((event) => event.direction === 'out').length, 0);
  } finally {
    await narrow.stop();
  }
});

test('the inspector state carries the events the page draws', async () => {
  const state = await (await fetch(`${app.url}/mock/state`)).json();
  assert.equal(state.mode, 'mock');
  assert.ok(state.events.length > 0);
  assert.ok(state.events.every((event) => typeof event.seq === 'number'));
  assert.ok(state.rules.some((rule) => rule.name === 'delivery'));
  assert.ok(state.graphRequests.length > 0);
});

test('the inspector page is served in mock mode only', async () => {
  const page = await fetch(`${app.url}/`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /WhatsApp Cloud API starter/);
  assert.match(html, /mock mode/);
});
