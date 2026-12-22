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
      return message.interactive?.button_reply?.title ?? message.interactive?.list_reply?.title ?? '';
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
