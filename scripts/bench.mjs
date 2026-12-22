import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { buildConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import { matchRule, validateRules } from '../src/rules.js';
import { signBody } from '../src/webhook.js';

/**
 * Measures the numbers the README quotes, on the machine it runs on.
 * `npm run bench` prints them as JSON, with the method for each one.
 */

const PORT = 3210;
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const round = (value, digits = 1) => Number(value.toFixed(digits));

async function coldStarts(runs = 5) {
  const times = [];
  for (let i = 0; i < runs; i += 1) {
    const started = performance.now();
    const child = spawn('node', ['src/server.js', '--mock'], {
      env: { ...process.env, PORT: String(PORT) },
      stdio: 'ignore',
    });
    for (;;) {
      try {
        const response = await fetch(`http://127.0.0.1:${PORT}/health`);
        if (response.ok) break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 2));
      }
    }
    times.push(performance.now() - started);
    child.kill('SIGTERM');
    await new Promise((resolve) => child.once('exit', resolve));
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return times;
}

const config = buildConfig({ WA_MODE: 'mock', PORT: '0' });
const app = await createApp(config);
await app.start();

function payload(id, text) {
  return {
    entry: [
      {
        changes: [
          {
            value: {
              contacts: [{ profile: { name: 'Nour Hassan' }, wa_id: '15550100001' }],
              messages: [{ from: '15550100001', id, timestamp: '1', type: 'text', text: { body: text } }],
            },
          },
        ],
      },
    ],
  };
}

async function replyLatencies(runs = 20) {
  const times = [];
  for (let i = 0; i < runs; i += 1) {
    const raw = Buffer.from(JSON.stringify(payload(`wamid.bench.${i}`, 'Do you deliver to Alexandria?')));
    const started = performance.now();
    const response = await fetch(`${app.url}/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': signBody(raw, config.appSecret) },
      body: raw,
    });
    await response.json();
    await app.idle(); // the webhook acks Meta first; the clock stops when the reply has gone out
    times.push(performance.now() - started);
  }
  return times;
}

const rules = validateRules(JSON.parse(readFileSync('config/rules.json', 'utf8')));
const message = { id: 'wamid.bench', from: '15550100001', name: 'Nour Hassan', type: 'text', text: 'Do you deliver to Alexandria?', timestamp: 1 };
function ruleMatchMicros(iterations = 1000) {
  const started = performance.now();
  for (let i = 0; i < iterations; i += 1) matchRule(rules, message);
  return ((performance.now() - started) * 1000) / iterations;
}

const cold = await coldStarts();
const replies = await replyLatencies();
const ruleMicros = ruleMatchMicros();
await app.stop();

console.log(
  JSON.stringify(
    {
      cold_start_ms_median_of_5: round(median(cold)),
      cold_start_ms_all: cold.map((value) => round(value)),
      webhook_to_reply_ms_median_of_20: round(median(replies)),
      rule_match_us_per_message: round(ruleMicros, 3),
      rules: rules.length,
      node: process.version,
    },
    null,
    2
  )
);
