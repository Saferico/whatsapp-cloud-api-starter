import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GraphError, WhatsAppClient } from '../src/whatsapp.js';

function stubFetch(response) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options, body: JSON.parse(options.body) });
    return {
      ok: response.status >= 200 && response.status < 300,
      status: response.status,
      text: async () => JSON.stringify(response.body),
    };
  };
  return { fetchImpl, calls };
}

const ok = { status: 200, body: { messaging_product: 'whatsapp', messages: [{ id: 'wamid.ABC' }] } };

test('sendText posts to the right URL with the bearer token and Meta\'s payload shape', async () => {
  const { fetchImpl, calls } = stubFetch(ok);
  const client = new WhatsAppClient({ accessToken: 'tok', phoneNumberId: '106540352242922', fetchImpl });
  const sent = await client.sendText('15550100001', 'hello');

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://graph.facebook.com/v26.0/106540352242922/messages');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer tok');
  assert.deepEqual(calls[0].body, {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: '15550100001',
    type: 'text',
    text: { preview_url: false, body: 'hello' },
  });
  assert.equal(sent.messageId, 'wamid.ABC');
});

test('sendTemplate builds a body component only when there are parameters', async () => {
  const { fetchImpl, calls } = stubFetch(ok);
  const client = new WhatsAppClient({ accessToken: 'tok', phoneNumberId: '1', fetchImpl });

  await client.sendTemplate('15550100001', { name: 'order_update', language: 'en_US', bodyParams: ['Nour', '#1042'] });
  assert.deepEqual(calls[0].body.template, {
    name: 'order_update',
    language: { code: 'en_US' },
    components: [{ type: 'body', parameters: [{ type: 'text', text: 'Nour' }, { type: 'text', text: '#1042' }] }],
  });

  await client.sendTemplate('15550100001', { name: 'hello_world' });
  assert.equal(calls[1].body.template.components, undefined);
  assert.equal(calls[1].body.template.language.code, 'en_US');
});

test('a Graph error keeps the status, the code and the trace id', async () => {
  const { fetchImpl } = stubFetch({
    status: 400,
    body: { error: { message: 'Template name does not exist', type: 'OAuthException', code: 132001, error_subcode: 2494010, fbtrace_id: 'A1b2C3' } },
  });
  const client = new WhatsAppClient({ accessToken: 'tok', phoneNumberId: '1', fetchImpl });
  await assert.rejects(
    () => client.sendTemplate('15550100001', { name: 'nope' }),
    (error) => {
      assert.ok(error instanceof GraphError);
      assert.equal(error.status, 400);
      assert.equal(error.code, 132001);
      assert.equal(error.subcode, 2494010);
      assert.equal(error.fbtraceId, 'A1b2C3');
      assert.match(error.message, /Template name does not exist/);
      return true;
    }
  );
});

test('a recipient with a plus sign or spaces is refused before any request', async () => {
  const { fetchImpl, calls } = stubFetch(ok);
  const client = new WhatsAppClient({ accessToken: 'tok', phoneNumberId: '1', fetchImpl });
  await assert.rejects(() => client.sendText('+15550100001', 'hi'), /digits only/);
  await assert.rejects(() => client.sendText('1555 010 0001', 'hi'), /digits only/);
  await assert.rejects(() => client.sendText('15550100001', '  '), /must not be empty/);
  assert.equal(calls.length, 0);
});

test('the graph base URL and version are configurable, which is how the mock is wired in', async () => {
  const { fetchImpl, calls } = stubFetch(ok);
  const client = new WhatsAppClient({
    accessToken: 'tok',
    phoneNumberId: '1',
    graphBaseUrl: 'http://127.0.0.1:4010/',
    graphVersion: 'v99.0',
    fetchImpl,
  });
  await client.sendText('15550100001', 'hi');
  assert.equal(calls[0].url, 'http://127.0.0.1:4010/v99.0/1/messages');
});
