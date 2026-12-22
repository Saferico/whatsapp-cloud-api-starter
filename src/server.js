import { buildConfig } from './config.js';
import { loadEnvFile } from './env.js';
import { createApp } from './app.js';
import { maskSecret } from './config.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pkg = JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'));

loadEnvFile();
const mock = process.argv.includes('--mock');
const config = buildConfig(process.env, { mode: mock ? 'mock' : undefined });
config.version = pkg.version;

const app = await createApp(config);
await app.start();

const line = (label, value) => console.log(`  ${label.padEnd(16)} ${value}`);
console.log(`\nWhatsApp Cloud API starter v${pkg.version}  (${config.mode} mode)\n`);
line('listening on', app.url);
line('webhook', `GET/POST ${app.url}/webhook`);
line('verify token', maskSecret(config.verifyToken));
line('app secret', maskSecret(config.appSecret));
line('access token', maskSecret(config.accessToken));
line('phone number id', config.phoneNumberId);
line('rules', `${app.rules.length} from ${config.rulesPath}`);
if (config.mode === 'mock') {
  line('mock Graph API', app.state.mockGraphUrl);
  line('inspector', app.url);
  console.log('\n  Open the inspector, type a message, and watch the webhook, the rule and the send.');
  console.log('  Nothing leaves this machine: the Graph API is the local mock.\n');
} else {
  console.log('\n  Point Meta\'s webhook at a public HTTPS URL that reaches this port, then send a message.\n');
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await app.stop();
    process.exit(0);
  });
}
