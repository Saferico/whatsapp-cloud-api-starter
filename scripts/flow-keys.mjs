/**
 * Makes the RSA key pair a WhatsApp Flows endpoint needs, and optionally uploads the
 * public half to Meta for your phone number.
 *
 *   npm run flow-keys                       writes keys/flow-private.pem and keys/flow-public.pem
 *   npm run flow-keys -- --passphrase x     encrypts the private key with a passphrase
 *   npm run flow-keys -- --upload           also uploads the public key (live mode, uses .env)
 *   npm run flow-keys -- --upload --mock    does the upload against the local mock instead
 *
 * The private key never leaves this machine. keys/ is in .gitignore.
 */
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { loadEnvFile } from '../src/env.js';
import { buildConfig } from '../src/config.js';
import { generateFlowKeys } from '../src/flows.js';
import { WhatsAppClient } from '../src/whatsapp.js';
import { startMockGraph } from '../src/mock-graph.js';

const has = (flag) => process.argv.includes(`--${flag}`);
const arg = (name) => {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 ? process.argv[index + 1] : undefined;
};

const dir = arg('dir') ?? 'keys';
const privatePath = `${dir}/flow-private.pem`;
const publicPath = `${dir}/flow-public.pem`;

let publicKey;
if (existsSync(privatePath) && !has('force')) {
  console.log(`${privatePath} already exists; keeping it (pass --force to make a new pair).`);
  publicKey = readFileSync(publicPath, 'utf8');
} else {
  const pair = generateFlowKeys({ passphrase: arg('passphrase') });
  mkdirSync(dir, { recursive: true });
  writeFileSync(privatePath, pair.privateKey, { mode: 0o600 });
  writeFileSync(publicPath, pair.publicKey);
  publicKey = pair.publicKey;
  console.log(`wrote ${privatePath} (keep it secret) and ${publicPath}`);
}
console.log(`\nSet WA_FLOW_PRIVATE_KEY=${privatePath}${arg('passphrase') ? ' and WA_FLOW_KEY_PASSPHRASE' : ''} in .env.\n`);

if (has('upload')) {
  loadEnvFile();
  const useMock = has('mock');
  const config = buildConfig(process.env, { mode: useMock ? 'mock' : 'live' });
  const mock = useMock ? await startMockGraph({ port: 0 }) : null;
  const client = new WhatsAppClient({
    accessToken: config.accessToken,
    phoneNumberId: config.phoneNumberId,
    graphBaseUrl: mock ? mock.url : config.graphBaseUrl,
    graphVersion: config.graphVersion,
  });
  try {
    await client.uploadFlowPublicKey(publicKey);
    const { status } = await client.getFlowPublicKey();
    console.log(`uploaded the public key for phone number id ${config.phoneNumberId}: signature status ${status || 'unknown'}`);
  } catch (error) {
    console.error(`upload failed: ${error.message}`);
    process.exitCode = 1;
  } finally {
    if (mock) await mock.close();
  }
} else {
  console.log('Upload the public key with: npm run flow-keys -- --upload');
}
