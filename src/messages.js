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
  flowCta: 30,
  products: 30,
  productBody: 1024,
  contacts: 257,
  coupon: 20,
  templateButtons: 10,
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

const TEMPLATE_BUTTONS = ['quick_reply', 'url', 'copy_code'];

/**
 * A template message. Beyond text parameters it takes a media header (image, video or
 * a PDF document, by id or link) and values for the template's buttons: a quick-reply
 * payload, the suffix of a dynamic URL, or the coupon a copy-code button copies.
 */
export function templateMessage(to, { name, language = 'en_US', bodyParams = [], headerParams = [], headerMedia, buttons = [], replyTo } = {}) {
  assertRecipient(to);
  if (typeof name !== 'string' || !TEMPLATE_NAME.test(name)) {
    fail(`template name must be lowercase letters, digits and underscores, got ${JSON.stringify(name)}`);
  }
  if (typeof language !== 'string' || !LANGUAGE.test(language)) {
    fail(`template language must be a code like "en_US" or "ar", got ${JSON.stringify(language)}`);
  }
  const header = templateParams(headerParams, 'headerParams');
  const body = templateParams(bodyParams, 'bodyParams');
  if (headerMedia && header.length) fail('a template header is either text parameters or media, not both');
  const components = [];
  if (header.length) components.push({ type: 'header', parameters: header.map((text) => ({ type: 'text', text })) });
  if (headerMedia) {
    if (typeof headerMedia !== 'object') fail('headerMedia must be an object like { type: "image", link: "https://..." }');
    const { type, ...rest } = headerMedia;
    if (!['image', 'video', 'document'].includes(type)) fail('headerMedia.type must be image, video or document');
    if (rest.caption) fail('Meta does not take a caption on a template media header');
    components.push({ type: 'header', parameters: [{ type, [type]: mediaObject(type, rest, 'headerMedia') }] });
  }
  if (body.length) components.push({ type: 'body', parameters: body.map((text) => ({ type: 'text', text })) });
  if (!Array.isArray(buttons)) fail('buttons must be an array');
  if (buttons.length > LIMITS.templateButtons) fail(`a template has at most ${LIMITS.templateButtons} buttons`);
  const indexes = [];
  for (const [i, button] of buttons.entries()) {
    const where = `buttons[${i}]`;
    if (!button || typeof button !== 'object') fail(`${where} must be an object`);
    if (!TEMPLATE_BUTTONS.includes(button.type)) fail(`${where}.type must be one of ${TEMPLATE_BUTTONS.join(', ')}`);
    const index = button.index ?? i;
    if (!Number.isInteger(index) || index < 0 || index > 9) fail(`${where}.index must be a whole number from 0 to 9`);
    indexes.push(String(index));
    let parameter;
    if (button.type === 'quick_reply') parameter = { type: 'payload', payload: str(button.payload, `${where}.payload`, { max: 1000 }) };
    if (button.type === 'url') parameter = { type: 'text', text: str(button.text, `${where}.text`, { max: 2000 }) };
    if (button.type === 'copy_code') parameter = { type: 'coupon_code', coupon_code: str(button.code, `${where}.code`, { max: LIMITS.coupon }) };
    components.push({ type: 'button', sub_type: button.type, index, parameters: [parameter] });
  }
  unique(indexes, 'button index');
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

/**
 * Asks the customer to share their location: WhatsApp shows a "Send location" button
 * under the text, and the answer arrives as an ordinary location message.
 */
export function locationRequestMessage(to, { text, replyTo } = {}) {
  str(text, 'text', { max: LIMITS.buttonsBody });
  return interactive(to, { type: 'location_request_message', body: { text }, action: { name: 'send_location' } }, replyTo);
}

/**
 * A WhatsApp Flow: a form the customer fills in without leaving the chat. The answers
 * come back as a webhook message with message.flow.response. Send exactly one of
 * flowId or flowName; screen and data open the flow on its first screen with values.
 */
export function flowMessage(to, { text, label, flowId, flowName, flowToken, screen, data, mode, action = 'navigate', header: head, footer: foot, replyTo } = {}) {
  str(text, 'text', { max: LIMITS.buttonsBody });
  str(label, 'label', { max: LIMITS.flowCta });
  if (/\p{Extended_Pictographic}/u.test(label)) fail('label must not contain emoji, Meta advises plain text on the flow button');
  if ((flowId ? 1 : 0) + (flowName ? 1 : 0) !== 1) fail('a flow needs exactly one of "flowId" or "flowName"');
  if (flowId !== undefined && !/^\d{1,32}$/.test(String(flowId))) fail('flowId must be the numeric id of the flow');
  if (flowName !== undefined) str(flowName, 'flowName', { max: 200 });
  if (!['navigate', 'data_exchange'].includes(action)) fail('action must be "navigate" or "data_exchange"');
  if (mode !== undefined && !['draft', 'published'].includes(mode)) fail('mode must be "draft" or "published"');
  const parameters = {
    flow_message_version: '3',
    ...(flowToken !== undefined ? { flow_token: str(flowToken, 'flowToken', { max: 1000 }) } : {}),
    ...(flowId ? { flow_id: String(flowId) } : { flow_name: flowName }),
    flow_cta: label,
    ...(mode ? { mode } : {}),
    flow_action: action,
  };
  if (action === 'navigate') {
    if (data !== undefined && (typeof data !== 'object' || data === null || Array.isArray(data) || !Object.keys(data).length)) {
      fail('data must be a non-empty object');
    }
    if (screen !== undefined || data !== undefined) {
      parameters.flow_action_payload = {
        screen: screen === undefined ? 'FIRST_ENTRY_SCREEN' : str(screen, 'screen', { max: 200 }),
        ...(data !== undefined ? { data: JSON.stringify(data) } : {}),
      };
    }
  } else if (screen !== undefined || data !== undefined) {
    fail('screen and data only go with action "navigate"; with "data_exchange" your flow endpoint answers instead');
  }
  const h = head === undefined || head === null || head === '' ? undefined : { type: 'text', text: str(head, 'header', { max: LIMITS.header }) };
  const f = footer(foot);
  return interactive(
    to,
    { type: 'flow', ...(h ? { header: h } : {}), body: { text }, ...(f ? { footer: f } : {}), action: { name: 'flow', parameters } },
    replyTo
  );
}

const retailerId = (value, where) => str(typeof value === 'number' ? String(value) : value, where, { max: 100, trimmed: true });
const catalogId = (value) => {
  const id = typeof value === 'number' ? String(value) : value;
  if (typeof id !== 'string' || !/^\d{1,32}$/.test(id)) fail('catalogId must be the numeric id of your Meta catalog');
  return id;
};

/** One product from your catalog, with its picture, title and price. Meta takes no header here. */
export function productMessage(to, { catalogId: catalog, productId, text, footer: foot, replyTo } = {}) {
  const body = str(text, 'text', { max: LIMITS.productBody, required: false });
  const f = footer(foot);
  return interactive(
    to,
    {
      type: 'product',
      ...(body ? { body: { text: body } } : {}),
      ...(f ? { footer: f } : {}),
      action: { catalog_id: catalogId(catalog), product_retailer_id: retailerId(productId, 'productId') },
    },
    replyTo
  );
}

/** Up to 30 products in up to 10 sections. Meta requires the text header on this one. */
export function productListMessage(to, { catalogId: catalog, header: head, text, footer: foot, sections, replyTo } = {}) {
  str(head, 'header', { max: LIMITS.header });
  str(text, 'text', { max: LIMITS.productBody });
  if (!Array.isArray(sections) || sections.length < 1 || sections.length > LIMITS.sections) {
    fail(`sections must be an array of 1 to ${LIMITS.sections} sections`);
  }
  let count = 0;
  const ids = [];
  const built = sections.map((section, s) => {
    if (!section || typeof section !== 'object') fail(`sections[${s}] must be an object with "productIds"`);
    const title = str(section.title, `sections[${s}].title`, { max: LIMITS.sectionTitle, required: sections.length > 1 });
    if (!Array.isArray(section.productIds) || !section.productIds.length) fail(`sections[${s}].productIds needs at least one product`);
    const items = section.productIds.map((id, i) => {
      count += 1;
      const value = retailerId(id, `sections[${s}].productIds[${i}]`);
      ids.push(value);
      return { product_retailer_id: value };
    });
    return { ...(title ? { title } : {}), product_items: items };
  });
  if (count > LIMITS.products) fail(`a product list holds ${LIMITS.products} products across all sections, this one has ${count}`);
  unique(ids, 'product');
  const f = footer(foot);
  return interactive(
    to,
    { type: 'product_list', header: { type: 'text', text: head }, body: { text }, ...(f ? { footer: f } : {}), action: { catalog_id: catalogId(catalog), sections: built } },
    replyTo
  );
}

/** The whole catalog behind one "View catalog" button, with one product as the thumbnail. */
export function catalogMessage(to, { text, thumbnailProductId, footer: foot, replyTo } = {}) {
  str(text, 'text', { max: LIMITS.productBody });
  const f = footer(foot);
  return interactive(
    to,
    {
      type: 'catalog_message',
      body: { text },
      ...(f ? { footer: f } : {}),
      action: {
        name: 'catalog_message',
        ...(thumbnailProductId !== undefined ? { parameters: { thumbnail_product_retailer_id: retailerId(thumbnailProductId, 'thumbnailProductId') } } : {}),
      },
    },
    replyTo
  );
}

const CONTACT_LISTS = {
  phones: ['phone', 'type', 'wa_id'],
  emails: ['email', 'type'],
  urls: ['url', 'type'],
  addresses: ['street', 'city', 'state', 'zip', 'country', 'country_code', 'type'],
};

/**
 * Contact cards, in Meta's own field names. name.formatted_name is the only required
 * field; a phone with a wa_id gets Message and Save buttons, one without gets Invite.
 */
export function contactsMessage(to, { contacts, replyTo } = {}) {
  if (!Array.isArray(contacts) || contacts.length < 1 || contacts.length > LIMITS.contacts) {
    fail(`contacts must be an array of 1 to ${LIMITS.contacts} contacts`);
  }
  const built = contacts.map((contact, c) => {
    const where = `contacts[${c}]`;
    if (!contact || typeof contact !== 'object') fail(`${where} must be an object`);
    const out = {};
    const name = contact.name ?? {};
    out.name = { formatted_name: str(name.formatted_name, `${where}.name.formatted_name`, { max: 1000 }) };
    for (const key of ['first_name', 'last_name', 'middle_name', 'suffix', 'prefix']) {
      if (name[key] !== undefined) out.name[key] = str(name[key], `${where}.name.${key}`, { max: 1000 });
    }
    for (const [list, keys] of Object.entries(CONTACT_LISTS)) {
      if (contact[list] === undefined) continue;
      if (!Array.isArray(contact[list])) fail(`${where}.${list} must be an array`);
      out[list] = contact[list].map((item, i) => {
        if (!item || typeof item !== 'object') fail(`${where}.${list}[${i}] must be an object`);
        const entry = {};
        for (const key of keys) if (item[key] !== undefined) entry[key] = str(String(item[key]), `${where}.${list}[${i}].${key}`, { max: 1000 });
        if (!Object.keys(entry).length) fail(`${where}.${list}[${i}] is empty`);
        if (entry.wa_id !== undefined && !/^\d{6,15}$/.test(entry.wa_id)) fail(`${where}.${list}[${i}].wa_id must be digits only`);
        if (entry.email !== undefined && !/^[^\s@]+@[^\s@]+$/.test(entry.email)) fail(`${where}.${list}[${i}].email is not an email address`);
        return entry;
      });
    }
    if (contact.org !== undefined) {
      out.org = {};
      for (const key of ['company', 'department', 'title']) if (contact.org[key] !== undefined) out.org[key] = str(contact.org[key], `${where}.org.${key}`, { max: 1000 });
    }
    if (contact.birthday !== undefined) {
      if (typeof contact.birthday !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(contact.birthday)) fail(`${where}.birthday must be YYYY-MM-DD`);
      out.birthday = contact.birthday;
    }
    return out;
  });
  assertRecipient(to);
  return withContext({ messaging_product: 'whatsapp', to, type: 'contacts', contacts: built }, replyTo);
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
export const REPLY_KINDS = ['text', 'template', ...MEDIA_KINDS, 'buttons', 'list', 'cta_url', 'location', 'location_request', 'reaction', 'flow', 'product', 'product_list', 'catalog', 'contacts'];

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
    case 'location_request':
      return locationRequestMessage(to, fields);
    case 'reaction':
      return reactionMessage(to, fields);
    case 'flow':
      return flowMessage(to, fields);
    case 'product':
      return productMessage(to, fields);
    case 'product_list':
      return productListMessage(to, fields);
    case 'catalog':
      return catalogMessage(to, fields);
    case 'contacts':
      return contactsMessage(to, fields);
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
    case 'location_request':
      return `${reply.text}  📍 Send location`;
    case 'reaction':
      return `reacted ${reply.emoji || '(removed)'}`;
    case 'flow':
      return `${reply.text}  ▤ ${reply.label}`;
    case 'product':
      return `🛍 ${reply.productId}${reply.text ? `: ${reply.text}` : ''}`;
    case 'product_list':
      return `${reply.header}: ${reply.sections.flatMap((s) => s.productIds).length} products`;
    case 'catalog':
      return `${reply.text}  🛍 View catalog`;
    case 'contacts':
      return `👤 ${reply.contacts.map((c) => c.name?.formatted_name).join(', ')}`;
    default:
      return `${reply.kind}${reply.caption ? `: ${reply.caption}` : ''}${reply.filename ? ` (${reply.filename})` : ''}`;
  }
}
