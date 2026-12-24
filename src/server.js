import { buildConfig } from './config.js';
import { loadEnvFile } from './env.js';
import { createApp } from './app.js';
import { maskSecret } from './config.js';
import { isOpen } from './hours.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const pkg = JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'));

loadEnvFile();
const mock = process.argv.includes('--mock');
const config = buildConfig(process.env, { mode: mock ? 'mock' : undefined });
config.version = pkg.version;
// In mock mode the inspector shows sent, delivered and read ticks unless WA_MOCK_STATUSES=false.
if (config.mode === 'mock' && config.mockStatuses === null) config.mockStatuses = true;

// WA_HANDLER points at your own module. Its onMessage (or default export) runs before the rules.
// Its onFlow, if it exports one, answers your WhatsApp Flows endpoint.
let onMessage = null;
let onFlow = null;
if (config.handlerPath) {
  const handlerModule = await import(pathToFileURL(resolve(config.handlerPath)).href);
  onMessage = handlerModule.onMessage ?? handlerModule.default ?? null;
  onFlow = typeof handlerModule.onFlow === 'function' ? handlerModule.onFlow : null;
  if (typeof onMessage !== 'function' && !onFlow) {
    console.error(`WA_HANDLER=${config.handlerPath} exports neither onMessage nor onFlow`);
    process.exit(1);
  }
  if (typeof onMessage !== 'function') onMessage = null;
}

const app = await createApp(config, { onMessage, onFlow });
await app.start();

const line = (label, value) => console.log(`  ${label.padEnd(16)} ${value}`);
console.log(`\nWhatsApp Cloud API starter v${pkg.version}  (${config.mode} mode)\n`);
line('listening on', app.url);
line('webhook', `GET/POST ${app.url}/webhook`);
line('verify token', maskSecret(config.verifyToken));
line('app secret', maskSecret(config.appSecret));
line('access token', maskSecret(config.accessToken));
line(app.numbers.length > 1 ? 'phone number ids' : 'phone number id', app.numbers.length > 1 ? `${app.numbers.join(', ')}  (the first is the default)` : config.phoneNumberId);
line('rules', `${app.rules.length} from ${config.rulesPath}`);
if (onMessage) line('code handler', config.handlerPath);
line('state', config.stateFile ? `saved to ${config.stateFile}` : 'in memory (set WA_STATE_FILE to keep it across restarts)');
if (app.rules.businessHours) line('business hours', `${app.rules.businessHours.timezone}, ${isOpen(app.rules.businessHours) ? 'open now' : 'closed now'}`);
if (config.forwardUrl) line('forwarding to', `${new URL(config.forwardUrl).origin}  (every message, status and handoff)`);
if (onFlow) line('flow endpoint', `POST ${app.url}${config.flowPath}${config.mode === 'mock' ? '  (try POST /mock/flow)' : ''}`);
line('team inbox', `${app.url}/inbox${config.mode === 'live' ? '  (with ADMIN_TOKEN)' : ''}`);
if (config.mode === 'mock') {
  line('mock Graph API', app.state.mockGraphUrl);
  line('inspector', app.url);
  console.log('\n  Open the inspector, type a message, and watch the webhook, the rule and the send.');
  console.log('  Nothing leaves this machine: the Graph API is the local mock.\n');
} else {
  console.log('\n  Point Meta\'s webhook at a public HTTPS URL that reaches this port, then send a message.\n');
}

// kill -HUP <pid> reads config/rules.json again; a file with a mistake is refused and the old rules stay.
process.on('SIGHUP', () => {
  const result = app.reloadRules('SIGHUP');
  console.log(result.ok ? `  rules reloaded: ${result.rules}` : `  rules not reloaded: ${result.error}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await app.stop();
    process.exit(0);
  });
}
