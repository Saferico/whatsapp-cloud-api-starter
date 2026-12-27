import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildConfig } from '../src/config.js';
import { createApp } from '../src/app.js';

// The mock takes a timestamp for the message it posts, so a fixture can replay a
// conversation that spans days. The end-to-end proof that the timestamp reaches the
// traffic log is the policy-check job in .github/workflows/policy-check.yml; here we
// check the two things that break quietly: a bad timestamp, and two messages that
// arrive in the same millisecond being taken for a Meta retry of one.

let app;
before(async () => {
  app = await createApp(buildConfig({ WA_MODE: 'mock', PORT: '0' }));
  await app.start();
});
after(async () => {
  await app.stop();
});

const inbound = (body) =>
  fetch(`${app.url}/mock/inbound`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

test('a timestamp that is not a date is refused before anything is posted', async () => {
  const response = await inbound({ from: '15550100009', text: 'hi', ts: 'yesterday-ish' });
  assert.equal(response.status, 400);
  const body = await response.json();
  assert.match(body.error, /ts must be epoch seconds or an ISO 8601 date/);
});

test('two messages in the same millisecond are two messages, not a retry', async () => {
  const before = app.state.counts.received;
  const first = await inbound({ from: '15550100010', text: 'hi', ts: 1766822400 });
  const second = await inbound({ from: '15550100010', text: 'menu', ts: 1766822401 });
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  await app.idle();
  assert.equal(app.state.counts.received, before + 2);
  assert.equal(app.state.counts.duplicates, 0);
  const ids = app.state.events.filter((event) => event.direction === 'in').map((event) => event.messageId);
  assert.equal(new Set(ids).size, ids.length);
});
