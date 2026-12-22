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

  return {
    mode: chosen,
    host: env.HOST || '127.0.0.1',
    port: positiveInt(env.PORT, 3000, 'PORT'),
    verifyToken: env.WA_VERIFY_TOKEN,
    appSecret: env.WA_APP_SECRET,
    accessToken: env.WA_ACCESS_TOKEN,
    phoneNumberId: env.WA_PHONE_NUMBER_ID,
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
