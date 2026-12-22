import { loadEnvFile } from '../src/env.js';
import { buildConfig } from '../src/config.js';
import { WhatsAppClient } from '../src/whatsapp.js';
import { startMockGraph } from '../src/mock-graph.js';

function arg(name, fallback = undefined) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 ? process.argv[index + 1] : fallback;
}
function args(name) {
  const values = [];
  for (let i = 0; i < process.argv.length; i += 1) {
    if (process.argv[i] === `--${name}`) values.push(process.argv[i + 1]);
  }
  return values;
}

loadEnvFile();
const useMock = process.argv.includes('--mock');
const config = buildConfig(process.env, { mode: useMock ? 'mock' : undefined });
const to = arg('to');
const name = arg('name', 'order_update');
const language = arg('language', 'en_US');
const bodyParams = args('param');

if (!to) {
  console.error(
    'usage: npm run send-template -- --to 15551234567 --name order_update --language en_US --param "Nour" --param "#1042" --param "out for delivery today"'
  );
  process.exit(2);
}

let mock = null;
let graphBaseUrl = config.graphBaseUrl;
if (config.mode === 'mock') {
  mock = await startMockGraph({ port: 0 });
  graphBaseUrl = mock.url;
  console.log(`mock Graph API on ${mock.url} (the template itself is not checked against Meta here)\n`);
}

const client = new WhatsAppClient({
  accessToken: config.accessToken,
  phoneNumberId: config.phoneNumberId,
  graphBaseUrl,
  graphVersion: config.graphVersion,
  timeoutMs: config.requestTimeoutMs,
});

try {
  const sent = await client.sendTemplate(to, { name, language, bodyParams });
  console.log(`POST ${client.messagesUrl}`);
  if (mock) console.log(JSON.stringify(mock.requests[0].body, null, 2));
  console.log(`\n-> ${sent.status} ${sent.messageId}`);
} catch (error) {
  console.error(`failed: ${error.message}`);
  if (error.body) console.error(JSON.stringify(error.body, null, 2));
  process.exitCode = 1;
} finally {
  if (mock) await mock.close();
}
