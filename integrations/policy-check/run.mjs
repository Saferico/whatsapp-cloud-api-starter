#!/usr/bin/env node
/**
 * One fixture in, one verdict out.
 *
 * It replays a fixture conversation through the mock, writes the traffic log in the
 * shape wa-policy-check reads, runs the checker against that file without touching it,
 * and fails when the verdict is not the one the fixture says to expect.
 *
 *   node integrations/policy-check/run.mjs --fixture integrations/policy-check/fixtures/inside-window.json
 *
 * Where the log comes from: the inbound lines are the fixture's own messages, with the
 * timestamps the mock posted to the app (Meta stamps every message, and a late webhook
 * still carries the original time). The outbound lines are the requests the app really
 * made to the mock Graph API, read back from GET /mock/state.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildConfig } from '../../src/config.js';
import { createApp } from '../../src/app.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');

function option(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? '' : (process.argv[index + 1] ?? '');
}

function die(message) {
  console.error(`policy-check: ${message}`);
  process.exit(2);
}

const fixturePath = option('fixture');
if (!fixturePath) die('--fixture <file.json> is required');
const fixture = JSON.parse(readFileSync(resolve(fixturePath), 'utf8'));
if (!fixture.name || !Array.isArray(fixture.conversation) || !fixture.expect) die(`${fixturePath} is not a fixture: it needs name, conversation and expect`);

const checkerDir = resolve(option('checker') || process.env.WAPC_DIR || join(root, '.wapc', 'whatsapp-policy-checker'));
const logPath = resolve(option('log') || join(tmpdir(), 'policy-check', `${fixture.name}.jsonl`));

/** The readable part of a Graph message payload, so the log line is not a wall of JSON. */
function textOf(body) {
  const type = String(body.type ?? '');
  if (type === 'text') return String(body.text?.body ?? '');
  if (type === 'interactive') {
    const interactive = body.interactive ?? {};
    const buttons = (interactive.action?.buttons ?? []).map((button) => button.reply?.title).filter(Boolean);
    return String(interactive.body?.text ?? interactive.header?.text ?? buttons.join(' / '));
  }
  if (type === 'template') return String(body.template?.name ?? '');
  if (type === 'buttons') return String(body.interactive?.body?.text ?? '');
  return String(body[type]?.caption ?? body[type]?.id ?? '');
}

async function post(path, payload) {
  const response = await fetch(`${app.url}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await response.json().catch(() => ({}));
  return { status: response.status, body };
}

let app;
try {
  app = await createApp(buildConfig({ WA_MODE: 'mock', PORT: '0' }));
  await app.start();
} catch (error) {
  die(`the app did not start: ${error.message}`);
}

const inbound = [];
try {
  const now = Date.now();
  for (const turn of fixture.conversation) {
    const at = new Date(now - Number(turn.minutes_before_now ?? 0) * 60_000);
    const answer = await post('/mock/inbound', {
      from: fixture.customer?.wa_id ?? '15550100001',
      name: fixture.customer?.name ?? '',
      text: String(turn.text ?? ''),
      ts: Math.floor(at.getTime() / 1000),
    });
    if (answer.status !== 200 || answer.body?.ok !== true) {
      die(`the mock did not take "${turn.text}": ${answer.status} ${JSON.stringify(answer.body)}`);
    }
    await app.idle();
    inbound.push({ at, text: String(turn.text ?? '') });
  }

  const stateResponse = await fetch(`${app.url}/mock/state`);
  const state = await stateResponse.json();
  if (state.counts?.received !== inbound.length) {
    die(`the app took ${state.counts?.received ?? 0} of ${inbound.length} messages; a fixture message was dropped`);
  }

  const waId = `+${fixture.customer?.wa_id ?? '15550100001'}`;
  const lines = inbound.map((turn) => ({
    ts: turn.at.toISOString(),
    direction: 'in',
    from: waId,
    type: 'text',
    text: turn.text,
  }));

  const sends = (state.graphRequests ?? []).filter(
    (request) => request.status === 200 && request.body?.messaging_product === 'whatsapp' && request.body?.type !== 'read',
  );
  for (const request of sends) {
    lines.push({
      ts: new Date(request.at).toISOString(),
      to: `+${request.body.to}`,
      type: String(request.body.type ?? 'text'),
      text: textOf(request.body),
    });
  }
  lines.sort((left, right) => left.ts.localeCompare(right.ts));

  mkdirSync(dirname(logPath), { recursive: true });
  writeFileSync(logPath, `${lines.map((line) => JSON.stringify(line)).join('\n')}\n`);
} finally {
  await app.stop();
}

const run = spawnSync('python3', ['-m', 'wapc', 'scan', logPath, '--json', '--fail-on', 'critical'], {
  cwd: checkerDir,
  encoding: 'utf8',
});
if (run.error) die(`could not run the checker in ${checkerDir} (${run.error.message}). Clone it there, or pass --checker <dir> / set WAPC_DIR.`);
if (run.status === 2) die(`the checker could not read ${logPath}:\n${run.stderr.trim()}`);

let report;
try {
  report = JSON.parse(run.stdout);
} catch {
  die(`the checker printed no JSON:\n${run.stdout}\n${run.stderr}`);
}
if (report.mode !== 'traffic') die(`${logPath} was read as "${report.mode}", not as traffic`);

const expect = fixture.expect;
const problems = [];
const compare = (label, actual, wanted) => {
  if (actual !== wanted) problems.push(`${label}: expected ${wanted}, the checker said ${actual}`);
};
compare('exit code', run.status, expect.exit);
for (const [key, wanted] of Object.entries(expect.traffic ?? {})) {
  compare(`traffic.${key}`, report.traffic?.[key], wanted);
}
if (expect.rules_triggered) {
  const actual = [...(report.summary?.rules_triggered ?? [])].sort();
  const wanted = [...expect.rules_triggered].sort();
  if (JSON.stringify(actual) !== JSON.stringify(wanted)) {
    problems.push(`rules triggered: expected [${wanted.join(', ')}], the checker said [${actual.join(', ')}]`);
  }
}
if (expect.critical !== undefined) compare('critical findings', report.summary?.counts?.critical, expect.critical);

const counts = report.traffic ?? {};
console.log(`${fixture.name}  ${problems.length ? 'FAIL' : 'PASS'}`);
console.log(`  story     ${fixture.story ?? ''}`);
console.log(`  log       ${logPath} (${readFileSync(logPath, 'utf8').trim().split('\n').length} lines)`);
console.log(`  traffic   ${counts.messages_in} in, ${counts.messages_out} out, ${counts.free_form_out} free-form, ${counts.window_violations} outside the window, ${counts.window_unknown} unknown`);
console.log(`  checker   exit ${run.status}, score ${report.summary?.score} (${report.summary?.grade}), ${report.summary?.counts?.critical ?? 0} critical, rules: ${(report.summary?.rules_triggered ?? []).join(', ') || 'none'}`);
if (problems.length) {
  for (const problem of problems) console.log(`  mismatch  ${problem}`);
  console.log(`  the log is still there: ${logPath}`);
  process.exit(1);
}
