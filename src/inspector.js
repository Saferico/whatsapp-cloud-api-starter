import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PAGE = readFileSync(fileURLToPath(new URL('./inspector.html', import.meta.url)), 'utf8');

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);

/** JSON that is safe inside <script>: a rule description with "</script>" cannot end the tag. */
const scriptJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

/**
 * The local inspector page. It is a dev tool: it reads the app's own event log
 * over /mock/state, so what it shows is what the server actually did.
 */
export function inspectorPage({ config, rules }) {
  const html = PAGE
    .replaceAll('{{VERSION}}', escapeHtml(config.version ?? '1.0.0'))
    .replaceAll('{{PHONE_NUMBER_ID}}', escapeHtml(config.phoneNumberId))
    .replaceAll('{{RULE_COUNT}}', String(rules.length))
    .replaceAll('{{RULES}}', scriptJson(rules.map((rule) => ({ name: rule.name, kind: rule.reply.kind, description: rule.description }))));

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
