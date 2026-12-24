import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildConfig, ConfigError } from '../src/config.js';
import { createApp } from '../src/app.js';
import { signBody } from '../src/webhook.js';
import { validateRules, matchRule, RulesError } from '../src/rules.js';

const TO = '15550100001';
const MAIN = '100000000000001';
const SECOND = '100000000000002';
const ADMIN = 'teams-admin-token';
const LIVE = { WA_MODE: 'live', PORT: '0', WA_VERIFY_TOKEN: 'v', WA_APP_SECRET: 'teams-secret', WA_ACCESS_TOKEN: 'a', WA_PHONE_NUMBER_ID: MAIN, WA_MAX_SENDS_PER_SECOND: '0', ADMIN_TOKEN: ADMIN };
const auth = { Authorization: `Bearer ${ADMIN}`, 'Content-Type': 'application/json' };
const OPEN = new Date('2026-12-24T12:00:00Z');

function stub() {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), body: JSON.parse(options.body) });
    return { ok: true, status: 200, headers: new Headers(), text: async () => JSON.stringify({ messages: [{ id: `wamid.t.${calls.length}` }] }) };
  };
  return { fetchImpl, calls };
}

let seq = 0;
const inbound = (text, { from = TO, number = MAIN, name = 'Nour Hassan' } = {}) => ({
  object: 'whatsapp_business_account',
  entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: number }, contacts: [{ wa_id: from, profile: { name } }], messages: [{ from, id: `wamid.team.${(seq += 1)}`, timestamp: '1', type: 'text', text: { body: text } }] } }] }],
});

async function post(app, payload) {
  const raw = Buffer.from(JSON.stringify(payload));
  const response = await fetch(`${app.url}/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': signBody(raw, app.config.appSecret) }, body: raw });
  await app.idle();
  return response;
}

async function live(extra = {}, options = {}) {
  const app = await createApp(buildConfig({ ...LIVE, ...extra }), { now: () => OPEN, ...options });
  await app.start();
  return app;
}

const api = (app, method, path, body) =>
  fetch(`${app.url}${path}`, { method, headers: auth, ...(body ? { body: JSON.stringify(body) } : {}) }).then(async (r) => ({ status: r.status, body: r.headers.get('content-type')?.includes('json') ? await r.json() : await r.text(), headers: r.headers }));

function rulesFile(rules) {
  const dir = mkdtempSync(join(tmpdir(), 'wa-rules-'));
  const path = join(dir, 'rules.json');
  writeFileSync(path, JSON.stringify(rules));
  return path;
}

// More than one number

test('WA_PHONE_NUMBER_IDS adds numbers: each customer is answered from the number they wrote to, and others are still ignored', async () => {
  const { fetchImpl, calls } = stub();
  const app = await live({ WA_PHONE_NUMBER_IDS: SECOND }, { fetchImpl });
  try {
    assert.deepEqual(app.numbers, [MAIN, SECOND]);
    await post(app, inbound('hi', { number: SECOND }));
    await post(app, inbound('hi', { from: '15550100002' }));
    await post(app, inbound('hi', { number: '100000000000099' }));
    assert.deepEqual(calls.map((c) => c.url.match(/\/(\d+)\/messages$/)[1]), [SECOND, MAIN]);
    assert.ok(app.state.events.some((e) => e.kind === 'ignored' && /100000000000099/.test(e.text)));

    // The API answers a customer from the number they last wrote to, unless "from" says otherwise.
    await api(app, 'POST', '/api/send', { to: TO, text: 'Your order is ready.' });
    await api(app, 'POST', '/api/send', { to: TO, text: 'From the main line.', from: MAIN });
    assert.deepEqual(calls.slice(2).map((c) => c.url.match(/\/(\d+)\/messages$/)[1]), [SECOND, MAIN]);
    const wrong = await api(app, 'POST', '/api/send', { to: TO, text: 'x', from: '999' });
    assert.equal(wrong.status, 400);
    assert.match(wrong.body.error, /one of this app's phone number ids/);
  } finally {
    await app.stop();
  }
});

test('the 24-hour window is kept per number, the way Meta counts it', async () => {
  const { fetchImpl } = stub();
  const app = await live({ WA_PHONE_NUMBER_IDS: SECOND }, { fetchImpl });
  try {
    await post(app, inbound('hi', { number: SECOND }));
    assert.ok(app.store.windows.has(`${SECOND}:${TO}`));
    assert.equal(app.store.windows.has(TO), false);
    // An old window on the main number does not block a send from the second, where the customer wrote today.
    app.store.windows.set(TO, Date.now() - 25 * 60 * 60 * 1000);
    assert.equal((await api(app, 'POST', '/api/send', { to: TO, text: 'x', from: SECOND })).status, 200);
    assert.equal((await api(app, 'POST', '/api/send', { to: TO, text: 'x', from: MAIN })).status, 409);
  } finally {
    await app.stop();
  }
});

test('a rule can be kept to one of the numbers with business_number, and bad ids are refused at start-up', () => {
  const rules = validateRules({
    rules: [
      { name: 'sales-line', match: { always: true, business_number: SECOND }, reply: { kind: 'text', text: 'Sales here.' } },
      { name: 'everyone', match: { always: true }, reply: { kind: 'text', text: 'Hello.' } },
    ],
  });
  assert.equal(matchRule(rules, { type: 'text', text: 'x' }, { number: SECOND }).name, 'sales-line');
  assert.equal(matchRule(rules, { type: 'text', text: 'x' }, { number: MAIN }).name, 'everyone');
  assert.throws(() => buildConfig({ ...LIVE, WA_PHONE_NUMBER_IDS: '1000, +1 555' }), (e) => e instanceof ConfigError && /numeric phone number ids/.test(e.message));
});

// Contacts and tags

test('every customer who writes becomes a contact; rules and your code tag them, and the API filters and tags', async () => {
  const path = rulesFile({
    rules: [
      { name: 'price', tag: ['lead', 'Sofa'], match: { contains_any: ['price'] }, reply: { kind: 'text', text: 'From 9,500 EGP.' } },
      { name: 'other', match: { always: true }, reply: { kind: 'text', text: 'Hello.' } },
    ],
  });
  const onMessage = (message, { tag, contact }) => {
    if (message.text === 'wholesale') tag('wholesale');
    assert.equal(contact.waId, message.from);
    return undefined;
  };
  const { fetchImpl } = stub();
  const app = await live({ WA_RULES: path }, { fetchImpl, onMessage });
  try {
    await post(app, inbound('what is the price?'));
    await post(app, inbound('wholesale', { from: '15550100002', name: 'Omar' }));
    await post(app, inbound('hi', { from: '15550100003', name: '=HYPERLINK("http://x")' }));

    const nour = (await api(app, 'GET', `/api/contacts/${TO}`)).body.contact;
    assert.deepEqual([nour.name, nour.messages, nour.tags, nour.optedOut], ['Nour Hassan', 1, ['lead', 'sofa'], false]);
    assert.deepEqual((await api(app, 'GET', '/api/contacts?tag=lead')).body.contacts.map((c) => c.waId), [TO]);
    assert.deepEqual((await api(app, 'GET', '/api/contacts?q=omar')).body.contacts.map((c) => c.tags), [['wholesale']]);

    const tagged = await api(app, 'POST', `/api/contacts/${TO}/tags`, { add: ['vip', 'bad tag!'], remove: ['sofa'] });
    assert.deepEqual(tagged.body.contact.tags, ['lead', 'vip']);

    const csv = await api(app, 'GET', '/api/contacts?format=csv');
    assert.match(csv.headers.get('content-type'), /text\/csv/);
    const lines = csv.body.trim().split('\n');
    assert.equal(lines[0], 'to,name,tags,first_seen,last_seen,messages,opted_out');
    assert.equal(lines.length, 4);
    // A name that starts with "=" would run as a formula in a spreadsheet; it is written as text.
    assert.ok(lines.some((line) => line.startsWith(`15550100003,"'=HYPERLINK(""http://x"")"`)), csv.body);
    assert.equal((await api(app, 'GET', '/api/contacts/15550100009')).status, 404);
  } finally {
    await app.stop();
  }
});

test('a broadcast can go to an audience, everyone with a tag, with their name filled in', async () => {
  const { fetchImpl, calls } = stub();
  const app = await live({}, { fetchImpl });
  try {
    for (const [from, name] of [[TO, 'Nour Hassan'], ['15550100002', 'Omar Saleh'], ['15550100003', 'Hana']]) await post(app, inbound('hi', { from, name }));
    app.store.tagContact(TO, { add: ['vip'] });
    app.store.tagContact('15550100002', { add: ['vip'] });
    app.store.optOut('15550100002', 'stop');
    const before = calls.length;
    const started = await api(app, 'POST', '/api/broadcasts', { template: { name: 'order_update', bodyParams: ['{{first_name}}', '#1', 'ready'] }, audience: { tag: 'vip', activeWithinDays: 30 } });
    assert.equal(started.status, 202);
    await app.broadcasts.get(started.body.broadcast.id).done;
    assert.deepEqual(calls.slice(before).map((c) => [c.body.to, c.body.template.components[0].parameters[0].text]), [[TO, 'Nour']]);
    assert.equal(started.body.broadcast.skipped.optedOut, 1);
    const none = await api(app, 'POST', '/api/broadcasts', { template: { name: 'order_update' }, audience: { tag: 'nobody' } });
    assert.equal(none.status, 400);
  } finally {
    await app.stop();
  }
});

// Reloading the rules

test('POST /api/rules/reload swaps in the new rules, and a file with a mistake is refused while the old rules keep working', async () => {
  const path = rulesFile({ rules: [{ name: 'one', match: { always: true }, reply: { kind: 'text', text: 'Version one.' } }] });
  const { fetchImpl, calls } = stub();
  const app = await live({ WA_RULES: path }, { fetchImpl });
  try {
    writeFileSync(path, JSON.stringify({ rules: [{ name: 'two', match: { always: true }, reply: { kind: 'buttons', text: 'x', buttons: [{ id: 'a', title: 'A title that is far too long' }] } }] }));
    const refused = await api(app, 'POST', '/api/rules/reload');
    assert.equal(refused.status, 400);
    assert.match(refused.body.error, /not a message Meta would accept/);
    await post(app, inbound('hi'));
    assert.equal(calls.at(-1).body.text.body, 'Version one.');

    writeFileSync(path, JSON.stringify({ rules: [{ name: 'two', match: { always: true }, reply: { kind: 'text', text: 'Version two.' } }] }));
    assert.deepEqual((await api(app, 'POST', '/api/rules/reload')).body, { ok: true, rules: 1 });
    await post(app, inbound('hi'));
    assert.equal(calls.at(-1).body.text.body, 'Version two.');
    assert.equal(app.rules[0].name, 'two');
  } finally {
    await app.stop();
  }
});

test('in mock mode, saving the rules file is enough', async () => {
  const path = rulesFile({ rules: [{ name: 'before', match: { always: true }, reply: { kind: 'text', text: 'Before.' } }] });
  const app = await createApp(buildConfig({ WA_MODE: 'mock', PORT: '0', WA_RULES: path }));
  await app.start();
  try {
    writeFileSync(path, JSON.stringify({ rules: [{ name: 'after', match: { always: true }, reply: { kind: 'text', text: 'After.' } }] }));
    for (let i = 0; i < 40 && app.rules[0].name !== 'after'; i += 1) await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(app.rules[0].name, 'after');
  } finally {
    await app.stop();
  }
});

// The team inbox and deployment

test('/inbox is a page with no data in it, locked down by its headers, that sets customer text only as text', async () => {
  const app = await live({}, { fetchImpl: stub().fetchImpl });
  try {
    const response = await fetch(`${app.url}/inbox`);
    assert.equal(response.status, 200);
    const csp = response.headers.get('content-security-policy');
    for (const part of ["default-src 'none'", "connect-src 'self'", "frame-ancestors 'none'"]) assert.ok(csp.includes(part), csp);
    assert.equal(response.headers.get('x-frame-options'), 'DENY');
    const html = await response.text();
    assert.match(html, /Team inbox/);
    assert.doesNotMatch(html, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
    assert.doesNotMatch(html, /15550100001/);
  } finally {
    await app.stop();
  }
});

test('docker compose puts Caddy with automatic HTTPS in front of the app, with the state on a volume', () => {
  const compose = readFileSync('docker-compose.yml', 'utf8');
  assert.match(compose, /image: caddy:2-alpine/);
  assert.match(compose, /WA_STATE_FILE: \/app\/data\/state\.json/);
  assert.match(compose, /\$\{DOMAIN:\?/);
  assert.match(readFileSync('deploy/Caddyfile', 'utf8'), /reverse_proxy app:3000/);
  assert.match(readFileSync('Dockerfile', 'utf8'), /mkdir -p \/app\/data && chown node:node \/app\/data/);
});

test('a tag on a rule has to be a plain word', () => {
  assert.throws(() => validateRules({ rules: [{ name: 'x', tag: 'two words', match: { always: true }, reply: { kind: 'text', text: 'y' } }] }), RulesError);
});
