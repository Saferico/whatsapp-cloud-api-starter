import { readFileSync } from 'node:fs';
import { loadEnvFile } from './env.js';
import { DEFAULT_GRAPH_VERSION } from './whatsapp.js';

export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
  }
}

const MOCK_DEFAULTS = {
  WA_VERIFY_TOKEN: 'mock-verify-token',
  WA_APP_SECRET: 'mock-app-secret',
  WA_ACCESS_TOKEN: 'mock-access-token',
  WA_PHONE_NUMBER_ID: '106540352242922',
};

const LIVE_REQUIRED = [
  ['WA_VERIFY_TOKEN', 'the token you type into Meta\'s webhook form'],
  ['WA_APP_SECRET', 'App settings > Basic > App secret, used to check X-Hub-Signature-256'],
  ['WA_ACCESS_TOKEN', 'the token from your WhatsApp test number or system user'],
  ['WA_PHONE_NUMBER_ID', 'WhatsApp > API setup, the numeric id, not the display number'],
];

function positiveInt(value, fallback, name) {
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new ConfigError(`${name} must be a non-negative integer, got "${value}"`);
  return n;
}

/** A comma-separated list in the environment, or the defaults. An empty value turns the feature off. */
function keywords(value, defaults) {
  if (value === undefined) return defaults;
  return value.split(',').map((word) => word.trim().toLowerCase()).filter(Boolean);
}

function flowPath(value) {
  const path = value || '/flows';
  if (!/^\/[A-Za-z0-9/_-]{1,100}$/.test(path) || ['/webhook', '/health', '/api', '/mock'].some((taken) => path === taken || path.startsWith(`${taken}/`))) {
    throw new ConfigError(`WA_FLOW_PATH must be a path like "/flows" that no other route uses, got "${path}"`);
  }
  return path;
}

/** WA_FLOW_PRIVATE_KEY is the path to a PEM file, or the PEM itself with \n for line breaks. */
function flowKey(value) {
  if (!value) return '';
  if (value.trim().startsWith('-----BEGIN')) return value.replace(/\\n/g, '\n');
  try {
    return readFileSync(value, 'utf8');
  } catch (error) {
    throw new ConfigError(`WA_FLOW_PRIVATE_KEY points at "${value}", which cannot be read: ${error.message}`);
  }
}

/** WA_FORWARD_URL: where events are posted. Live mode wants https and a secret, except for a receiver on this machine. */
function forwardUrl(value, secret, mode) {
  if (!value) return '';
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigError(`WA_FORWARD_URL must be a full URL like https://example.com/hooks/whatsapp, got "${value}"`);
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!['http:', 'https:'].includes(url.protocol)) throw new ConfigError('WA_FORWARD_URL must be http or https');
  if (mode === 'live' && url.protocol !== 'https:' && !local) {
    throw new ConfigError('WA_FORWARD_URL must be https in live mode: the events carry your customers\' messages');
  }
  if (mode === 'live' && !secret && !local) {
    throw new ConfigError('set WA_FORWARD_SECRET with WA_FORWARD_URL, so the receiver can check that the events came from this app');
  }
  return url.toString();
}

/**
 * Builds the runtime config from an env-like object.
 * mode: 'mock' runs with a local fake Graph API, 'live' talks to Meta.
 */
export function buildConfig(env = process.env, { mode } = {}) {
  const chosen = mode ?? (env.WA_MODE === 'live' ? 'live' : 'mock');
  if (chosen !== 'mock' && chosen !== 'live') {
    throw new ConfigError(`WA_MODE must be "mock" or "live", got "${chosen}"`);
  }

  if (chosen === 'live') {
    const missing = LIVE_REQUIRED.filter(([key]) => !env[key]).map(([key, what]) => `  ${key}  ${what}`);
    if (missing.length) {
      throw new ConfigError(
        `live mode needs ${missing.length} more variable(s):\n${missing.join('\n')}\n` +
          'Copy .env.example to .env and fill them in, or run "npm run mock" to try the app without a Meta app.'
      );
    }
  } else {
    // Mock mode always uses the mock values, even when .env holds real ones, so a
    // real access token never travels and /mock/inbound never signs with a real app secret.
    for (const [key, value] of Object.entries(MOCK_DEFAULTS)) env[key] = value;
  }

  const graphVersion = env.WA_GRAPH_VERSION || DEFAULT_GRAPH_VERSION;
  if (!/^v\d+\.\d+$/.test(graphVersion)) {
    throw new ConfigError(`WA_GRAPH_VERSION must look like "${DEFAULT_GRAPH_VERSION}", got "${graphVersion}"`);
  }
  const graphBaseUrl = (env.WA_GRAPH_BASE_URL || 'https://graph.facebook.com').replace(/\/+$/, '');
  if (chosen === 'live' && !graphBaseUrl.startsWith('https://')) {
    throw new ConfigError(`WA_GRAPH_BASE_URL must be https in live mode, so the access token is never sent in the clear, got "${graphBaseUrl}"`);
  }
  if (chosen === 'live' && !/^\d+$/.test(env.WA_PHONE_NUMBER_ID)) {
    throw new ConfigError('WA_PHONE_NUMBER_ID must be the numeric id from WhatsApp > API setup, not the display number');
  }

  // More numbers on the same business account: WA_PHONE_NUMBER_IDS lists the others, and each
  // customer is answered from the number they wrote to. WA_PHONE_NUMBER_ID stays the default.
  const extraNumbers = (env.WA_PHONE_NUMBER_IDS ?? '').split(',').map((id) => id.trim()).filter(Boolean);
  for (const id of extraNumbers) {
    if (!/^\d{1,20}$/.test(id)) throw new ConfigError(`WA_PHONE_NUMBER_IDS must be numeric phone number ids separated by commas, got "${id}"`);
  }
  const phoneNumberIds = [...new Set([env.WA_PHONE_NUMBER_ID, ...extraNumbers])];

  return {
    mode: chosen,
    host: env.HOST || '127.0.0.1',
    port: positiveInt(env.PORT, 3000, 'PORT'),
    verifyToken: env.WA_VERIFY_TOKEN,
    appSecret: env.WA_APP_SECRET,
    accessToken: env.WA_ACCESS_TOKEN,
    phoneNumberId: env.WA_PHONE_NUMBER_ID,
    phoneNumberIds,
    graphBaseUrl,
    graphVersion,
    rulesPath: env.WA_RULES || 'config/rules.json',
    adminToken: env.ADMIN_TOKEN || '',
    bodyLimitBytes: positiveInt(env.WA_BODY_LIMIT, 1024 * 1024, 'WA_BODY_LIMIT'),
    dedupeTtlSeconds: positiveInt(env.WA_DEDUPE_TTL, 600, 'WA_DEDUPE_TTL'),
    requestTimeoutMs: positiveInt(env.WA_REQUEST_TIMEOUT, 10000, 'WA_REQUEST_TIMEOUT'),
    markRead: env.WA_MARK_READ === 'true',
    maxRetries: positiveInt(env.WA_MAX_RETRIES, 2, 'WA_MAX_RETRIES'),
    handlerPath: env.WA_HANDLER || '',
    flowPath: flowPath(env.WA_FLOW_PATH),
    stateFile: env.WA_STATE_FILE || '',
    sessionTtlSeconds: positiveInt(env.WA_SESSION_TTL, 86400, 'WA_SESSION_TTL'),
    // Meta's default is 80 messages a second per number; 20 leaves room. Mock mode needs no pacing.
    maxSendsPerSecond: positiveInt(env.WA_MAX_SENDS_PER_SECOND, chosen === 'live' ? 20 : 0, 'WA_MAX_SENDS_PER_SECOND'),
    optOutKeywords: keywords(env.WA_OPT_OUT_KEYWORDS, ['stop', 'unsubscribe', 'إلغاء', 'الغاء', 'ايقاف', 'إيقاف']),
    optInKeywords: keywords(env.WA_OPT_IN_KEYWORDS, ['start', 'subscribe', 'اشتراك']),
    optOutReply: env.WA_OPT_OUT_REPLY ?? 'You will not get messages from us unless you write first. Send START to change your mind. / مش هتوصلك رسايل مننا غير لما تكتبلنا. ابعت START لو غيرت رأيك.',
    optInReply: env.WA_OPT_IN_REPLY ?? 'Welcome back, you will get our updates again. / أهلاً بيك تاني، هتوصلك أخبارنا من جديد.',
    handoffTtlSeconds: positiveInt(env.WA_HANDOFF_TTL, 43200, 'WA_HANDOFF_TTL'),
    forwardUrl: forwardUrl(env.WA_FORWARD_URL, env.WA_FORWARD_SECRET, chosen),
    forwardSecret: env.WA_FORWARD_SECRET || '',
    mockStatuses: env.WA_MOCK_STATUSES === undefined ? null : env.WA_MOCK_STATUSES === 'true',
    // Mock mode makes its own throwaway key, so a real one is only read in live mode.
    flowPrivateKeyPem: chosen === 'live' ? flowKey(env.WA_FLOW_PRIVATE_KEY) : '',
    flowKeyPassphrase: chosen === 'live' ? env.WA_FLOW_KEY_PASSPHRASE || '' : '',
  };
}

export function configFromEnv({ mode } = {}) {
  loadEnvFile();
  return buildConfig(process.env, { mode });
}

/** The token is never printed in full, not in logs and not in the inspector. */
export function maskSecret(value) {
  if (!value) return '(unset)';
  // Short secrets show nothing. Long ones show only the last 4 characters, with a
  // fixed-width mask, so neither the start nor the length of the secret leaks.
  if (value.length < 20) return '********';
  return `********${value.slice(-4)}`;
}
