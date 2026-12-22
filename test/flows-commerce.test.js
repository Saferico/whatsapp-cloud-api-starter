import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import { parseWebhook, signBody } from '../src/webhook.js';
import { buildMessage, ValidationError } from '../src/messages.js';
import { WhatsAppClient } from '../src/whatsapp.js';
import { startMockGraph } from '../src/mock-graph.js';
import { buildReply, matchRule, sendable, validateRules } from '../src/rules.js';
import {
  FlowTokenError,
  answerFlowRequest,
  decryptRequest,
  decryptResponseForTest,
  encryptRequestForTest,
  encryptResponse,
  flipIv,
  generateFlowKeys,
  loadPrivateKey,
} from '../src/flows.js';
import { onFlow as exampleFlow } from '../examples/handler.mjs';

const TO = '15550100001';
const rules = validateRules(JSON.parse(readFileSync('config/rules.json', 'utf8')));
const rejects = (reply, pattern) => assert.throws(() => buildMessage(TO, reply), (e) => e instanceof ValidationError && pattern.test(e.message));
const keys = generateFlowKeys();

// Flow messages

test('a flow message carries version 3, one of flow_id or flow_name, and the first screen\'s data as a JSON string', () => {
  const msg = buildMessage(TO, { kind: 'flow', text: 'Book a showroom visit', label: 'Book a visit', flowId: '1234567890', flowToken: 'visit-42', screen: 'PICK_DAY', data: { branch: 'smouha' } });
  assert.equal(msg.interactive.type, 'flow');
  assert.deepEqual(msg.interactive.action, {
    name: 'flow',
    parameters: {
      flow_message_version: '3',
      flow_token: 'visit-42',
      flow_id: '1234567890',
      flow_cta: 'Book a visit',
      flow_action: 'navigate',
      flow_action_payload: { screen: 'PICK_DAY', data: '{"branch":"smouha"}' },
    },
  });
  const exchange = buildMessage(TO, { kind: 'flow', text: 'x', label: 'Open', flowName: 'visit_booking', action: 'data_exchange', mode: 'draft' });
  assert.equal(exchange.interactive.action.parameters.flow_name, 'visit_booking');
  assert.equal(exchange.interactive.action.parameters.flow_action_payload, undefined);
  rejects({ kind: 'flow', text: 'x', label: 'Open' }, /exactly one of "flowId" or "flowName"/);
  rejects({ kind: 'flow', text: 'x', label: 'Open', flowId: '1', flowName: 'a' }, /exactly one/);
  rejects({ kind: 'flow', text: 'x', label: 'x'.repeat(31), flowId: '1' }, /Meta allows 30/);
  rejects({ kind: 'flow', text: 'x', label: 'Book 📅', flowId: '1' }, /emoji/);
  rejects({ kind: 'flow', text: 'x', label: 'Open', flowId: '1', action: 'data_exchange', screen: 'A' }, /only go with action "navigate"/);
  rejects({ kind: 'flow', text: 'x', label: 'Open', flowId: '1', data: {} }, /non-empty object/);
});

test('a completed flow arrives as message.flow with its answers parsed', () => {
  const payload = { entry: [{ changes: [{ value: { metadata: { phone_number_id: '1' }, messages: [{ from: TO, id: 'm', timestamp: '1', type: 'interactive', interactive: { type: 'nfm_reply', nfm_reply: { name: 'flow', body: 'Sent', response_json: '{"flow_token":"visit-42","visit_day":"2027-01-09"}' } } }] } }] }] };
  const [message] = parseWebhook(payload).messages;
  assert.deepEqual(message.flow, { name: 'flow', response: { flow_token: 'visit-42', visit_day: '2027-01-09' }, flowToken: 'visit-42' });
  const broken = JSON.parse(JSON.stringify(payload));
  broken.entry[0].changes[0].value.messages[0].interactive.nfm_reply.response_json = '{not json';
  assert.equal(parseWebhook(broken).messages[0].flow.response, null);
});

// The Flows endpoint crypto, against Meta's documented scheme

test('a request encrypted the way Meta encrypts it decrypts, and the answer uses the flipped IV', () => {
  const privateKey = loadPrivateKey(keys.privateKey);
  const { body, aesKey, iv } = encryptRequestForTest({ version: '3.0', action: 'INIT', flow_token: 't' }, keys.publicKey);
  const decrypted = decryptRequest(body, privateKey);
  assert.deepEqual(decrypted.request, { version: '3.0', action: 'INIT', flow_token: 't' });
  assert.deepEqual(decrypted.aesKey, aesKey);
  assert.deepEqual(flipIv(Buffer.from([0x00, 0xff, 0x0f])), Buffer.from([0xff, 0x00, 0xf0]));
  const answer = encryptResponse({ screen: 'A', data: {} }, aesKey, iv);
  assert.deepEqual(decryptResponseForTest(answer, aesKey, iv), { screen: 'A', data: {} });
});

test('tampered data, the wrong key and a bad IV all fail with 421, so Meta re-fetches the key', () => {
  const privateKey = loadPrivateKey(keys.privateKey);
  const { body } = encryptRequestForTest({ action: 'INIT' }, keys.publicKey);
  const tampered = Buffer.from(body.encrypted_flow_data, 'base64');
  tampered[0] ^= 1;
  assert.throws(() => decryptRequest({ ...body, encrypted_flow_data: tampered.toString('base64') }, privateKey), (e) => e.status === 421 && /tampered/.test(e.message));
  const other = loadPrivateKey(generateFlowKeys().privateKey);
  assert.throws(() => decryptRequest(body, other), (e) => e.status === 421);
  assert.throws(() => decryptRequest({ ...body, initial_vector: Buffer.alloc(8).toString('base64') }, privateKey), (e) => e.status === 421);
});

test('a passphrase-protected key works, and the wrong passphrase is a clear error', () => {
  const locked = generateFlowKeys({ passphrase: 'correct horse' });
  assert.ok(locked.privateKey.includes('ENCRYPTED PRIVATE KEY'));
  const { body } = encryptRequestForTest({ action: 'ping', version: '3.0' }, locked.publicKey);
  assert.equal(decryptRequest(body, loadPrivateKey(locked.privateKey, 'correct horse')).request.action, 'ping');
  assert.throws(() => loadPrivateKey(locked.privateKey, 'wrong'), /cannot be read/);
});

test('health checks and error notifications are answered without your code', async () => {
  assert.deepEqual(await answerFlowRequest({ action: 'ping' }, null), { data: { status: 'active' } });
  assert.deepEqual(await answerFlowRequest({ action: 'data_exchange', data: { error: 'x', error_message: 'bad' } }, null), { data: { acknowledged: true } });
  await assert.rejects(() => answerFlowRequest({ action: 'INIT' }, null), /no onFlow/);
});

// The endpoint over HTTP, with Meta's part played by the test

async function liveApp(extra = {}, options = {}) {
  const app = await createApp(buildConfig({
    WA_MODE: 'live',
    PORT: '0',
    WA_VERIFY_TOKEN: 'v',
    WA_APP_SECRET: 'flow-app-secret',
    WA_ACCESS_TOKEN: 'a',
    WA_PHONE_NUMBER_ID: '100000000000001',
    WA_FLOW_PRIVATE_KEY: keys.privateKey,
    ...extra,
  }), options);
  await app.start();
  return app;
}

async function callFlow(app, request, { secret = app.config.appSecret } = {}) {
  const { body, aesKey, iv } = encryptRequestForTest(request, keys.publicKey);
  const raw = Buffer.from(JSON.stringify(body));
  const response = await fetch(`${app.url}/flows`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': signBody(raw, secret) }, body: raw });
  const text = await response.text();
  return { status: response.status, answer: response.headers.get('content-type').startsWith('text/plain') ? decryptResponseForTest(text, aesKey, iv) : JSON.parse(text) };
}

test('the endpoint answers a ping, walks the example booking flow, and ends it with the flow token', async () => {
  const app = await liveApp({}, { onFlow: exampleFlow });
  try {
    assert.deepEqual(await callFlow(app, { version: '3.0', action: 'ping' }), { status: 200, answer: { data: { status: 'active' } } });
    const init = await callFlow(app, { version: '3.0', action: 'INIT', flow_token: 'visit-42' });
    assert.equal(init.answer.screen, 'PICK_DAY');
    const day = await callFlow(app, { version: '3.0', action: 'data_exchange', screen: 'PICK_DAY', data: { day: '2027-01-09' }, flow_token: 'visit-42' });
    assert.deepEqual(day.answer.data.slots.map((s) => s.id), ['11:00', '14:00']);
    const full = await callFlow(app, { version: '3.0', action: 'data_exchange', screen: 'PICK_DAY', data: { day: '2027-02-01' }, flow_token: 'visit-42' });
    assert.match(full.answer.data.error_message, /full/);
    const done = await callFlow(app, { version: '3.0', action: 'data_exchange', screen: 'PICK_TIME', data: { day: '2027-01-09', time: '11:00' }, flow_token: 'visit-42' });
    assert.deepEqual(done.answer, { screen: 'SUCCESS', data: { extension_message_response: { params: { flow_token: 'visit-42', visit_day: '2027-01-09', visit_time: '11:00' } } } });
  } finally {
    await app.stop();
  }
});

test('the endpoint refuses a bad signature with 432 and a used-up token with 427', async () => {
  const app = await liveApp({}, { onFlow: async () => { throw new FlowTokenError('this booking link has expired'); } });
  try {
    assert.equal((await callFlow(app, { version: '3.0', action: 'INIT', flow_token: 't' }, { secret: 'wrong' })).status, 432);
    const expired = await callFlow(app, { version: '3.0', action: 'INIT', flow_token: 't' });
    assert.equal(expired.status, 427);
    assert.deepEqual(expired.answer, { error_msg: 'this booking link has expired' });
  } finally {
    await app.stop();
  }
});

test('without a private key, live mode says what to set instead of failing to decrypt', async () => {
  const app = await liveApp({ WA_FLOW_PRIVATE_KEY: '' });
  try {
    const raw = Buffer.from('{}');
    const response = await fetch(`${app.url}/flows`, { method: 'POST', headers: { 'X-Hub-Signature-256': signBody(raw, app.config.appSecret) }, body: raw });
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /WA_FLOW_PRIVATE_KEY/);
  } finally {
    await app.stop();
  }
});

test('mock mode makes its own key, and POST /mock/flow plays Meta against the app\'s endpoint', async () => {
  const app = await createApp(buildConfig({ WA_MODE: 'mock', PORT: '0' }), { onFlow: exampleFlow });
  await app.start();
  try {
    const response = await fetch(`${app.url}/mock/flow`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'data_exchange', screen: 'PICK_DAY', data: { day: '2027-01-11' } }) });
    const result = await response.json();
    assert.equal(result.status, 200);
    assert.equal(result.answer.screen, 'PICK_TIME');
    assert.ok(app.state.events.some((e) => e.kind === 'flow' && /data_exchange on PICK_DAY → PICK_TIME/.test(e.text)));
  } finally {
    await app.stop();
  }
});

test('the flow public key uploads to the Graph API as form data, and reads back', async () => {
  const graph = await startMockGraph();
  try {
    const client = new WhatsAppClient({ accessToken: 't', phoneNumberId: '100000000000001', graphBaseUrl: graph.url });
    assert.equal(await client.uploadFlowPublicKey(keys.publicKey), true);
    assert.deepEqual(await client.getFlowPublicKey(), { publicKey: keys.publicKey, status: 'VALID' });
    await assert.rejects(() => client.uploadFlowPublicKey('not a key'), /PEM/);
  } finally {
    await graph.close();
  }
});

// Products and orders

test('single product, product list and catalog messages follow Meta\'s shapes and limits', () => {
  const one = buildMessage(TO, { kind: 'product', catalogId: '100000000000777', productId: 'SOFA-3S-GREY', text: 'Back in stock' });
  assert.deepEqual(one.interactive, { type: 'product', body: { text: 'Back in stock' }, action: { catalog_id: '100000000000777', product_retailer_id: 'SOFA-3S-GREY' } });
  const list = buildMessage(TO, { kind: 'product_list', catalogId: '100000000000777', header: 'Living room', text: 'Our best sellers', sections: [{ title: 'Sofas', productIds: ['SOFA-1', 'SOFA-2'] }, { title: 'Tables', productIds: ['TABLE-1'] }] });
  assert.equal(list.interactive.header.text, 'Living room');
  assert.deepEqual(list.interactive.action.sections[0].product_items, [{ product_retailer_id: 'SOFA-1' }, { product_retailer_id: 'SOFA-2' }]);
  const many = Array.from({ length: 31 }, (_, i) => `SKU-${i}`);
  rejects({ kind: 'product_list', catalogId: '1', header: 'h', text: 't', sections: [{ productIds: many }] }, /30 products across all sections, this one has 31/);
  rejects({ kind: 'product_list', catalogId: '1', text: 't', sections: [{ productIds: ['a'] }] }, /header is required/);
  rejects({ kind: 'product_list', catalogId: '1', header: 'h', text: 't', sections: [{ productIds: ['a'] }, { productIds: ['b'] }] }, /title is required/);
  rejects({ kind: 'product', catalogId: 'my-catalog', productId: 'a' }, /numeric id/);
  const catalog = buildMessage(TO, { kind: 'catalog', text: 'Browse everything', thumbnailProductId: 'SOFA-1' });
  assert.deepEqual(catalog.interactive.action, { name: 'catalog_message', parameters: { thumbnail_product_retailer_id: 'SOFA-1' } });
});

test('an order from the catalog is parsed with a total per currency, and the order rule confirms it', () => {
  const payload = { entry: [{ changes: [{ value: { metadata: { phone_number_id: '1' }, contacts: [{ wa_id: TO, profile: { name: 'Nour Hassan' } }], messages: [{ from: TO, id: 'wamid.order', timestamp: '1', type: 'order', order: { catalog_id: '777', text: 'deliver Friday', product_items: [{ product_retailer_id: 'SOFA', quantity: '1', item_price: '9500', currency: 'EGP' }, { product_retailer_id: 'CUSHION', quantity: 2, item_price: 450.5, currency: 'EGP' }] } }] } }] }] };
  const [message] = parseWebhook(payload).messages;
  assert.deepEqual(message.order.totals, { EGP: 10401 });
  assert.equal(message.text, 'deliver Friday');
  const rule = matchRule(rules, message);
  assert.equal(rule.name, 'order-received');
  const reply = sendable(buildReply(rule, message), message);
  assert.equal(reply.text, 'Thanks Nour, we have your order: 3 items, 10,401 EGP. We will confirm delivery within the hour.');
  assert.equal(reply.replyTo, 'wamid.order');
});

// Contacts

test('contact cards need a formatted name, and check wa_id, email and birthday', () => {
  const msg = buildMessage(TO, { kind: 'contacts', contacts: [{ name: { formatted_name: 'Nile Home', first_name: 'Nile' }, phones: [{ phone: '+15550100000', type: 'WORK', wa_id: '15550100000' }], emails: [{ email: 'care@example.com', type: 'WORK' }], birthday: '1999-01-23', org: { company: 'Nile Home' } }] });
  assert.equal(msg.type, 'contacts');
  assert.deepEqual(msg.contacts[0].phones, [{ phone: '+15550100000', type: 'WORK', wa_id: '15550100000' }]);
  rejects({ kind: 'contacts', contacts: [{ phones: [{ phone: '1' }] }] }, /formatted_name is required/);
  rejects({ kind: 'contacts', contacts: [{ name: { formatted_name: 'A' }, phones: [{ wa_id: '+1555' }] }] }, /digits only/);
  rejects({ kind: 'contacts', contacts: [{ name: { formatted_name: 'A' }, emails: [{ email: 'nope' }] }] }, /not an email/);
  rejects({ kind: 'contacts', contacts: [{ name: { formatted_name: 'A' }, birthday: '23/01/1999' }] }, /YYYY-MM-DD/);
  rejects({ kind: 'contacts', contacts: [] }, /1 to 257/);
});

test('a contact card from a customer is parsed, and the shop-contact rule sends the shop\'s card', () => {
  const payload = { entry: [{ changes: [{ value: { metadata: { phone_number_id: '1' }, messages: [{ from: TO, id: 'c', timestamp: '1', type: 'contacts', contacts: [{ name: { formatted_name: 'Omar Saleh' }, phones: [{ phone: '+15550100077', wa_id: '15550100077' }] }] }] } }] }] };
  const [message] = parseWebhook(payload).messages;
  assert.equal(message.text, 'Omar Saleh');
  assert.equal(message.contacts[0].phones[0].wa_id, '15550100077');
  const rule = matchRule(rules, { id: 'x', from: TO, type: 'text', text: 'what is your phone number?' });
  assert.equal(rule.name, 'shop-contact');
  assert.equal(buildMessage(TO, sendable(buildReply(rule, { id: 'x', from: TO }), { id: 'x' })).contacts[0].name.formatted_name, 'Nile Home Customer Care');
});

// Templates with media headers and button parameters

test('templates take a media header and values for quick-reply, URL and copy-code buttons', () => {
  const msg = buildMessage(TO, {
    kind: 'template',
    name: 'winter_sale',
    language: 'ar',
    headerMedia: { type: 'image', link: 'https://example.com/sale.jpg' },
    bodyParams: ['Nour'],
    buttons: [{ type: 'copy_code', code: 'WINTER25' }, { type: 'url', index: 1, text: 'sale?ref=wa' }, { type: 'quick_reply', index: 2, payload: 'STOP_PROMOS' }],
  });
  assert.deepEqual(msg.template.components, [
    { type: 'header', parameters: [{ type: 'image', image: { link: 'https://example.com/sale.jpg' } }] },
    { type: 'body', parameters: [{ type: 'text', text: 'Nour' }] },
    { type: 'button', sub_type: 'copy_code', index: 0, parameters: [{ type: 'coupon_code', coupon_code: 'WINTER25' }] },
    { type: 'button', sub_type: 'url', index: 1, parameters: [{ type: 'text', text: 'sale?ref=wa' }] },
    { type: 'button', sub_type: 'quick_reply', index: 2, parameters: [{ type: 'payload', payload: 'STOP_PROMOS' }] },
  ]);
  rejects({ kind: 'template', name: 'x', buttons: [{ type: 'copy_code', code: 'X'.repeat(21) }] }, /Meta allows 20/);
  rejects({ kind: 'template', name: 'x', buttons: [{ type: 'url', text: 'a' }, { type: 'url', index: 0, text: 'b' }] }, /button index "0" is used twice/);
  rejects({ kind: 'template', name: 'x', headerMedia: { type: 'image', link: 'https://e.com/a.jpg', caption: 'no' } }, /caption/);
  rejects({ kind: 'template', name: 'x', headerParams: ['a'], headerMedia: { type: 'image', link: 'https://e.com/a.jpg' } }, /not both/);
});

// The whole loop in mock mode

test('in mock mode an order, a finished flow and a contact card each get their rule\'s answer', async () => {
  const app = await createApp(buildConfig({ WA_MODE: 'mock', PORT: '0' }));
  await app.start();
  const inbound = (body) => fetch(`${app.url}/mock/inbound`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const lastOut = () => app.state.events.filter((e) => e.direction === 'out').at(-1);
  try {
    await inbound({ type: 'order', text: 'asap' });
    assert.equal(lastOut().rule, 'order-received');
    assert.match(lastOut().text, /3 items, 10,400 EGP/);
    await inbound({ type: 'flow', response: { visit_day: '2027-01-10' } });
    assert.equal(lastOut().rule, 'flow-done');
    await inbound({ text: 'can I call you?' });
    assert.equal(lastOut().kind, 'contacts');
  } finally {
    await app.stop();
  }
});
