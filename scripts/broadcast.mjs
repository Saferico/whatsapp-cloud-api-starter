/**
 * Sends one approved template to everyone in a CSV, through a running app, so STOP,
 * pacing and delivery status all apply. Start the app first (npm run mock, or npm start).
 *
 *   npm run broadcast -- --csv examples/broadcast.csv --template order_update \
 *     --param "{{name}}" --param "{{order}}" --param "{{status}}" --dry-run
 *
 * --dry-run checks the list and prints who would get what, and sends nothing.
 * Without it the broadcast starts, and the script follows it until every message is out.
 */
import { readFileSync } from 'node:fs';
import { loadEnvFile } from '../src/env.js';

function arg(name, fallback = undefined) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 ? process.argv[index + 1] : fallback;
}
function args(name) {
  const values = [];
  for (let i = 0; i < process.argv.length; i += 1) if (process.argv[i] === `--${name}`) values.push(process.argv[i + 1]);
  return values;
}

loadEnvFile();
const csvPath = arg('csv');
const template = arg('template');
if (!csvPath || !template) {
  console.error('usage: npm run broadcast -- --csv list.csv --template order_update [--language en_US] [--param "{{name}}" ...] [--url http://127.0.0.1:3000] [--dry-run]');
  process.exit(2);
}
const base = (arg('url') ?? `http://127.0.0.1:${process.env.PORT || 3000}`).replace(/\/+$/, '');
const headers = { 'Content-Type': 'application/json', ...(process.env.ADMIN_TOKEN ? { Authorization: `Bearer ${process.env.ADMIN_TOKEN}` } : {}) };
const dryRun = process.argv.includes('--dry-run');

async function call(method, path, body) {
  let response;
  try {
    response = await fetch(`${base}${path}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
  } catch (error) {
    console.error(`cannot reach the app at ${base}: ${error.cause?.code ?? error.message}. Start it with npm run mock or npm start.`);
    process.exit(1);
  }
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error(`the app answered ${response.status}: ${answer.error ?? 'no reason given'}${answer.hint ? `\n  ${answer.hint}` : ''}`);
    process.exit(1);
  }
  return answer;
}

const left = (skipped) =>
  Object.entries(skipped)
    .filter(([, value]) => (Array.isArray(value) ? value.length : value))
    .map(([key, value]) => `${Array.isArray(value) ? value.length : value} ${key}`)
    .join(', ') || 'nobody';

const answer = await call('POST', '/api/broadcasts', {
  template: { name: template, language: arg('language', 'en_US'), bodyParams: args('param') },
  csv: readFileSync(csvPath, 'utf8'),
  dryRun,
});

if (dryRun) {
  console.log(`dry run: ${answer.queued} of ${answer.total} would get ${template}; left out: ${left(answer.skipped)}`);
  if (answer.first) console.log(`the first message would be:\n${JSON.stringify(answer.first, null, 2)}`);
  process.exit(0);
}

let view = answer.broadcast;
console.log(`broadcast ${view.id}: ${template} to ${view.queued} of ${view.total}; left out: ${left(view.skipped)}`);
while (view.state === 'running' || view.state === 'cancelling') {
  await new Promise((resolve) => setTimeout(resolve, 1000));
  view = (await call('GET', `/api/broadcasts/${view.id}`)).broadcast;
  process.stdout.write(`\r  sent ${view.sent}, failed ${view.failed}, delivered ${view.delivery.delivered + view.delivery.read}, read ${view.delivery.read}   `);
}
console.log(`\n${view.state}: ${view.sent} sent, ${view.failed} failed`);
for (const error of view.errors) console.log(`  ${error.count} × ${error.code}${error.title ? ` ${error.title}: ${error.hint}` : ''}`);
console.log(`follow delivery with GET ${base}/api/broadcasts/${view.id}`);
