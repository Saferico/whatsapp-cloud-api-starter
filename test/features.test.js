import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import { parseWebhook, signBody } from '../src/webhook.js';
import { buildMessage, LIMITS, ValidationError } from '../src/messages.js';
import { GraphError, WhatsAppClient, mediaKindOf } from '../src/whatsapp.js';
import { startMockGraph } from '../src/mock-graph.js';
import { buildReply, matchRule, sendable, validateRules } from '../src/rules.js';
import { onMessage as exampleHandler } from '../examples/handler.mjs';

const TO = '15550100001';
const rules = validateRules(JSON.parse(readFileSync('config/rules.json', 'utf8')));
const rejects = (reply, pattern) => assert.throws(() => buildMessage(TO, reply), (e) => e instanceof ValidationError && pattern.test(e.message));

// Builders: Meta's limits, checked before anything is sent

test('reply buttons: up to three, titles up to 20 characters, ids and titles unique', () => {
  const ok = buildMessage(TO, { kind: 'buttons', text: 'Pick one', header: 'Nile Home', footer: 'Thanks', buttons: [{ id: 'a', title: 'Delivery' }, { id: 'b', title: 'Hours' }] });
  assert.equal(ok.type, 'interactive');
  assert.equal(ok.interactive.type, 'button');
  assert.deepEqual(ok.interactive.header, { type: 'text', text: 'Nile Home' });
  assert.deepEqual(ok.interactive.action.buttons[0], { type: 'reply', reply: { id: 'a', title: 'Delivery' } });
  const four = [1, 2, 3, 4].map((n) => ({ id: `b${n}`, title: `B${n}` }));
  rejects({ kind: 'buttons', text: 'x', buttons: four }, /1 to 3/);
  rejects({ kind: 'buttons', text: 'x', buttons: [{ id: 'a', title: 'x'.repeat(21) }] }, /21 characters, Meta allows 20/);
  rejects({ kind: 'buttons', text: 'x', buttons: [{ id: 'a', title: 'One' }, { id: 'a', title: 'Two' }] }, /used twice/);
  rejects({ kind: 'buttons', text: 'x', buttons: [{ id: ' a', title: 'One' }] }, /start or end with a space/);
  rejects({ kind: 'buttons', text: 'x'.repeat(LIMITS.buttonsBody + 1), buttons: [{ id: 'a', title: 'One' }] }, /Meta allows 1024/);
});

test('a media header on reply buttons takes an image by link', () => {
  const msg = buildMessage(TO, { kind: 'buttons', text: 'Like it?', header: { type: 'image', link: 'https://example.com/sofa.jpg' }, buttons: [{ id: 'y', title: 'Yes' }] });
  assert.deepEqual(msg.interactive.header, { type: 'image', image: { link: 'https://example.com/sofa.jpg' } });
});

test('list messages: ten rows across all sections, row and section titles up to 24, descriptions up to 72', () => {
  const ok = buildMessage(TO, { kind: 'list', text: 'Menu', button: 'Browse', sections: [{ title: 'A', rows: [{ id: 'r1', title: 'One', description: 'first' }] }, { title: 'B', rows: [{ id: 'r2', title: 'Two' }] }] });
  assert.equal(ok.interactive.type, 'list');
  assert.equal(ok.interactive.action.button, 'Browse');
  assert.deepEqual(ok.interactive.action.sections[1], { title: 'B', rows: [{ id: 'r2', title: 'Two' }] });
  const rows = (n, prefix) => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, title: `Row ${i}` }));
  rejects({ kind: 'list', text: 'x', button: 'Go', sections: [{ title: 'A', rows: rows(6, 'a') }, { title: 'B', rows: rows(5, 'b') }] }, /10 rows across all its sections, this one has 11/);
  rejects({ kind: 'list', text: 'x', button: 'Go', sections: [{ rows: rows(1, 'a') }, { rows: rows(1, 'b') }] }, /sections\[0\]\.title is required/);
  rejects({ kind: 'list', text: 'x', button: 'Go', sections: [{ rows: [{ id: 'a', title: 'A', description: 'd'.repeat(73) }] }] }, /Meta allows 72/);
  rejects({ kind: 'list', text: 'x', button: 'Go', sections: [{ rows: [{ id: 'a', title: 'A' }, { id: 'a', title: 'B' }] }] }, /row id "a" is used twice/);
});

test('a CTA URL button needs an https link and a label up to 20 characters', () => {
  const ok = buildMessage(TO, { kind: 'cta_url', text: 'See the range', label: 'Open the shop', url: 'https://example.com/shop' });
  assert.deepEqual(ok.interactive.action, { name: 'cta_url', parameters: { display_text: 'Open the shop', url: 'https://example.com/shop' } });
  rejects({ kind: 'cta_url', text: 'x', label: 'Open', url: 'http://example.com' }, /https/);
  rejects({ kind: 'cta_url', text: 'x', label: 'x'.repeat(21), url: 'https://example.com' }, /Meta allows 20/);
});

test('media: exactly one of id or link, https links only, captions only where Meta takes them', () => {
  assert.deepEqual(buildMessage(TO, { kind: 'image', link: 'https://example.com/a.jpg', caption: 'Our sofa' }).image, { link: 'https://example.com/a.jpg', caption: 'Our sofa' });
  assert.deepEqual(buildMessage(TO, { kind: 'document', id: '123456', filename: 'invoice.pdf' }).document, { id: '123456', filename: 'invoice.pdf' });
  rejects({ kind: 'image' }, /exactly one of "id"/);
  rejects({ kind: 'image', id: '1', link: 'https://example.com/a.jpg' }, /exactly one/);
  rejects({ kind: 'image', link: 'http://example.com/a.jpg' }, /https/);
  rejects({ kind: 'audio', id: '1', caption: 'hi' }, /cannot carry a caption/);
  rejects({ kind: 'image', id: '1', filename: 'a.jpg' }, /only a document takes a filename/);
});

test('location, reaction and quoting a message', () => {
  assert.deepEqual(buildMessage(TO, { kind: 'location', latitude: 31.2, longitude: 29.9, name: 'Shop' }).location, { latitude: 31.2, longitude: 29.9, name: 'Shop' });
  rejects({ kind: 'location', latitude: 91, longitude: 0 }, /latitude/);
  assert.deepEqual(buildMessage(TO, { kind: 'reaction', messageId: 'wamid.X', emoji: '👍' }).reaction, { message_id: 'wamid.X', emoji: '👍' });
  assert.deepEqual(buildMessage(TO, { kind: 'text', text: 'Yes', replyTo: 'wamid.Q' }).context, { message_id: 'wamid.Q' });
  rejects({ kind: 'carousel' }, /message kind must be one of/);
});

test('mediaKindOf maps Meta\'s accepted types and nothing else', () => {
  assert.equal(mediaKindOf('image/jpeg'), 'image');
  assert.equal(mediaKindOf('application/pdf'), 'document');
  assert.equal(mediaKindOf('image/webp'), 'sticker');
  assert.equal(mediaKindOf('image/gif'), null);
});

// Media over the mock Graph API, end to end

let graph;
let client;
before(async () => {
  graph = await startMockGraph();
  client = new WhatsAppClient({ accessToken: 'tok', phoneNumberId: '100000000000001', graphBaseUrl: graph.url });
});
after(async () => {
  await graph.close();
});

test('upload, look up, download and delete a file, with the sha256 checked', async () => {
  const bytes = Buffer.from('%PDF-1.4\n% invoice 1042\n%%EOF\n');
  const { id, kind } = await client.uploadMedia(bytes, { mimeType: 'application/pdf', filename: 'invoice.pdf' });
  assert.equal(kind, 'document');
  const meta = await client.getMedia(id);
  assert.equal(meta.mimeType, 'application/pdf');
  assert.equal(meta.fileSize, bytes.length);
  const file = await client.downloadMedia(id);
  assert.deepEqual(file.buffer, bytes);
  const sent = await client.sendDocument(TO, { id, filename: 'invoice.pdf', caption: 'Your invoice' });
  assert.match(sent.messageId, /^wamid\.mock\./);
  assert.equal(await client.deleteMedia(id), true);
  await assert.rejects(() => client.getMedia(id), GraphError);
});

test('uploads are refused locally when Meta would refuse them', async () => {
  await assert.rejects(() => client.uploadMedia(Buffer.from('gif'), { mimeType: 'image/gif' }), /does not accept/);
  await assert.rejects(() => client.uploadMedia(Buffer.alloc(0), { mimeType: 'image/png' }), /empty/);
  await assert.rejects(() => client.uploadMedia(Buffer.alloc(600 * 1024), { mimeType: 'image/webp' }), /sticker can be/);
  await assert.rejects(() => client.uploadMedia('not bytes', { mimeType: 'image/png' }), /Buffer/);
});

test('sending an unknown media id fails the way Meta fails', async () => {
  await assert.rejects(() => client.sendImage(TO, { id: '9999999999' }), (e) => e instanceof GraphError && e.code === 131053);
});

function scriptedFetch(steps) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    const step = steps[Math.min(calls.length - 1, steps.length - 1)];
    const headers = new Headers(step.headers ?? {});
    const body = step.bytes ?? JSON.stringify(step.body ?? {});
    return {
      ok: step.status >= 200 && step.status < 300,
      status: step.status,
      headers,
      text: async () => (typeof body === 'string' ? body : body.toString()),
      arrayBuffer: async () => (typeof body === 'string' ? Buffer.from(body) : body),
    };
  };
  return { fetchImpl, calls };
}

test('the access token never goes to a download URL outside Meta\'s hosts', async () => {
  const { fetchImpl, calls } = scriptedFetch([{ status: 200, body: { url: 'https://attacker.example/x', mime_type: 'image/png', sha256: 'aa', file_size: 1 } }]);
  const c = new WhatsAppClient({ accessToken: 'tok', phoneNumberId: '1', fetchImpl });
  await assert.rejects(() => c.downloadMedia('123'), /refusing to send the access token to attacker\.example/);
  assert.equal(calls.length, 1, 'only the lookup ran');
});

test('a download whose bytes do not match Meta\'s sha256 is refused, and so is one over the size cap', async () => {
  const lookup = { status: 200, body: { url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1', mime_type: 'image/png', sha256: '0'.repeat(64), file_size: 3 } };
  const bad = scriptedFetch([lookup, { status: 200, bytes: Buffer.from('abc') }]);
  await assert.rejects(() => new WhatsAppClient({ accessToken: 't', phoneNumberId: '1', fetchImpl: bad.fetchImpl }).downloadMedia('123'), /do not match the sha256/);
  const big = scriptedFetch([{ ...lookup, body: { ...lookup.body, file_size: 5000 } }]);
  await assert.rejects(() => new WhatsAppClient({ accessToken: 't', phoneNumberId: '1', fetchImpl: big.fetchImpl }).downloadMedia('123', { maxBytes: 1000 }), /over the 1000 byte limit/);
});

test('a rate limit is retried after Retry-After, and a real error is not retried', async () => {
  const limited = scriptedFetch([
    { status: 429, headers: { 'retry-after': '0.01' }, body: { error: { message: 'Rate limit hit', code: 130429 } } },
    { status: 200, body: { messages: [{ id: 'wamid.after.retry' }] } },
  ]);
  const c = new WhatsAppClient({ accessToken: 't', phoneNumberId: '1', fetchImpl: limited.fetchImpl, retryBaseMs: 1 });
  assert.equal((await c.sendText(TO, 'hi')).messageId, 'wamid.after.retry');
  assert.equal(limited.calls.length, 2);

  const refused = scriptedFetch([{ status: 400, body: { error: { message: 'Invalid parameter', code: 100 } } }]);
  await assert.rejects(() => new WhatsAppClient({ accessToken: 't', phoneNumberId: '1', fetchImpl: refused.fetchImpl, retryBaseMs: 1 }).sendText(TO, 'hi'), /Invalid parameter/);
  assert.equal(refused.calls.length, 1);

  const always = scriptedFetch([{ status: 400, body: { error: { message: 'Too many calls', code: 80007 } } }]);
  await assert.rejects(() => new WhatsAppClient({ accessToken: 't', phoneNumberId: '1', fetchImpl: always.fetchImpl, retryBaseMs: 1, maxRetries: 2 }).sendText(TO, 'hi'), /Too many calls/);
  assert.equal(always.calls.length, 3, 'one try and two retries');
});

// The webhook parser

test('parseWebhook reads button and list replies by id, media, location and the quoted message', () => {
  const value = (message) => ({ entry: [{ changes: [{ value: { metadata: { phone_number_id: '1' }, messages: [{ from: TO, id: 'm', timestamp: '1', ...message }] } }] }] });
  const [button] = parseWebhook(value({ type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'delivery', title: 'Delivery' } } })).messages;
  assert.equal(button.replyId, 'delivery');
  assert.equal(button.text, 'Delivery');
  const [row] = parseWebhook(value({ type: 'interactive', interactive: { type: 'list_reply', list_reply: { id: 'cat_beds', title: 'Beds' } } })).messages;
  assert.equal(row.replyId, 'cat_beds');
  const [quick] = parseWebhook(value({ type: 'button', button: { payload: 'STOP', text: 'Stop promotions' } })).messages;
  assert.equal(quick.replyId, 'STOP');
  const [photo] = parseWebhook(value({ type: 'image', image: { id: '777', mime_type: 'image/jpeg', sha256: 'abc', caption: 'my sofa' }, context: { id: 'wamid.prev' } })).messages;
  assert.deepEqual(photo.media, { kind: 'image', id: '777', mimeType: 'image/jpeg', sha256: 'abc', caption: 'my sofa', filename: '', voice: false });
  assert.equal(photo.text, 'my sofa');
  assert.equal(photo.replyTo, 'wamid.prev');
  const [pin] = parseWebhook(value({ type: 'location', location: { latitude: 30.04, longitude: 31.23, name: 'Tahrir' } })).messages;
  assert.deepEqual(pin.location, { latitude: 30.04, longitude: 31.23, name: 'Tahrir', address: '' });
});

// Rules

test('a tapped button is matched by its id, so the menu works in every language', () => {
  const tap = { id: 'm1', from: TO, name: 'Nour', type: 'interactive', text: 'التوصيل', replyId: 'delivery' };
  assert.equal(matchRule(rules, tap).name, 'delivery');
  const menu = matchRule(rules, { id: 'm2', from: TO, name: 'Nour', type: 'text', text: 'menu' });
  const reply = sendable(buildReply(menu, { id: 'm2', from: TO, name: 'Nour' }), { id: 'm2' });
  assert.equal(reply.kind, 'buttons');
  assert.equal(reply.text, 'Hi Nour, what can I help with?');
  assert.deepEqual(reply.buttons.map((b) => b.id), ['delivery', 'hours', 'order']);
});

test('a list row picked from the catalog answers with a link button that quotes the message', () => {
  const pick = { id: 'wamid.pick', from: TO, name: 'Nour', type: 'interactive', text: 'Beds', replyId: 'cat_beds' };
  const rule = matchRule(rules, pick);
  assert.equal(rule.name, 'catalog-pick');
  const reply = sendable(buildReply(rule, pick), pick);
  assert.equal(reply.url, 'https://example.com/shop?section=cat_beds');
  assert.equal(reply.replyTo, 'wamid.pick');
});

test('the rules file is checked against Meta\'s limits at start-up', () => {
  const bad = (reply) => () => validateRules({ rules: [{ name: 'x', match: { always: true }, reply }] });
  assert.throws(bad({ kind: 'buttons', text: 'x', buttons: [{ id: 'a', title: 'A title that is too long' }] }), /not a message Meta would accept: .*Meta allows 20/);
  assert.throws(bad({ kind: 'cta_url', text: 'x', label: 'Go', url: 'http://plain.example' }), /https/);
  assert.throws(bad({ kind: 'text', text: 'x', quote: 'yes' }), /quote must be true or false/);
  const reaction = validateRules({ rules: [{ name: 'like', match: { always: true }, reply: { kind: 'reaction', emoji: '❤️' } }] });
  assert.deepEqual(sendable(buildReply(reaction[0], { id: 'wamid.L', from: TO }), { id: 'wamid.L' }), { kind: 'reaction', emoji: '❤️', messageId: 'wamid.L' });
});

// The app, end to end in mock mode

async function mockApp(options) {
  const app = await createApp(buildConfig({ WA_MODE: 'mock', PORT: '0' }), options);
  await app.start();
  return app;
}

async function inbound(app, body) {
  const response = await fetch(`${app.url}/mock/inbound`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return response.json();
}

const lastGraph = async (app) => (await (await fetch(`${app.state.mockGraphUrl}/_requests`)).json()).requests.at(-1);

test('the menu goes out as buttons, and a tap on one is answered by the matching rule', async () => {
  const app = await mockApp();
  try {
    await inbound(app, { text: 'menu' });
    assert.equal((await lastGraph(app)).body.interactive.type, 'button');
    await inbound(app, { type: 'interactive', replyId: 'hours', text: 'Opening hours' });
    const reply = await lastGraph(app);
    assert.match(reply.body.text.body, /Saturday to Thursday/);
    assert.equal(app.state.events.filter((e) => e.direction === 'out').at(-1).rule, 'opening-hours');
  } finally {
    await app.stop();
  }
});

test('a photo from the customer reaches the code handler, which downloads it and reacts', async () => {
  const app = await mockApp({ onMessage: exampleHandler });
  try {
    await inbound(app, { type: 'image', caption: 'is this in stock?' });
    const sent = app.state.events.filter((e) => e.direction === 'out');
    assert.deepEqual(sent.map((e) => e.kind), ['reaction', 'text']);
    assert.match(sent[1].text, /Got your image/);
    assert.ok(app.state.events.some((e) => e.kind === 'media' && /downloaded \d+ bytes of image\/png/.test(e.text)));
  } finally {
    await app.stop();
  }
});

test('the code handler can hand a message back to the rules, and a handler that throws does not leave the customer unanswered', async () => {
  const app = await mockApp({
    onMessage: async (message) => {
      if (message.text === 'boom') throw new Error('handler bug');
      return message.text === 'quiet' ? null : undefined;
    },
  });
  try {
    await inbound(app, { text: 'hi' });
    assert.equal(app.state.events.filter((e) => e.direction === 'out').at(-1).rule, 'greeting');
    const before = app.state.counts.replied;
    await inbound(app, { text: 'quiet' });
    assert.equal(app.state.counts.replied, before);
    await inbound(app, { text: 'boom' });
    assert.equal(app.state.counts.replied, before + 1);
    assert.ok(app.state.events.some((e) => e.kind === 'error' && /handler bug/.test(e.text)));
  } finally {
    await app.stop();
  }
});

test('POST /api/messages sends any kind, refuses a bad one with 400, and knows a closed 24-hour window', async () => {
  const app = await mockApp();
  const post = (body) => fetch(`${app.url}/api/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    const ok = await post({ to: TO, message: { kind: 'list', text: 'Menu', button: 'Open', sections: [{ rows: [{ id: 'a', title: 'A' }] }] } });
    assert.equal(ok.status, 200);
    assert.equal((await lastGraph(app)).body.interactive.type, 'list');
    const bad = await post({ to: TO, message: { kind: 'buttons', text: 'x', buttons: [] } });
    assert.equal(bad.status, 400);
    app.state.windows.set('15550100009', Date.now() - 25 * 60 * 60 * 1000);
    const closed = await post({ to: '15550100009', message: { kind: 'text', text: 'hello again' } });
    assert.equal(closed.status, 409);
    assert.match((await closed.json()).error, /template/);
    const template = await post({ to: '15550100009', message: { kind: 'template', name: 'order_update' } });
    assert.equal(template.status, 200);
  } finally {
    await app.stop();
  }
});

test('WA_HANDLER loads a code handler module when the server starts', async () => {
  const { spawn } = await import('node:child_process');
  const child = spawn(process.execPath, ['src/server.js', '--mock'], { env: { ...process.env, PORT: '0', WA_HANDLER: 'examples/handler.mjs' } });
  let out = '';
  child.stdout.on('data', (chunk) => { out += chunk; });
  try {
    for (let i = 0; i < 100 && !out.includes('code handler'); i += 1) await new Promise((r) => setTimeout(r, 20));
    assert.match(out, /code handler\s+examples\/handler\.mjs/);
  } finally {
    child.kill();
  }
});
