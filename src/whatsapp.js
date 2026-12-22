/** Thin client for the WhatsApp Cloud API. No SDK, just fetch. */
import { createHash } from 'node:crypto';
import { explainError } from './errors.js';
import {
  MEDIA_KINDS,
  ValidationError,
  buildMessage,
  buttonsMessage,
  ctaUrlMessage,
  listMessage,
  locationMessage,
  mediaMessage,
  reactionMessage,
  templateMessage,
  textMessage,
} from './messages.js';

export { ValidationError } from './messages.js';

export class GraphError extends Error {
  constructor(message, { status = 0, code = null, subcode = null, fbtraceId = null, body = null } = {}) {
    super(message);
    this.name = 'GraphError';
    this.status = status;
    this.code = code;
    this.subcode = subcode;
    this.fbtraceId = fbtraceId;
    this.body = body;
    const explained = code === null ? null : explainError(code);
    /** What Meta's code means and what to do about it, when the code is a known one. */
    this.hint = explained?.hint ?? '';
    this.title = explained?.title ?? '';
  }
}

/** The Graph API version this starter is tested against. v21.0 stops working on 21 January 2027. */
export const DEFAULT_GRAPH_VERSION = 'v26.0';

// Meta's upload limits per kind, in bytes, and the types it accepts.
export const MEDIA_RULES = {
  image: { max: 5 * 1024 * 1024, types: ['image/jpeg', 'image/png'] },
  audio: { max: 16 * 1024 * 1024, types: ['audio/aac', 'audio/amr', 'audio/mpeg', 'audio/mp4', 'audio/ogg'] },
  video: { max: 16 * 1024 * 1024, types: ['video/mp4', 'video/3gpp'] },
  document: {
    max: 100 * 1024 * 1024,
    types: [
      'text/plain',
      'application/pdf',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ],
  },
  sticker: { max: 500 * 1024, types: ['image/webp'] },
};

export function mediaKindOf(mimeType) {
  const type = String(mimeType ?? '').split(';')[0].trim().toLowerCase();
  return MEDIA_KINDS.find((kind) => MEDIA_RULES[kind].types.includes(type)) ?? null;
}

// Throttling errors: Meta refused the request before sending anything, so trying again is safe.
// 2 and 131016 are Meta saying a service was down, so the message did not go out either.
const RETRYABLE_CODES = new Set([2, 4, 80007, 130429, 131016]);
const MEDIA_ID = /^[\w.-]{1,200}$/;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class WhatsAppClient {
  constructor({
    accessToken,
    phoneNumberId,
    graphBaseUrl = 'https://graph.facebook.com',
    graphVersion = DEFAULT_GRAPH_VERSION,
    fetchImpl = globalThis.fetch,
    timeoutMs = 10000,
    maxRetries = 2,
    retryBaseMs = 500,
    maxDownloadBytes = 100 * 1024 * 1024,
    maxPerSecond = 0,
  } = {}) {
    this.accessToken = accessToken;
    this.phoneNumberId = phoneNumberId;
    this.graphBaseUrl = graphBaseUrl.replace(/\/+$/, '');
    this.graphVersion = graphVersion;
    this.fetchImpl = fetchImpl;
    this.timeoutMs = timeoutMs;
    this.maxRetries = maxRetries;
    this.retryBaseMs = retryBaseMs;
    this.maxDownloadBytes = maxDownloadBytes;
    // Sends are spaced so this client never goes faster than maxPerSecond (0: no limit).
    this.minGapMs = maxPerSecond > 0 ? 1000 / maxPerSecond : 0;
    this.nextSlot = 0;
  }

  async #pace() {
    if (!this.minGapMs) return;
    const now = Date.now();
    const at = Math.max(now, this.nextSlot);
    this.nextSlot = at + this.minGapMs;
    if (at > now) await sleep(at - now);
  }

  get messagesUrl() {
    return `${this.graphBaseUrl}/${this.graphVersion}/${this.phoneNumberId}/messages`;
  }

  #url(path) {
    return `${this.graphBaseUrl}/${this.graphVersion}/${path}`;
  }

  async #fetch(url, options) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await this.fetchImpl(url, {
        ...options,
        headers: { Authorization: `Bearer ${this.accessToken}`, ...(options.headers ?? {}) },
        signal: controller.signal,
      });
    } catch (error) {
      const reason = controller.signal.aborted ? `timed out after ${this.timeoutMs} ms` : error.message;
      throw new GraphError(`could not reach the Graph API: ${reason}`, { body: null });
    } finally {
      clearTimeout(timer);
    }
  }

  async #graph(method, url, { json, form } = {}) {
    for (let attempt = 0; ; attempt += 1) {
      const response = await this.#fetch(url, {
        method,
        headers: json ? { 'Content-Type': 'application/json' } : {},
        body: json ? JSON.stringify(json) : form,
      });
      const text = await response.text();
      let body = {};
      try {
        body = text ? JSON.parse(text) : {};
      } catch {
        body = { raw: text };
      }
      if (response.ok) return { status: response.status, body };

      const error = body?.error ?? {};
      const retryable = response.status === 429 || RETRYABLE_CODES.has(error.code);
      if (retryable && attempt < this.maxRetries) {
        const after = Number(response.headers?.get?.('retry-after'));
        const wait = Number.isFinite(after) && after > 0 ? Math.min(after * 1000, 30000) : this.retryBaseMs * 2 ** attempt;
        await sleep(wait);
        continue;
      }
      const known = explainError(error.code);
      throw new GraphError(`Graph API ${response.status}: ${error.message ?? 'request failed'}${known ? ` (${known.title}: ${known.hint})` : ''}`, {
        status: response.status,
        code: error.code ?? null,
        subcode: error.error_subcode ?? null,
        fbtraceId: error.fbtrace_id ?? null,
        body,
      });
    }
  }

  async #post(payload) {
    await this.#pace();
    const { status, body } = await this.#graph('POST', this.messagesUrl, { json: payload });
    return { messageId: body?.messages?.[0]?.id ?? '', status, body };
  }

  /** Any reply object: { kind: 'text' | 'template' | 'image' | 'buttons' | 'list' | 'cta_url' | 'location' | ..., ...fields }. */
  async send(to, reply) {
    return this.#post(buildMessage(to, reply));
  }

  /** A free-form text message. Only allowed inside the 24-hour customer service window. */
  async sendText(to, text, { previewUrl = false, replyTo } = {}) {
    return this.#post(textMessage(to, { text, previewUrl, replyTo }));
  }

  /** An approved template message. This is what you send outside the 24-hour window. */
  async sendTemplate(to, options = {}) {
    return this.#post(templateMessage(to, options));
  }

  /** An image, audio, video, document or sticker, by uploaded media id or by https link. */
  async sendMedia(to, kind, options = {}) {
    return this.#post(mediaMessage(to, kind, options));
  }

  async sendImage(to, options) {
    return this.sendMedia(to, 'image', options);
  }

  async sendDocument(to, options) {
    return this.sendMedia(to, 'document', options);
  }

  /** Up to three reply buttons. */
  async sendButtons(to, options) {
    return this.#post(buttonsMessage(to, options));
  }

  /** A menu of up to ten rows. */
  async sendList(to, options) {
    return this.#post(listMessage(to, options));
  }

  /** A message with one button that opens a URL. */
  async sendCtaUrl(to, options) {
    return this.#post(ctaUrlMessage(to, options));
  }

  async sendLocation(to, options) {
    return this.#post(locationMessage(to, options));
  }

  async react(to, messageId, emoji) {
    return this.#post(reactionMessage(to, { messageId, emoji }));
  }

  /**
   * Marks an inbound message as read (the blue ticks). With { typing: true } it also
   * shows the typing indicator until you reply, or for up to 25 seconds.
   */
  async markRead(messageId, { typing = false } = {}) {
    if (typeof messageId !== 'string' || !messageId) throw new ValidationError('message id is required');
    return this.#post({
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: messageId,
      ...(typing ? { typing_indicator: { type: 'text' } } : {}),
    });
  }

  /** Uploads bytes to Meta and returns the media id, valid for 30 days. */
  async uploadMedia(data, { mimeType, filename = 'file' } = {}) {
    if (!(data instanceof Uint8Array)) throw new ValidationError('uploadMedia needs a Buffer or a Uint8Array');
    const kind = mediaKindOf(mimeType);
    if (!kind) throw new ValidationError(`Meta does not accept "${mimeType}" as WhatsApp media`);
    if (data.length === 0) throw new ValidationError('the file is empty');
    if (data.length > MEDIA_RULES[kind].max) {
      throw new ValidationError(`a ${kind} can be ${MEDIA_RULES[kind].max} bytes, this one is ${data.length}`);
    }
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', mimeType);
    form.append('file', new Blob([data], { type: mimeType }), String(filename).replace(/[\r\n"\\]/g, '_'));
    const { body } = await this.#graph('POST', this.#url(`${this.phoneNumberId}/media`), { form });
    if (!body?.id) throw new GraphError('the upload answered without a media id', { body });
    return { id: String(body.id), kind };
  }

  /** The short-lived download URL (valid 5 minutes) and the metadata of a media id. */
  async getMedia(mediaId) {
    if (typeof mediaId !== 'string' || !MEDIA_ID.test(mediaId)) throw new ValidationError('media id is not valid');
    const { body } = await this.#graph('GET', this.#url(`${mediaId}?phone_number_id=${encodeURIComponent(this.phoneNumberId)}`));
    return { id: body.id ?? mediaId, url: body.url, mimeType: body.mime_type, sha256: body.sha256, fileSize: Number(body.file_size ?? 0) };
  }

  /**
   * Downloads an inbound photo, voice note or document. The bearer token only goes to
   * Meta's own hosts (or the configured Graph host, for the mock), the size is capped,
   * and the bytes are checked against the sha256 Meta reported.
   */
  async downloadMedia(mediaId, { maxBytes = this.maxDownloadBytes } = {}) {
    const meta = await this.getMedia(mediaId);
    if (!meta.url) throw new GraphError('the media lookup answered without a URL', { body: meta });
    if (!this.#trustedMediaHost(meta.url)) {
      throw new GraphError(`refusing to send the access token to ${safeHost(meta.url)}, which is not a Meta media host`);
    }
    if (meta.fileSize && meta.fileSize > maxBytes) throw new GraphError(`the file is ${meta.fileSize} bytes, over the ${maxBytes} byte limit`);

    const response = await this.#fetch(meta.url, { method: 'GET', redirect: 'error' });
    if (!response.ok) throw new GraphError(`media download answered ${response.status}`, { status: response.status });
    const declared = Number(response.headers?.get?.('content-length'));
    if (Number.isFinite(declared) && declared > maxBytes) throw new GraphError(`the file is ${declared} bytes, over the ${maxBytes} byte limit`);
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > maxBytes) throw new GraphError(`the file is over the ${maxBytes} byte limit`);
    const sha256 = createHash('sha256').update(buffer).digest('hex');
    if (meta.sha256 && String(meta.sha256).toLowerCase() !== sha256) {
      throw new GraphError('the downloaded bytes do not match the sha256 Meta reported');
    }
    return { buffer, mimeType: meta.mimeType || response.headers?.get?.('content-type') || '', sha256, size: buffer.length };
  }

  /** Uploads the 2048-bit RSA public key your Flows endpoint decrypts with (once per phone number). */
  async uploadFlowPublicKey(publicKeyPem) {
    if (typeof publicKeyPem !== 'string' || !publicKeyPem.includes('-----BEGIN PUBLIC KEY-----')) {
      throw new ValidationError('the flow public key must be a PEM "BEGIN PUBLIC KEY" block');
    }
    const form = new URLSearchParams({ business_public_key: publicKeyPem });
    const { body } = await this.#graph('POST', this.#url(`${this.phoneNumberId}/whatsapp_business_encryption`), { form });
    return body?.success === true;
  }

  /** The key Meta holds for this number, and whether its signature status is VALID or MISMATCH. */
  async getFlowPublicKey() {
    const { body } = await this.#graph('GET', this.#url(`${this.phoneNumberId}/whatsapp_business_encryption`));
    const entry = Array.isArray(body?.data) ? body.data[0] ?? {} : body ?? {};
    return { publicKey: entry.business_public_key ?? '', status: entry.business_public_key_signature_status ?? '' };
  }

  async deleteMedia(mediaId) {
    if (typeof mediaId !== 'string' || !MEDIA_ID.test(mediaId)) throw new ValidationError('media id is not valid');
    const { body } = await this.#graph('DELETE', this.#url(`${mediaId}?phone_number_id=${encodeURIComponent(this.phoneNumberId)}`));
    return body?.success === true;
  }

  #trustedMediaHost(url) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return false;
    }
    if (parsed.origin === new URL(this.graphBaseUrl).origin) return true;
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ['fbsbx.com', 'facebook.com', 'fbcdn.net', 'whatsapp.net'].some((root) => host === root || host.endsWith(`.${root}`));
  }
}

function safeHost(url) {
  try {
    return new URL(url).host;
  } catch {
    return 'an invalid URL';
  }
}
