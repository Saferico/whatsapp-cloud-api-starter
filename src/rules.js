/**
 * The rule engine: rules live in config/rules.json, in order, and the first
 * match wins. A rule can answer with plain text or with an approved template.
 */

import { REPLY_KINDS, buildMessage, summarize } from './messages.js';
import { HoursError, isOpen, nextOpening, parseBusinessHours } from './hours.js';

export class RulesError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RulesError';
  }
}

const MATCH_KEYS = ['type', 'contains_any', 'equals_any', 'starts_with', 'regex', 'id_any', 'always', 'hours', 'business_number'];
// Filters narrow a rule down; they are not a reason to match on their own.
const FILTER_KEYS = ['type', 'hours', 'business_number'];

function asArray(value, where) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new RulesError(`${where} must be an array of strings`);
  for (const item of value) {
    if (typeof item !== 'string') throw new RulesError(`${where} must contain only strings`);
  }
  return value;
}

function normalizeRule(rule, index, seenNames, hours) {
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
  const conditions = MATCH_KEYS.filter((key) => !FILTER_KEYS.includes(key) && match[key] !== undefined && match[key] !== false);
  if (!conditions.length) {
    throw new RulesError(
      `${where} ("${name}") has no match condition. Add contains_any, equals_any, starts_with, regex, id_any, or {"always": true} for the catch-all.`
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
    id_any: asArray(match.id_any, `${where} ("${name}") id_any`),
    regex: match.regex ?? null,
    always: match.always === true,
    case_sensitive: match.case_sensitive === true,
    hours: match.hours ?? null,
    // Which of your numbers the message was sent to, when one app answers several.
    business_number: asArray(match.business_number === undefined ? undefined : [].concat(match.business_number), `${where} ("${name}") business_number`),
  };
  if (normalizedMatch.hours !== null) {
    if (!['open', 'closed'].includes(normalizedMatch.hours)) {
      throw new RulesError(`${where} ("${name}") match.hours must be "open" or "closed"`);
    }
    if (!hours) throw new RulesError(`${where} ("${name}") uses match.hours, so the rules file needs a "business_hours" block`);
  }
  const tags = rule.tag === undefined ? [] : [].concat(rule.tag);
  if (!tags.every((tag) => typeof tag === 'string' && /^[\p{L}\p{N}_-]{1,40}$/u.test(tag.trim()))) {
    throw new RulesError(`${where} ("${name}") tag must be a word or a list of words (letters, digits, - and _), like "lead" or ["lead", "vip"]`);
  }
  if (rule.handoff !== undefined && typeof rule.handoff !== 'boolean') {
    throw new RulesError(`${where} ("${name}") handoff must be true or false`);
  }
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
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
    throw new RulesError(`${where} ("${name}") needs a reply object`);
  }
  if (!REPLY_KINDS.includes(reply.kind)) {
    throw new RulesError(`${where} ("${name}") reply.kind must be one of ${REPLY_KINDS.join(', ')}, got "${reply.kind}"`);
  }
  let normalizedReply;
  if (reply.kind === 'text') {
    if (typeof reply.text !== 'string' || !reply.text.trim()) {
      throw new RulesError(`${where} ("${name}") text reply needs "text"`);
    }
    normalizedReply = { kind: 'text', text: reply.text };
  } else if (reply.kind === 'template') {
    const template = reply.template;
    if (!template || typeof template.name !== 'string' || !template.name.trim()) {
      throw new RulesError(`${where} ("${name}") template reply needs reply.template.name`);
    }
    if (template.language !== undefined && typeof template.language !== 'string') {
      throw new RulesError(`${where} ("${name}") reply.template.language must be a string like "en_US"`);
    }
    asArray(template.body_params, `${where} ("${name}") reply.template.body_params`);
    normalizedReply = {
      kind: 'template',
      template: {
        name: template.name.trim(),
        language: template.language ?? 'en_US',
        body_params: template.body_params ?? [],
      },
    };
  } else {
    const { quote, ...fields } = reply;
    normalizedReply = fields;
  }
  if (reply.quote !== undefined && typeof reply.quote !== 'boolean') {
    throw new RulesError(`${where} ("${name}") reply.quote must be true or false`);
  }
  normalizedReply.quote = reply.quote === true;

  // The reply is built once now, with sample values, through the same code that builds
  // the real message, so a button title that is too long fails at start-up, not at 2 a.m.
  try {
    buildMessage('15550100000', sendable(renderReply(normalizedReply, SAMPLE_VARS), SAMPLE_MESSAGE));
  } catch (error) {
    throw new RulesError(`${where} ("${name}") reply is not a message Meta would accept: ${error.message}`);
  }

  const normalized = {
    name,
    description: typeof rule.description === 'string' ? rule.description : '',
    enabled: rule.enabled !== false,
    handoff: rule.handoff === true,
    tags: tags.map((tag) => tag.trim().toLowerCase()),
    match: normalizedMatch,
    reply: normalizedReply,
  };
  Object.defineProperty(normalized, 'hours', { value: hours, enumerable: false });
  return normalized;
}

const SAMPLE_VARS = {
  name: 'Nour Hassan',
  first_name: 'Nour',
  from: '15550100000',
  text: 'sample',
  type: 'text',
  rule: 'sample',
  reply_id: 'sample',
  order_items: '2',
  order_total: '1,000 EGP',
  flow_token: 'sample',
  time: '2026-01-01T00:00:00.000Z',
  opens_next: 'Sat at 10:00',
  opens_next_ar: 'السبت الساعة 10:00',
};
const SAMPLE_MESSAGE = { id: 'wamid.sample' };

export function validateRules(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    throw new RulesError('rules file must contain an object with a "rules" array');
  }
  if (!Array.isArray(doc.rules) || doc.rules.length === 0) {
    throw new RulesError('rules file has no rules: add at least one object to "rules"');
  }
  let hours = null;
  try {
    hours = parseBusinessHours(doc.business_hours);
  } catch (error) {
    if (error instanceof HoursError) throw new RulesError(error.message);
    throw error;
  }
  const seen = new Set();
  const rules = doc.rules.map((rule, index) => normalizeRule(rule, index, seen, hours));
  Object.defineProperty(rules, 'businessHours', { value: hours, enumerable: false });
  return rules;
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

export function ruleMatches(rule, message, { now = new Date(), number = '' } = {}) {
  const match = rule.match;
  if (match.business_number.length && !match.business_number.includes(String(number || message.phoneNumberId || ''))) return false;
  // Business hours are looked at last, and only for a rule that matched otherwise: they cost a clock read.
  const hoursOk = () => match.hours === null || (match.hours === 'open') === isOpen(rule.hours, now);
  // "flow" in a type list means a completed WhatsApp Flow, which Meta sends as an interactive message.
  const typeOk = match.type.includes('*') || match.type.includes(message.type) || (Boolean(message.flow) && match.type.includes('flow'));
  if (match.type.length && !typeOk) return false;

  // A tapped button or list row is matched by its id, which stays the same in every
  // language, before any text condition is looked at.
  if (match.id_any.length && message.replyId && match.id_any.includes(message.replyId)) return hoursOk();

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
  return checks.length > 0 && checks.every(Boolean) && hoursOk();
}

/** First enabled rule that matches, or null. Order in the file is the priority. */
export function matchRule(rules, message, options = {}) {
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (ruleMatches(rule, message, options)) return rule;
  }
  return null;
}

export function render(template, vars) {
  return String(template).replace(/\{\{\s*(\w+)\s*\}\}/g, (whole, key) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : whole
  );
}

export function variablesFor(message, rule, { now = new Date() } = {}) {
  const name = message.name || message.from;
  const opening = rule?.hours ? nextOpening(rule.hours, now) : null;
  return {
    name,
    first_name: name.split(/\s+/)[0],
    from: message.from,
    text: message.text ?? '',
    type: message.type ?? '',
    rule: rule?.name ?? '',
    reply_id: message.replyId ?? '',
    order_items: String(message.order?.items?.reduce((sum, item) => sum + (item.quantity || 0), 0) ?? ''),
    order_total: message.order ? Object.entries(message.order.totals).map(([currency, total]) => `${total.toLocaleString('en-US')} ${currency}`).join(' + ') : '',
    flow_token: message.flow?.flowToken ?? '',
    time: now.toISOString(),
    opens_next: opening?.en ?? '',
    opens_next_ar: opening?.ar ?? '',
  };
}

/** Renders {{placeholders}} in every string of a reply, however deep, and leaves numbers alone. */
export function renderReply(value, vars) {
  if (typeof value === 'string') return render(value, vars);
  if (Array.isArray(value)) return value.map((item) => renderReply(item, vars));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, renderReply(item, vars)]));
  }
  return value;
}

/**
 * Turns a matched rule into the reply the caller sends: a text body, a template with
 * its body parameters rendered, or any other kind with its placeholders filled in.
 */
export function buildReply(rule, message, options = {}) {
  const vars = variablesFor(message, rule, options);
  const reply = renderReply(rule.reply, vars);
  if (reply.kind === 'text') return { kind: 'text', text: reply.text, quote: reply.quote };
  if (reply.kind === 'template') {
    const { name, language, body_params: bodyParams } = reply.template;
    return { kind: 'template', template: { name, language, bodyParams }, quote: reply.quote };
  }
  return reply;
}

/** The reply in the shape client.send() takes, with the quote and the reaction target filled in. */
export function sendable(reply, message) {
  const { quote, template, ...rest } = reply;
  const out = reply.kind === 'template' ? { kind: 'template', ...template } : { ...rest };
  if (out.kind === 'template' && template.body_params) {
    out.bodyParams = template.body_params;
    delete out.body_params;
  }
  if (out.kind === 'reaction') out.messageId = message.id;
  else if (quote && message?.id) out.replyTo = message.id;
  return out;
}

export { summarize };
