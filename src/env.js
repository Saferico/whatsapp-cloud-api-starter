import { readFileSync } from 'node:fs';

/**
 * Minimal .env reader, so the starter has no dependency for it.
 * Real environment variables always win over the file.
 */
export function loadEnvFile(path = '.env', env = process.env) {
  let raw;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    return env;
  }
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim().replace(/^export\s+/, '');
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = trimmed.slice(eq + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    } else {
      // An unquoted value ends at " #", so `PORT=3000  # comment` reads as 3000.
      const hash = value.search(/\s#/);
      if (hash !== -1) value = value.slice(0, hash).trim();
    }
    if (!Object.prototype.hasOwnProperty.call(env, key)) env[key] = value;
  }
  return env;
}
