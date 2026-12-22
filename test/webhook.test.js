import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkHandshake, parseWebhook, signBody, verifySignature } from '../src/webhook.js';

const SECRET = 'app-secret-for-tests';

function query(params) {
  return new URLSearchParams(params);
}

test('handshake returns the challenge for the right token', () => {
  const result = checkHandshake(query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'tok', 'hub.challenge': '1158201444' }), 'tok');
  assert.equal(result.ok, true);
  assert.equal(result.body, '1158201444');
  assert.equal(result.status, 200);
});

test('handshake rejects a wrong token, the wrong mode and a missing challenge', () => {
  assert.equal(checkHandshake(query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'nope', 'hub.challenge': '1' }), 'tok').status, 403);
  assert.equal(checkHandshake(query({ 'hub.mode': 'unsubscribe', 'hub.verify_token': 'tok', 'hub.challenge': '1' }), 'tok').status, 400);
  assert.equal(checkHandshake(query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'tok' }), 'tok').status, 400);
});

test('the signature is the sha256 of the raw body, prefixed with sha256=', () => {
  const body = Buffer.from('{"hello":"world"}');
  const signature = signBody(body, SECRET);
  assert.match(signature, /^sha256=[0-9a-f]{64}$/);
  assert.equal(signature, signBody(Buffer.from('{"hello":"world"}'), SECRET));
  assert.notEqual(signature, signBody(Buffer.from('{"hello": "world"}'), SECRET), 'one byte of whitespace changes it');
});

test('verifySignature accepts the right signature and refuses everything else', () => {
  const body = Buffer.from('{"entry":[]}');
  assert.equal(verifySignature(body, signBody(body, SECRET), SECRET).ok, true);
  assert.equal(verifySignature(body, signBody(Buffer.from('{"entry":[1]}'), SECRET), SECRET).ok, false);
  assert.equal(verifySignature(body, undefined, SECRET).ok, false);
  assert.equal(verifySignature(body, 'sha1=abcd', SECRET).ok, false);
  assert.equal(verifySignature(body, signBody(body, SECRET), '').ok, false);
});

test('parseWebhook pulls out messages with the contact name and the text', () => {
  const payload = {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: '102290129340398',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: { display_phone_number: '15550100000', phone_number_id: '106540352242922' },
              contacts: [{ profile: { name: 'Nour Hassan' }, wa_id: '15550100001' }],
              messages: [
                { from: '15550100001', id: 'wamid.1', timestamp: '1700000000', type: 'text', text: { body: 'do you deliver?' } },
              ],
            },
          },
        ],
      },
    ],
  };

  const { messages, statuses } = parseWebhook(payload);
  assert.equal(statuses.length, 0);
  assert.equal(messages.length, 1);
  assert.deepEqual(
    { from: messages[0].from, name: messages[0].name, text: messages[0].text, type: messages[0].type, id: messages[0].id },
    { from: '15550100001', name: 'Nour Hassan', text: 'do you deliver?', type: 'text', id: 'wamid.1' }
  );
  assert.equal(messages[0].phoneNumberId, '106540352242922');
});

test('parseWebhook reads a button reply and a delivery status', () => {
  const payload = {
    entry: [
      {
        changes: [
          {
            value: {
              contacts: [],
              messages: [
                { from: '15550100001', id: 'wamid.2', timestamp: '1', type: 'button', button: { text: 'Yes, deliver it', payload: 'yes' } },
              ],
              statuses: [{ id: 'wamid.1', status: 'read', recipient_id: '15550100001', timestamp: '2' }],
            },
          },
        ],
      },
    ],
  };
  const { messages, statuses } = parseWebhook(payload);
  assert.equal(messages[0].text, 'Yes, deliver it');
  assert.equal(statuses[0].status, 'read');
  assert.equal(statuses[0].recipient, '15550100001');
});

test('parseWebhook survives a payload with nothing in it', () => {
  assert.deepEqual(parseWebhook({}), { messages: [], statuses: [] });
  assert.deepEqual(parseWebhook(null), { messages: [], statuses: [] });
});
