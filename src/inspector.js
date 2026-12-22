import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PAGE = readFileSync(fileURLToPath(new URL('./inspector.html', import.meta.url)), 'utf8');

/**
 * The local inspector page. It is a dev tool: it reads the app's own event log
 * over /mock/state, so what it shows is what the server actually did.
 */
export function inspectorPage({ config, rules }) {
  const html = PAGE
    .replaceAll('{{VERSION}}', config.version ?? '1.0.0')
    .replaceAll('{{PHONE_NUMBER_ID}}', config.phoneNumberId)
    .replaceAll('{{RULE_COUNT}}', String(rules.length))
    .replaceAll('{{RULES}}', JSON.stringify(rules.map((rule) => ({ name: rule.name, kind: rule.reply.kind, description: rule.description }))));

  return {
    html,
    rules: rules.map((rule) => ({
      name: rule.name,
      kind: rule.reply.kind,
      description: rule.description,
      enabled: rule.enabled,
    })),
  };
}
