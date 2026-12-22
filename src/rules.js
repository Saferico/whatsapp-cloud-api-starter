/**
 * The rule engine: rules live in config/rules.json, in order, and the first
 * match wins. A rule can answer with plain text or with an approved template.
 */

export class RulesError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RulesError';
  }
}

const MATCH_KEYS = ['type', 'contains_any', 'equals_any', 'starts_with', 'regex', 'always'];

function asArray(value, where) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new RulesError(`${where} must be an array of strings`);
  for (const item of value) {
    if (typeof item !== 'string') throw new RulesError(`${where} must contain only strings`);
  }
  return value;
}

function normalizeRule(rule, index, seenNames) {
  const where = `rules[${index}]`;
  if (!rule || typeof rule !== 'object' || Array.isArray(rule)) {
    throw new RulesError(`${where} must be an object`);
  }
  if (typeof rule.name !== 'string' || !rule.name.trim()) {
    throw new RulesError(`${where} needs a "name"`);
  }
  const name = rule.name.trim();
  if (seenNames.has(name)) throw new RulesError(`duplicate rule name "${name}"`);
  seenNames.add(name);

  const match = rule.match ?? {};
  if (typeof match !== 'object' || Array.isArray(match)) {
    throw new RulesError(`${where} ("${name}") match must be an object`);
  }
  const unknown = Object.keys(match).filter((key) => !MATCH_KEYS.includes(key) && key !== 'case_sensitive');
  if (unknown.length) {
    throw new RulesError(`${where} ("${name}") has unknown match key(s): ${unknown.join(', ')}`);
  }
  const conditions = MATCH_KEYS.filter((key) => key !== 'type' && match[key] !== undefined && match[key] !== false);
  if (!conditions.length) {
    throw new RulesError(
      `${where} ("${name}") has no match condition. Add contains_any, equals_any, starts_with, regex, or {"always": true} for the catch-all.`
    );
  }

  const type = match.type === undefined ? ['*'] : Array.isArray(match.type) ? match.type : [match.type];
  if (!type.every((t) => typeof t === 'string')) {
    throw new RulesError(`${where} ("${name}") match.type must be a string or an array of strings`);
  }

  const normalizedMatch = {
    type,
    contains_any: asArray(match.contains_any, `${where} ("${name}") contains_any`),
    equals_any: asArray(match.equals_any, `${where} ("${name}") equals_any`),
    starts_with: asArray(match.starts_with, `${where} ("${name}") starts_with`),
    regex: match.regex ?? null,
    always: match.always === true,
    case_sensitive: match.case_sensitive === true,
  };
  if (normalizedMatch.regex !== null) {
    if (typeof normalizedMatch.regex !== 'string') {
      throw new RulesError(`${where} ("${name}") regex must be a string`);
    }
    try {
      // Compiled once here, not on every message.
      Object.defineProperty(normalizedMatch, 'compiled', {
        value: new RegExp(normalizedMatch.regex, normalizedMatch.case_sensitive ? '' : 'i'),
        enumerable: false,
      });
    } catch (error) {
      throw new RulesError(`${where} ("${name}") regex does not compile: ${error.message}`);
    }
  }

  const reply = rule.reply;
  if (!reply || typeof reply !== 'object') {
    throw new RulesError(`${where} ("${name}") needs a reply object`);
  }
  if (reply.kind === 'text') {
    if (typeof reply.text !== 'string' || !reply.text.trim()) {
      throw new RulesError(`${where} ("${name}") text reply needs "text"`);
    }
  } else if (reply.kind === 'template') {
    const template = reply.template;
    if (!template || typeof template.name !== 'string' || !template.name.trim()) {
      throw new RulesError(`${where} ("${name}") template reply needs reply.template.name`);
    }
    if (template.language !== undefined && typeof template.language !== 'string') {
      throw new RulesError(`${where} ("${name}") reply.template.language must be a string like "en_US"`);
    }
    asArray(template.body_params, `${where} ("${name}") reply.template.body_params`);
  } else {
    throw new RulesError(`${where} ("${name}") reply.kind must be "text" or "template", got "${reply.kind}"`);
  }

  return {
    name,
    description: typeof rule.description === 'string' ? rule.description : '',
    enabled: rule.enabled !== false,
    match: normalizedMatch,
    reply: reply.kind === 'text'
      ? { kind: 'text', text: reply.text }
      : {
          kind: 'template',
          template: {
            name: reply.template.name.trim(),
            language: reply.template.language ?? 'en_US',
            body_params: reply.template.body_params ?? [],
          },
        },
  };
}

export function validateRules(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    throw new RulesError('rules file must contain an object with a "rules" array');
  }
  if (!Array.isArray(doc.rules) || doc.rules.length === 0) {
    throw new RulesError('rules file has no rules: add at least one object to "rules"');
  }
  const seen = new Set();
  return doc.rules.map((rule, index) => normalizeRule(rule, index, seen));
}

function contains(haystack, needles, caseSensitive) {
  const text = caseSensitive ? haystack : haystack.toLowerCase();
  return needles.some((needle) => text.includes(caseSensitive ? needle : needle.toLowerCase()));
}

function equalsAny(haystack, needles, caseSensitive) {
  const text = (caseSensitive ? haystack : haystack.toLowerCase()).trim();
  return needles.some((needle) => text === (caseSensitive ? needle : needle.toLowerCase()).trim());
}

function startsWithAny(haystack, needles, caseSensitive) {
  const text = caseSensitive ? haystack : haystack.toLowerCase();
  return needles.some((needle) => text.startsWith(caseSensitive ? needle : needle.toLowerCase()));
}

export function ruleMatches(rule, message) {
  const match = rule.match;
  if (match.type.length && !match.type.includes('*') && !match.type.includes(message.type)) return false;

  const text = message.text ?? '';
  const checks = [];
  if (match.always) checks.push(true);
  if (match.contains_any.length) checks.push(contains(text, match.contains_any, match.case_sensitive));
  if (match.equals_any.length) checks.push(equalsAny(text, match.equals_any, match.case_sensitive));
  if (match.starts_with.length) checks.push(startsWithAny(text, match.starts_with, match.case_sensitive));
  if (match.regex !== null) {
    const pattern = match.compiled ?? new RegExp(match.regex, match.case_sensitive ? '' : 'i');
    checks.push(pattern.test(text));
  }
  return checks.length > 0 && checks.every(Boolean);
}

/** First enabled rule that matches, or null. Order in the file is the priority. */
export function matchRule(rules, message) {
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (ruleMatches(rule, message)) return rule;
  }
  return null;
}

export function render(template, vars) {
  return String(template).replace(/\{\{\s*(\w+)\s*\}\}/g, (whole, key) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : whole
  );
}

export function variablesFor(message, rule) {
  const name = message.name || message.from;
  return {
    name,
    first_name: name.split(/\s+/)[0],
    from: message.from,
    text: message.text ?? '',
    type: message.type ?? '',
    rule: rule?.name ?? '',
    time: new Date().toISOString(),
  };
}

/**
 * Turns a matched rule into the payload the caller sends: a text body, or a
 * template with its body parameters rendered.
 */
export function buildReply(rule, message) {
  const vars = variablesFor(message, rule);
  if (rule.reply.kind === 'text') {
    return { kind: 'text', text: render(rule.reply.text, vars) };
  }
  const { name, language, body_params: bodyParams } = rule.reply.template;
  return {
    kind: 'template',
    template: {
      name,
      language,
      bodyParams: bodyParams.map((param) => render(param, vars)),
    },
  };
}
