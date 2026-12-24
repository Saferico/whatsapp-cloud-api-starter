import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { buildConfig, ConfigError } from '../src/config.js';
import { createApp } from '../src/app.js';
import { signBody } from '../src/webhook.js';
import { buildMessage, ValidationError } from '../src/messages.js';
import { matchRule, buildReply, validateRules, RulesError } from '../src/rules.js';
import { isOpen, nextOpening, parseBusinessHours } from '../src/hours.js';
import { parseCsv, planBroadcast, normalizeNumber } from '../src/broadcast.js';
import { createStore } from '../src/store.js';
import { readFileSync } from 'node:fs';

const TO = '15550100001';
const ADMIN = 'ops-admin-token';
const LIVE = { WA_MODE: 'live', PORT: '0', WA_VERIFY_TOKEN: 'v', WA_APP_SECRET: 'ops-secret', WA_ACCESS_TOKEN: 'a', WA_PHONE_NUMBER_ID: '100000000000001', WA_MAX_SENDS_PER_SECOND: '0', ADMIN_TOKEN: ADMIN };
const auth = { Authorization: `Bearer ${ADMIN}`, 'Content-Type': 'application/json' };

// Thursday 24 December 2026: 07:30 UTC is 09:30 in Cairo (closed), 12:00 UTC is 14:00 (open).
const CLOSED = new Date('2026-12-24T07:30:00Z');
const OPEN = new Date('2026-12-24T12:00:00Z');
const CAIRO = { timezone: 'Africa/Cairo', week: { sat: '10:00-22:00', sun: '10:00-22:00', mon: '10:00-22:00', tue: '10:00-22:00', wed: '10:00-22:00', thu: '10:00-22:00', fri: '14:00-22:00' }, closed_on: ['2027-01-07'] };

function stub({ fail } = {}) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    if (!String(url).includes('graph')) return globalThis.fetch(url, options);
    calls.push({ url, body: JSON.parse(options.body) });
    const error = fail?.(calls.length, JSON.parse(options.body));
    if (error) return { ok: false, status: 400, headers: new Headers(), text: async () => JSON.stringify({ error }) };
    return { ok: true, status: 200, headers: new Headers(), text: async () => JSON.stringify({ messages: [{ id: `wamid.o.${calls.length}` }] }) };
  };
  return { fetchImpl, calls };
}

let seq = 0;
const inbound = (text, from = TO, extra = {}) => ({
  object: 'whatsapp_business_account',
  entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '100000000000001' }, contacts: [{ wa_id: from, profile: { name: 'Nour Hassan' } }], messages: [{ from, id: `wamid.in.${(seq += 1)}`, timestamp: '1', type: 'text', text: { body: text }, ...extra }] } }] }],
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

const api = (app, method, path, body) =>
  fetch(`${app.url}${path}`, { method, headers: auth, ...(body ? { body: JSON.stringify(body) } : {}) }).then(async (r) => ({ status: r.status, body: await r.json() }));

const texts = (calls) => calls.map((c) => c.body.text?.body ?? c.body.type);

// Business hours

test('business hours are read in the shop\'s time zone, with days off and the next opening in English and Arabic', () => {
  const hours = parseBusinessHours(CAIRO);
  assert.equal(isOpen(hours, CLOSED), false);
  assert.equal(isOpen(hours, OPEN), true);
  assert.deepEqual(nextOpening(hours, CLOSED), { now: false, day: 'thu', date: '2026-12-24', time: '10:00', en: 'today at 10:00', ar: 'النهارده الساعة 10:00' });
  // Thursday 23:00 in Cairo: closed, and Friday opens at 14:00.
  assert.equal(nextOpening(hours, new Date('2026-12-24T21:00:00Z')).en, 'tomorrow at 14:00');
  // 7 January 2027 is a day off: on the evening before, the next opening skips it.
  const eve = new Date('2027-01-06T21:00:00Z');
  assert.equal(isOpen(hours, new Date('2027-01-07T12:00:00Z')), false);
  assert.deepEqual([nextOpening(hours, eve).date, nextOpening(hours, eve).en], ['2027-01-08', 'Fri at 14:00']);
  assert.equal(nextOpening(hours, OPEN).now, true);
  const split = parseBusinessHours({ timezone: 'UTC', week: { mon: '09:00-13:00, 16:00-20:00' } });
  assert.equal(isOpen(split, new Date('2026-12-21T14:00:00Z')), false);
  assert.equal(nextOpening(split, new Date('2026-12-21T14:00:00Z')).time, '16:00');
});

test('bad business hours fail with the reason, not at the first message', () => {
  assert.throws(() => parseBusinessHours({ timezone: 'Mars/Olympus', week: { mon: '09:00-17:00' } }), /not a time zone/);
  assert.throws(() => parseBusinessHours({ week: { monday: '09:00-17:00' } }), /unknown day/);
  assert.throws(() => parseBusinessHours({ week: { mon: '22:00-02:00' } }), /crosses midnight/);
  assert.throws(() => parseBusinessHours({ week: { mon: '9am-5pm' } }), /09:30/);
  assert.throws(() => parseBusinessHours({ week: { mon: 'closed' } }), /no open day/);
  assert.throws(() => validateRules({ rules: [{ name: 'x', match: { always: true, hours: 'closed' }, reply: { kind: 'text', text: 'shut' } }] }), (error) => error instanceof RulesError && /business_hours/.test(error.message));
  assert.throws(() => validateRules({ business_hours: CAIRO, rules: [{ name: 'x', match: { always: true, hours: 'later' }, reply: { kind: 'text', text: 'shut' } }] }), /"open" or "closed"/);
});

test('the shipped rules answer "human" differently when the shop is closed, with the next opening filled in', () => {
  const rules = validateRules(JSON.parse(readFileSync('config/rules.json', 'utf8')));
  const message = { type: 'text', text: 'can I talk to a human', from: TO, name: 'Nour' };
  const closed = matchRule(rules, message, { now: CLOSED });
  assert.equal(closed.name, 'human-handoff-closed');
  assert.equal(closed.handoff, true);
  assert.match(buildReply(closed, message, { now: CLOSED }).text, /back today at 10:00 \(Cairo time\).*راجع النهارده الساعة 10:00/s);
  assert.equal(matchRule(rules, message, { now: OPEN }).name, 'human-handoff');
});

// Handoff to a person

test('a handoff rule passes the chat to a person: the bot stays quiet, the team reads and answers, then gives it back', async () => {
  const { fetchImpl, calls } = stub();
  const app = await live({}, { fetchImpl, now: () => OPEN });
  try {
    await post(app, inbound('I want a human'));
    assert.deepEqual(texts(calls), ['Of course. I have passed this to the team, and a person will reply here. I will stay out of the way until they are done.']);
    await post(app, inbound('hello? anyone?'));
    await post(app, inbound('hi'));
    assert.equal(calls.length, 1, 'no rule answers while a person has the chat');

    const list = await api(app, 'GET', '/api/conversations');
    assert.equal(list.body.conversations.length, 1);
    assert.deepEqual([list.body.conversations[0].reason, list.body.conversations[0].unread, list.body.conversations[0].last.text], ['human-handoff', 3, 'hi']);

    const reply = await api(app, 'POST', `/api/conversations/${TO}/reply`, { text: 'Hi Nour, Sara from the team here.' });
    assert.equal(reply.status, 200);
    const one = await api(app, 'GET', `/api/conversations/${TO}`);
    assert.deepEqual(one.body.conversation.messages.map((m) => m.from), ['customer', 'bot', 'customer', 'customer', 'team']);
    assert.equal(one.body.conversation.unread, 0);

    assert.equal((await api(app, 'POST', `/api/conversations/${TO}/resume`, { text: 'Anything else, just ask.' })).status, 200);
    await post(app, inbound('hi'));
    assert.deepEqual(texts(calls).slice(1), ['Hi Nour, Sara from the team here.', 'Anything else, just ask.', 'Hi Nour! You are through to Nile Home. Ask me about delivery, opening hours, or an order.']);
    assert.equal((await api(app, 'POST', `/api/conversations/${TO}/resume`, {})).status, 404);
  } finally {
    await app.stop();
  }
});

test('STOP still works while a person has the chat, and your code can hand a chat over with ctx.handoff', async () => {
  const { fetchImpl, calls } = stub();
  const onMessage = async (message, { handoff, isOpen: open }) => {
    if (message.text === 'vip') {
      handoff('VIP customer');
      return { kind: 'text', text: open ? 'Connecting you to your account manager.' : 'closed' };
    }
    return undefined;
  };
  const app = await live({}, { fetchImpl, onMessage, now: () => OPEN });
  try {
    await post(app, inbound('vip'));
    assert.equal(app.store.handoffOf(TO).reason, 'VIP customer');
    await post(app, inbound('stop'));
    assert.ok(app.store.optOuts.has(TO));
    assert.deepEqual(texts(calls), ['Connecting you to your account manager.', app.config.optOutReply]);
  } finally {
    await app.stop();
  }
});

test('a handoff that nobody on the team touches ends after WA_HANDOFF_TTL, and the bot answers again', async () => {
  const store = createStore({ handoffTtlMs: 5 });
  store.handoff(TO, { reason: 'test' });
  assert.ok(store.handoffOf(TO));
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(store.handoffOf(TO), null);
  assert.equal(store.handoffs.size, 0);
});

test('the conversation API is shut without the admin token', async () => {
  const app = await live({}, { fetchImpl: stub().fetchImpl });
  try {
    const response = await fetch(`${app.url}/api/conversations`);
    assert.equal(response.status, 401);
    assert.equal((await fetch(`${app.url}/metrics`)).status, 401);
    assert.equal((await fetch(`${app.url}/api/broadcasts`, { method: 'POST', body: '{}' })).status, 401);
  } finally {
    await app.stop();
  }
});

// Broadcasts

test('the CSV reader handles quotes, commas and line breaks inside fields, CRLF, and a byte-order mark', () => {
  const rows = parseCsv('\uFEFFto,name,note\r\n15550100001,"Salma, Jr.","said ""hi""\nthen left"\r\n\r\n+1 555 010 0002,Omar,\n');
  assert.deepEqual(rows, [
    { to: '15550100001', name: 'Salma, Jr.', note: 'said "hi"\nthen left' },
    { to: '+1 555 010 0002', name: 'Omar', note: '' },
  ]);
  assert.throws(() => parseCsv('name\nNour'), /"to" column/);
  assert.throws(() => parseCsv('to\n"15550100001'), /inside a quoted field/);
  assert.equal(normalizeNumber('+20 100-123 4567'), '201001234567');
  assert.equal(normalizeNumber('0020 100 123 4567'), '201001234567');
});

test('a broadcast plan leaves out bad numbers, repeats, opted-out customers and rows a column is missing from', () => {
  const plan = planBroadcast(
    { template: { name: 'order_update', bodyParams: ['{{name}}', '{{order}}'] }, csv: readFileSync('examples/broadcast.csv', 'utf8') + '15550100009,Lina,\n15550100008,Rami,#1046\n' },
    { isOptedOut: (to) => to === '15550100008' }
  );
  assert.equal(plan.total, 7);
  assert.deepEqual(plan.send.map((s) => s.to), ['15550100001', '15550100002', '15550100003']);
  assert.deepEqual(plan.send[2].message.bodyParams, ['Salma, Jr.', '#1044']);
  assert.deepEqual(plan.skipped, { invalid: ['not-a-number'], duplicate: ['15550100001'], optedOut: ['15550100008'], missing: ['15550100009'] });
  assert.throws(() => planBroadcast({ template: {}, recipients: [{ to: TO }] }), /template\.name/);
  assert.throws(() => planBroadcast({ template: { name: 'x' } }), /recipients/);
});

test('POST /api/broadcasts sends a template to each customer, honours STOP, and reports delivery and failures with reasons', async () => {
  const { fetchImpl, calls } = stub({ fail: (n, body) => (body.to === '15550100003' ? { message: 'Not a WhatsApp user', code: 131026 } : null) });
  const app = await live({}, { fetchImpl, now: () => OPEN });
  try {
    await post(app, inbound('stop', '15550100004'));
    const recipients = ['15550100001', '15550100002', '15550100003', '15550100004'].map((to, i) => ({ to, name: `N${i}` }));

    const dry = await api(app, 'POST', '/api/broadcasts', { template: { name: 'order_update', bodyParams: ['{{name}}', '#1', 'packed'] }, recipients, dryRun: true });
    assert.deepEqual([dry.status, dry.body.queued, dry.body.skipped.optedOut], [200, 3, ['15550100004']]);
    assert.equal(dry.body.first.template.components[0].parameters[0].text, 'N0');
    const sentBefore = calls.length;

    const started = await api(app, 'POST', '/api/broadcasts', { template: { name: 'order_update', bodyParams: ['{{name}}', '#1', 'packed'] }, recipients });
    assert.equal(started.status, 202);
    const job = app.broadcasts.get(started.body.broadcast.id);
    await job.done;
    assert.equal(calls.length - sentBefore, 3);

    const [first] = job.messageIds;
    await post(app, statusWebhook(first, 'delivered'));
    await post(app, statusWebhook(first, 'read'));
    const view = (await api(app, 'GET', `/api/broadcasts/${job.id}`)).body.broadcast;
    assert.deepEqual([view.state, view.sent, view.failed, view.delivery.read, view.delivery.accepted], ['done', 2, 1, 1, 1]);
    assert.deepEqual(view.errors.map((e) => [e.code, e.count, e.title]), [[131026, 1, 'Message undeliverable']]);
    assert.equal((await api(app, 'GET', '/api/broadcasts')).body.broadcasts.length, 1);
  } finally {
    await app.stop();
  }
});

test('a broadcast with a template Meta would refuse fails before the first message goes', async () => {
  const { fetchImpl, calls } = stub();
  const app = await live({}, { fetchImpl });
  try {
    const bad = await api(app, 'POST', '/api/broadcasts', { template: { name: 'Order Update!' }, recipients: [{ to: TO }] });
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /template name must be lowercase/);
    assert.equal(calls.length, 0);
  } finally {
    await app.stop();
  }
});

test('a running broadcast can be cancelled, and stops at the next customer', async () => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const { fetchImpl, calls } = stub();
  const slow = async (url, options) => {
    if (String(url).includes('graph') && calls.length === 0) await gate;
    return fetchImpl(url, options);
  };
  const app = await live({}, { fetchImpl: slow });
  try {
    const recipients = Array.from({ length: 5 }, (_, i) => ({ to: `1555010010${i}` }));
    const started = await api(app, 'POST', '/api/broadcasts', { template: { name: 'order_update' }, recipients });
    const cancel = await api(app, 'POST', `/api/broadcasts/${started.body.broadcast.id}/cancel`, {});
    assert.equal(cancel.body.broadcast.state, 'cancelling');
    release();
    const job = app.broadcasts.get(started.body.broadcast.id);
    await job.done;
    assert.equal(job.state, 'cancelled');
    assert.equal(calls.length, 1);
  } finally {
    await app.stop();
  }
});

// Forwarding

test('events are forwarded to WA_FORWARD_URL, signed with WA_FORWARD_SECRET, without holding up the reply', async () => {
  const received = [];
  const receiver = createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      received.push({ event: req.headers['x-starter-event'], signature: req.headers['x-starter-signature'], raw, body: JSON.parse(raw) });
      res.writeHead(204).end();
    });
  });
  await new Promise((resolve) => receiver.listen(0, '127.0.0.1', resolve));
  const { fetchImpl, calls } = stub();
  const app = await live({ WA_FORWARD_URL: `http://127.0.0.1:${receiver.address().port}/hook`, WA_FORWARD_SECRET: 'fw-secret' }, { fetchImpl, now: () => OPEN });
  try {
    await post(app, inbound('talk to a human'));
    await post(app, statusWebhook('wamid.o.1', 'delivered'));
    await app.idle();
    assert.deepEqual(received.map((r) => r.event), ['message', 'handoff', 'status']);
    for (const r of received) assert.equal(r.signature, `sha256=${createHmac('sha256', 'fw-secret').update(r.raw).digest('hex')}`);
    assert.deepEqual([received[0].body.data.text, received[0].body.data.handedOff, received[1].body.data.reason], ['talk to a human', false, 'human-handoff']);
    assert.equal(calls.length, 1);
  } finally {
    await app.stop();
    await new Promise((resolve) => receiver.close(resolve));
  }
});

test('a forwarding receiver that is down is logged and counted, and the customer still gets the reply', async () => {
  const { fetchImpl, calls } = stub();
  const app = await live({ WA_FORWARD_URL: 'http://127.0.0.1:9/never', WA_FORWARD_SECRET: 's' }, { fetchImpl, now: () => OPEN });
  try {
    await post(app, inbound('hi'));
    assert.equal(calls.length, 1);
    assert.ok(app.state.events.some((e) => /forwarding "message" to WA_FORWARD_URL failed/.test(e.text ?? '')));
    const metrics = await fetch(`${app.url}/metrics`, { headers: auth }).then((r) => r.text());
    assert.match(metrics, /wa_forwarded_events_total\{result="failed"\} 1/);
  } finally {
    await app.stop();
  }
});

test('WA_FORWARD_URL must be https with a secret in live mode, except for a receiver on the same machine', () => {
  assert.throws(() => buildConfig({ ...LIVE, WA_FORWARD_URL: 'http://crm.example.com/hook', WA_FORWARD_SECRET: 's' }), (e) => e instanceof ConfigError && /https/.test(e.message));
  assert.throws(() => buildConfig({ ...LIVE, WA_FORWARD_URL: 'https://crm.example.com/hook' }), /WA_FORWARD_SECRET/);
  assert.throws(() => buildConfig({ ...LIVE, WA_FORWARD_URL: 'not a url' }), /full URL/);
  assert.equal(buildConfig({ ...LIVE, WA_FORWARD_URL: 'http://localhost:4000/hook' }).forwardUrl, 'http://localhost:4000/hook');
});

// Metrics, location requests

test('GET /metrics counts messages, sends by kind, errors by Meta code, statuses, handoffs and opt-outs, in Prometheus format', async () => {
  const { fetchImpl } = stub({ fail: (n, body) => (body.to === '15550100007' ? { message: 'Rate limit', code: 131056 } : null) });
  const app = await live({ WA_MAX_RETRIES: '0' }, { fetchImpl, now: () => OPEN });
  try {
    await post(app, inbound('hi'));
    await post(app, inbound('human'));
    await post(app, inbound('stop', '15550100005'));
    await post(app, inbound('hi', '15550100007'));
    await post(app, statusWebhook('wamid.o.1', 'read'));
    const response = await fetch(`${app.url}/metrics`, { headers: auth });
    assert.match(response.headers.get('content-type'), /text\/plain; version=0\.0\.4/);
    const text = await response.text();
    for (const line of [
      'wa_messages_received_total 4',
      'wa_messages_sent_total{kind="text"} 3',
      'wa_send_errors_total{code="131056"} 1',
      'wa_delivery_statuses_total{status="read"} 1',
      'wa_handoffs_total 1',
      'wa_handoffs_open 1',
      'wa_opt_outs_total 1',
      'wa_business_open 1',
    ]) assert.ok(text.includes(line), `missing "${line}" in\n${text}`);
    assert.match(text, /# TYPE wa_handoffs_open gauge/);
  } finally {
    await app.stop();
  }
});

test('a location request asks with WhatsApp\'s own button, and the shared location is answered by its rule', async () => {
  assert.deepEqual(buildMessage(TO, { kind: 'location_request', text: 'Where should we deliver?' }).interactive, {
    type: 'location_request_message',
    body: { text: 'Where should we deliver?' },
    action: { name: 'send_location' },
  });
  assert.throws(() => buildMessage(TO, { kind: 'location_request', text: '' }), ValidationError);
  const { fetchImpl, calls } = stub();
  const app = await live({}, { fetchImpl, now: () => OPEN });
  try {
    await post(app, inbound('can you deliver to my address?'));
    assert.equal(calls[0].body.interactive.type, 'location_request_message');
    await post(app, inbound('', TO, { type: 'location', text: undefined, location: { latitude: 31.2, longitude: 29.9 } }));
    assert.match(calls[1].body.text.body, /we have your location/);
    assert.equal(calls[1].body.context.message_id, `wamid.in.${seq}`);
  } finally {
    await app.stop();
  }
});

test('GET /health says whether the shop is open', async () => {
  const app = await live({}, { fetchImpl: stub().fetchImpl, now: () => CLOSED });
  try {
    const health = await fetch(`${app.url}/health`).then((r) => r.json());
    assert.equal(health.open, false);
  } finally {
    await app.stop();
  }
});
