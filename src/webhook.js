import { createHmac, timingSafeEqual } from 'node:crypto';

/** Constant-time string compare that does not leak the length through timing either. */
function safeEqual(a, b) {
  const left = Buffer.from(String(a ?? ''), 'utf8');
  const right = Buffer.from(String(b ?? ''), 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/**
 * Meta's GET /webhook handshake: hub.mode=subscribe, hub.verify_token must match,
 * and the response body is hub.challenge, verbatim.
 */
export function checkHandshake(query, verifyToken) {
  const mode = query.get('hub.mode');
  const token = query.get('hub.verify_token');
  const challenge = query.get('hub.challenge');

  if (mode !== 'subscribe') {
    return { ok: false, status: 400, reason: 'hub.mode must be "subscribe"' };
  }
  if (!token || !safeEqual(token, verifyToken)) {
    return { ok: false, status: 403, reason: 'hub.verify_token does not match WA_VERIFY_TOKEN' };
  }
  if (!challenge) {
    return { ok: false, status: 400, reason: 'hub.challenge is missing' };
  }
  // Meta's challenge is a short token. Anything longer, or with markup in it, is not
  // Meta, and echoing it back verbatim would make this endpoint a reflector.
  if (challenge.length > 256 || /[<>"'&\s]/.test(challenge)) {
    return { ok: false, status: 400, reason: 'hub.challenge is not a plain token' };
  }
  return { ok: true, status: 200, body: challenge };
}

/** The exact header Meta sends: sha256=<hex hmac of the raw request body>. */
export function signBody(rawBody, appSecret) {
  const hmac = createHmac('sha256', appSecret);
  hmac.update(rawBody);
  return `sha256=${hmac.digest('hex')}`;
}

/**
 * Checks X-Hub-Signature-256 against the raw body. It must run on the bytes as
 * received: re-serialising the JSON changes the signature.
 */
export function verifySignature(rawBody, header, appSecret) {
  if (Array.isArray(header)) return { ok: false, reason: 'more than one X-Hub-Signature-256 header' };
  if (!header) return { ok: false, reason: 'X-Hub-Signature-256 header is missing' };
  const value = String(header).trim().toLowerCase();
  if (!/^sha256=[0-9a-f]{64}$/.test(value)) return { ok: false, reason: 'signature is not a sha256 hex digest' };
  if (!appSecret) return { ok: false, reason: 'WA_APP_SECRET is not set, so no signature can be checked' };
  const ok = safeEqual(value, signBody(rawBody, appSecret));
  return { ok, reason: ok ? '' : 'signature does not match the body' };
}

const MEDIA_TYPES = ['image', 'audio', 'video', 'document', 'sticker'];

function textOf(message) {
  switch (message.type) {
    case 'text':
      return message.text?.body ?? '';
    case 'button':
      return message.button?.text ?? '';
    case 'interactive':
      return message.interactive?.button_reply?.title ?? message.interactive?.list_reply?.title ?? message.interactive?.nfm_reply?.body ?? '';
    case 'order':
      return message.order?.text ?? '';
    case 'contacts':
      return (message.contacts ?? []).map((c) => c.name?.formatted_name ?? '').filter(Boolean).join(', ');
    case 'reaction':
      return message.reaction?.emoji ?? '';
    case 'image':
    case 'video':
    case 'document':
      return message[message.type]?.caption ?? '';
    case 'location':
      return [message.location?.name, message.location?.address].filter(Boolean).join(', ');
    default:
      return '';
  }
}

/** The id the customer picked: a reply button, a list row, or a template quick-reply payload. */
function replyIdOf(message) {
  if (message.type === 'interactive') {
    return message.interactive?.button_reply?.id ?? message.interactive?.list_reply?.id ?? '';
  }
  if (message.type === 'button') return message.button?.payload ?? '';
  return '';
}

function mediaOf(message) {
  if (!MEDIA_TYPES.includes(message.type)) return null;
  const media = message[message.type] ?? {};
  if (!media.id) return null;
  return {
    kind: message.type,
    id: String(media.id),
    mimeType: media.mime_type ?? '',
    sha256: media.sha256 ?? '',
    caption: media.caption ?? '',
    filename: media.filename ?? '',
    voice: media.voice === true,
  };
}

/** A completed WhatsApp Flow: its answers, parsed, and the flow_token you sent with it. */
function flowOf(message) {
  const reply = message.type === 'interactive' && message.interactive?.type === 'nfm_reply' ? message.interactive.nfm_reply : null;
  if (!reply) return null;
  let response = null;
  try {
    response = typeof reply.response_json === 'string' ? JSON.parse(reply.response_json) : reply.response_json ?? null;
  } catch {
    response = null;
  }
  if (response !== null && (typeof response !== 'object' || Array.isArray(response))) response = null;
  return { name: reply.name ?? 'flow', response, flowToken: typeof response?.flow_token === 'string' ? response.flow_token : '' };
}

/** A cart sent from your catalog. Totals are per currency, because a cart can mix them. */
function orderOf(message) {
  if (message.type !== 'order' || !message.order) return null;
  const items = (message.order.product_items ?? []).map((item) => ({
    productId: String(item.product_retailer_id ?? ''),
    quantity: Number(item.quantity ?? 0),
    price: Number(item.item_price ?? 0),
    currency: String(item.currency ?? ''),
  }));
  const totals = {};
  for (const item of items) {
    if (!Number.isFinite(item.quantity) || !Number.isFinite(item.price)) continue;
    totals[item.currency] = Math.round(((totals[item.currency] ?? 0) + item.quantity * item.price) * 100) / 100;
  }
  return { catalogId: String(message.order.catalog_id ?? ''), text: message.order.text ?? '', items, totals };
}

function locationOf(message) {
  if (message.type !== 'location' || !message.location) return null;
  const { latitude, longitude, name = '', address = '' } = message.location;
  return { latitude: Number(latitude), longitude: Number(longitude), name, address };
}

/**
 * Flattens Meta's nested webhook payload into the two things a bot acts on:
 * inbound messages and delivery statuses.
 */
export function parseWebhook(payload) {
  const messages = [];
  const statuses = [];
  const entries = Array.isArray(payload?.entry) ? payload.entry : [];

  for (const entry of entries) {
    for (const change of entry?.changes ?? []) {
      const value = change?.value ?? {};
      const contacts = new Map((value.contacts ?? []).map((c) => [c.wa_id, c.profile?.name ?? '']));

      for (const message of value.messages ?? []) {
        messages.push({
          id: message.id,
          from: message.from,
          timestamp: Number(message.timestamp ?? 0),
          type: message.type ?? 'unknown',
          text: textOf(message),
          replyId: replyIdOf(message),
          media: mediaOf(message),
          location: locationOf(message),
          flow: flowOf(message),
          order: orderOf(message),
          contacts: message.type === 'contacts' && Array.isArray(message.contacts) ? message.contacts : null,
          replyTo: message.context?.id ?? '',
          errors: Array.isArray(message.errors) ? message.errors : [],
          name: contacts.get(message.from) ?? '',
          phoneNumberId: value.metadata?.phone_number_id ?? '',
          raw: message,
        });
      }

      for (const status of value.statuses ?? []) {
        statuses.push({
          id: status.id,
          status: status.status,
          recipient: status.recipient_id,
          timestamp: Number(status.timestamp ?? 0),
          error: status.errors?.[0] ?? null,
          raw: status,
        });
      }
    }
  }

  return { messages, statuses };
}
