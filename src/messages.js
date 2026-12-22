/**
 * Message builders: each one checks its input against Meta's documented limits and
 * returns the exact JSON the Cloud API expects. Nothing here talks to the network,
 * so the rules file, the HTTP API and the client all share one set of checks.
 */

/** A bad argument, caught before anything is sent. The HTTP API answers it with 400. */
export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
    this.status = 400;
  }
}

// Meta's limits, from the Cloud API message reference and the interactive message guides.
export const LIMITS = {
  text: 4096,
  caption: 1024,
  templateParam: 1024,
  templateParams: 50,
  buttonsBody: 1024,
  listBody: 4096,
  header: 60,
  footer: 60,
  buttons: 3,
  buttonTitle: 20,
  buttonId: 256,
  listButton: 20,
  sections: 10,
  rows: 10,
  rowTitle: 24,
  rowDescription: 72,
  rowId: 200,
  sectionTitle: 24,
  ctaText: 20,
  filename: 240,
};

export const MEDIA_KINDS = ['image', 'audio', 'video', 'document', 'sticker'];
const CAPTIONED = new Set(['image', 'video', 'document']);

const RECIPIENT = /^\d{6,15}$/;
const TEMPLATE_NAME = /^[a-z0-9_]{1,512}$/;
const LANGUAGE = /^[a-z]{2,3}(_[A-Za-z]{2,4})?$/;

const fail = (message) => {
  throw new ValidationError(message);
};

export function assertRecipient(to) {
  if (typeof to !== 'string' || !RECIPIENT.test(to)) {
    fail(`recipient must be digits only, 6 to 15 of them, in international format without "+" or spaces (e.g. 15551234567), got ${JSON.stringify(to)}`);
  }
}

function str(value, where, { max, required = true, trimmed = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) fail(`${where} is required`);
    return undefined;
  }
  if (typeof value !== 'string') fail(`${where} must be a string`);
  if (required && !value.trim()) fail(`${where} must not be empty`);
  if (trimmed && value !== value.trim()) fail(`${where} must not start or end with a space`);
  if (max && [...value].length > max) fail(`${where} is ${[...value].length} characters, Meta allows ${max}`);
  return value;
}

function httpsUrl(value, where) {
  str(value, where);
  let url;
  try {
    url = new URL(value);
  } catch {
    fail(`${where} is not a URL`);
  }
  if (url.protocol !== 'https:') fail(`${where} must be an https URL, because Meta only fetches media and links over https`);
  return value;
}

function unique(values, where) {
  const seen = new Set();
  for (const value of values) {
    if (seen.has(value)) fail(`${where} "${value}" is used twice`);
    seen.add(value);
  }
}

function withContext(payload, replyTo) {
  if (replyTo === undefined || replyTo === null || replyTo === '') return payload;
  str(replyTo, 'replyTo');
  return { ...payload, context: { message_id: replyTo } };
}

function base(to, type) {
  assertRecipient(to);
  return { messaging_product: 'whatsapp', recipient_type: 'individual', to, type };
}

export function textMessage(to, { text, previewUrl = false, replyTo } = {}) {
  if (typeof text !== 'string' || !text.trim()) fail('text must not be empty');
  if (text.length > LIMITS.text) fail(`text is ${text.length} characters, Meta allows ${LIMITS.text}`);
  return withContext({ ...base(to, 'text'), text: { preview_url: Boolean(previewUrl), body: text } }, replyTo);
}

function templateParams(value, where) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) fail(`${where} must be an array of strings`);
  if (value.length > LIMITS.templateParams) fail(`${where} has ${value.length} items, the most allowed is ${LIMITS.templateParams}`);
  return value.map((item, index) => {
    if (typeof item !== 'string' && typeof item !== 'number') fail(`${where}[${index}] must be a string or a number`);
    const text = String(item);
    if (!text.trim()) fail(`${where}[${index}] is empty, and Meta rejects empty template parameters`);
    if (text.length > LIMITS.templateParam) fail(`${where}[${index}] is longer than ${LIMITS.templateParam} characters`);
    return text;
  });
}

export function templateMessage(to, { name, language = 'en_US', bodyParams = [], headerParams = [], replyTo } = {}) {
  assertRecipient(to);
  if (typeof name !== 'string' || !TEMPLATE_NAME.test(name)) {
    fail(`template name must be lowercase letters, digits and underscores, got ${JSON.stringify(name)}`);
  }
  if (typeof language !== 'string' || !LANGUAGE.test(language)) {
    fail(`template language must be a code like "en_US" or "ar", got ${JSON.stringify(language)}`);
  }
  const header = templateParams(headerParams, 'headerParams');
  const body = templateParams(bodyParams, 'bodyParams');
  const components = [];
  if (header.length) components.push({ type: 'header', parameters: header.map((text) => ({ type: 'text', text })) });
  if (body.length) components.push({ type: 'body', parameters: body.map((text) => ({ type: 'text', text })) });
  return withContext(
    {
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: { name, language: { code: language }, ...(components.length ? { components } : {}) },
    },
    replyTo
  );
}

function mediaObject(kind, { id, link, caption, filename } = {}, where = kind) {
  if (!MEDIA_KINDS.includes(kind)) fail(`media kind must be one of ${MEDIA_KINDS.join(', ')}, got ${JSON.stringify(kind)}`);
  if ((id ? 1 : 0) + (link ? 1 : 0) !== 1) fail(`${where} needs exactly one of "id" (an uploaded media id) or "link" (an https URL)`);
  const media = {};
  if (id) media.id = str(id, `${where}.id`, { max: 200 });
  if (link) media.link = httpsUrl(link, `${where}.link`);
  if (caption !== undefined && caption !== '') {
    if (!CAPTIONED.has(kind)) fail(`${kind} messages cannot carry a caption`);
    media.caption = str(caption, `${where}.caption`, { max: LIMITS.caption });
  }
  if (filename !== undefined && filename !== '') {
    if (kind !== 'document') fail('only a document takes a filename');
    media.filename = str(filename, `${where}.filename`, { max: LIMITS.filename });
  }
  return media;
}

export function mediaMessage(to, kind, { replyTo, ...media } = {}) {
  const object = mediaObject(kind, media);
  return withContext({ ...base(to, kind), [kind]: object }, replyTo);
}

function header(value) {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'string') return { type: 'text', text: str(value, 'header', { max: LIMITS.header }) };
  if (typeof value !== 'object') fail('header must be a string or a media object');
  const { type, ...rest } = value;
  if (type === 'text') return { type: 'text', text: str(rest.text, 'header.text', { max: LIMITS.header }) };
  if (!['image', 'video', 'document'].includes(type)) fail('a media header must be an image, a video or a document');
  return { type, [type]: mediaObject(type, { id: rest.id, link: rest.link, filename: rest.filename }, 'header') };
}

function footer(value) {
  const text = str(value, 'footer', { max: LIMITS.footer, required: false });
  return text === undefined ? undefined : { text };
}

function interactive(to, object, replyTo) {
  return withContext({ ...base(to, 'interactive'), interactive: object }, replyTo);
}

/** Up to three reply buttons. The customer's tap comes back as a button_reply with the button's id. */
export function buttonsMessage(to, { text, buttons, header: head, footer: foot, replyTo } = {}) {
  str(text, 'text', { max: LIMITS.buttonsBody });
  if (!Array.isArray(buttons) || buttons.length < 1 || buttons.length > LIMITS.buttons) {
    fail(`buttons must be an array of 1 to ${LIMITS.buttons} buttons`);
  }
  const list = buttons.map((button, index) => {
    if (!button || typeof button !== 'object') fail(`buttons[${index}] must be an object with "id" and "title"`);
    return {
      type: 'reply',
      reply: {
        id: str(button.id, `buttons[${index}].id`, { max: LIMITS.buttonId, trimmed: true }),
        title: str(button.title, `buttons[${index}].title`, { max: LIMITS.buttonTitle }),
      },
    };
  });
  unique(list.map((b) => b.reply.id), 'button id');
  unique(list.map((b) => b.reply.title), 'button title');
  const h = header(head);
  const f = footer(foot);
  return interactive(
    to,
    { type: 'button', ...(h ? { header: h } : {}), body: { text }, ...(f ? { footer: f } : {}), action: { buttons: list } },
    replyTo
  );
}

/** A menu: one button that opens up to ten rows in up to ten sections. */
export function listMessage(to, { text, button, sections, header: head, footer: foot, replyTo } = {}) {
  str(text, 'text', { max: LIMITS.listBody });
  str(button, 'button', { max: LIMITS.listButton });
  if (!Array.isArray(sections) || sections.length < 1 || sections.length > LIMITS.sections) {
    fail(`sections must be an array of 1 to ${LIMITS.sections} sections`);
  }
  let rows = 0;
  const ids = [];
  const built = sections.map((section, s) => {
    if (!section || typeof section !== 'object') fail(`sections[${s}] must be an object with "rows"`);
    const title = str(section.title, `sections[${s}].title`, { max: LIMITS.sectionTitle, required: sections.length > 1 });
    if (!Array.isArray(section.rows) || section.rows.length < 1) fail(`sections[${s}].rows must have at least one row`);
    const builtRows = section.rows.map((row, r) => {
      const where = `sections[${s}].rows[${r}]`;
      if (!row || typeof row !== 'object') fail(`${where} must be an object with "id" and "title"`);
      rows += 1;
      const id = str(row.id, `${where}.id`, { max: LIMITS.rowId, trimmed: true });
      ids.push(id);
      const description = str(row.description, `${where}.description`, { max: LIMITS.rowDescription, required: false });
      return { id, title: str(row.title, `${where}.title`, { max: LIMITS.rowTitle }), ...(description ? { description } : {}) };
    });
    return { ...(title ? { title } : {}), rows: builtRows };
  });
  if (rows > LIMITS.rows) fail(`a list can hold ${LIMITS.rows} rows across all its sections, this one has ${rows}`);
  unique(ids, 'row id');
  const h = head === undefined || head === null || head === '' ? undefined : { type: 'text', text: str(head, 'header', { max: LIMITS.header }) };
  const f = footer(foot);
  return interactive(
    to,
    { type: 'list', ...(h ? { header: h } : {}), body: { text }, ...(f ? { footer: f } : {}), action: { button, sections: built } },
    replyTo
  );
}

/** A message with one button that opens a URL. Use it instead of pasting a bare link. */
export function ctaUrlMessage(to, { text, label, url, header: head, footer: foot, replyTo } = {}) {
  str(text, 'text', { max: LIMITS.buttonsBody });
  str(label, 'label', { max: LIMITS.ctaText });
  httpsUrl(url, 'url');
  const h = head === undefined || head === null || head === '' ? undefined : { type: 'text', text: str(head, 'header', { max: LIMITS.header }) };
  const f = footer(foot);
  return interactive(
    to,
    {
      type: 'cta_url',
      ...(h ? { header: h } : {}),
      body: { text },
      ...(f ? { footer: f } : {}),
      action: { name: 'cta_url', parameters: { display_text: label, url } },
    },
    replyTo
  );
}

export function locationMessage(to, { latitude, longitude, name, address, replyTo } = {}) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) fail('latitude must be a number from -90 to 90');
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) fail('longitude must be a number from -180 to 180');
  const n = str(name, 'name', { required: false, max: 1000 });
  const a = str(address, 'address', { required: false, max: 1000 });
  return withContext(
    { ...base(to, 'location'), location: { latitude: lat, longitude: lon, ...(n ? { name: n } : {}), ...(a ? { address: a } : {}) } },
    replyTo
  );
}

/** A reaction on one of the customer's messages. An empty emoji removes it. */
export function reactionMessage(to, { messageId, emoji = '' } = {}) {
  str(messageId, 'messageId');
  if (typeof emoji !== 'string' || [...emoji].length > 8) fail('emoji must be a single emoji, or "" to remove the reaction');
  return { ...base(to, 'reaction'), reaction: { message_id: messageId, emoji } };
}

/**
 * One entry point for every kind, used by the rules, the HTTP API and code handlers:
 * a reply object { kind, ...fields } in, the Cloud API payload out.
 */
export const REPLY_KINDS = ['text', 'template', ...MEDIA_KINDS, 'buttons', 'list', 'cta_url', 'location', 'reaction'];

export function buildMessage(to, reply) {
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) fail('message must be an object with a "kind"');
  const { kind, ...fields } = reply;
  switch (kind) {
    case 'text':
      return textMessage(to, fields);
    case 'template':
      return templateMessage(to, fields);
    case 'buttons':
      return buttonsMessage(to, fields);
    case 'list':
      return listMessage(to, fields);
    case 'cta_url':
      return ctaUrlMessage(to, fields);
    case 'location':
      return locationMessage(to, fields);
    case 'reaction':
      return reactionMessage(to, fields);
    default:
      if (MEDIA_KINDS.includes(kind)) return mediaMessage(to, kind, fields);
      return fail(`message kind must be one of ${REPLY_KINDS.join(', ')}, got ${JSON.stringify(kind)}`);
  }
}

/** One line a person can read, for the event log and the inspector. */
export function summarize(reply) {
  switch (reply.kind) {
    case 'text':
      return reply.text;
    case 'template':
      return `${reply.name} (${reply.language ?? 'en_US'}) · ${(reply.bodyParams ?? []).length} parameters: ${(reply.bodyParams ?? []).join(' · ')}`;
    case 'buttons':
      return `${reply.text}  [${reply.buttons.map((b) => b.title).join('] [')}]`;
    case 'list':
      return `${reply.text}  ☰ ${reply.button}: ${reply.sections.flatMap((s) => s.rows.map((r) => r.title)).join(' · ')}`;
    case 'cta_url':
      return `${reply.text}  ↗ ${reply.label}`;
    case 'location':
      return `📍 ${reply.name ?? ''} ${reply.address ?? ''} (${reply.latitude}, ${reply.longitude})`.replace(/\s+/g, ' ').trim();
    case 'reaction':
      return `reacted ${reply.emoji || '(removed)'}`;
    default:
      return `${reply.kind}${reply.caption ? `: ${reply.caption}` : ''}${reply.filename ? ` (${reply.filename})` : ''}`;
  }
}
