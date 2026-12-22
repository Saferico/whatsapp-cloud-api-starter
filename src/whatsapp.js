/** Thin client for the WhatsApp Cloud API send endpoint. No SDK, just fetch. */

export class GraphError extends Error {
  constructor(message, { status = 0, code = null, subcode = null, fbtraceId = null, body = null } = {}) {
    super(message);
    this.name = 'GraphError';
    this.status = status;
    this.code = code;
    this.subcode = subcode;
    this.fbtraceId = fbtraceId;
    this.body = body;
  }
}

/** A bad argument, caught before anything is sent. The HTTP API answers it with 400. */
export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
    this.status = 400;
  }
}

/** The Graph API version this starter is tested against. v21.0 stops working on 21 January 2027. */
export const DEFAULT_GRAPH_VERSION = 'v26.0';

const RECIPIENT = /^\d{6,15}$/;
// Meta's limits: 4096 characters for a text body, 1024 for a template text parameter,
// template names are lowercase letters, digits and underscores, up to 512 characters.
const MAX_TEXT = 4096;
const MAX_PARAM = 1024;
const MAX_PARAMS = 50;
const TEMPLATE_NAME = /^[a-z0-9_]{1,512}$/;
const LANGUAGE = /^[a-z]{2,3}(_[A-Za-z]{2,4})?$/;

function assertRecipient(to) {
  if (typeof to !== 'string' || !RECIPIENT.test(to)) {
    throw new ValidationError(
      `recipient must be digits only, 6 to 15 of them, in international format without "+" or spaces (e.g. 15551234567), got ${JSON.stringify(to)}`
    );
  }
}

function params(value, where) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new ValidationError(`${where} must be an array of strings`);
  if (value.length > MAX_PARAMS) throw new ValidationError(`${where} has ${value.length} items, the most allowed is ${MAX_PARAMS}`);
  return value.map((item, index) => {
    if (typeof item !== 'string' && typeof item !== 'number') {
      throw new ValidationError(`${where}[${index}] must be a string or a number`);
    }
    const text = String(item);
    if (!text.trim()) throw new ValidationError(`${where}[${index}] is empty, and Meta rejects empty template parameters`);
    if (text.length > MAX_PARAM) throw new ValidationError(`${where}[${index}] is longer than ${MAX_PARAM} characters`);
    return text;
  });
}

export class WhatsAppClient {
  constructor({
    accessToken,
    phoneNumberId,
    graphBaseUrl = 'https://graph.facebook.com',
    graphVersion = DEFAULT_GRAPH_VERSION,
    fetchImpl = globalThis.fetch,
    timeoutMs = 10000,
  } = {}) {
    this.accessToken = accessToken;
    this.phoneNumberId = phoneNumberId;
    this.graphBaseUrl = graphBaseUrl.replace(/\/+$/, '');
    this.graphVersion = graphVersion;
    this.fetchImpl = fetchImpl;
    this.timeoutMs = timeoutMs;
  }

  get messagesUrl() {
    return `${this.graphBaseUrl}/${this.graphVersion}/${this.phoneNumberId}/messages`;
  }

  async #post(payload) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let response;
    try {
      response = await this.fetchImpl(this.messagesUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (error) {
      const reason = controller.signal.aborted ? `timed out after ${this.timeoutMs} ms` : error.message;
      throw new GraphError(`could not reach the Graph API: ${reason}`, { body: null });
    } finally {
      clearTimeout(timer);
    }

    const text = await response.text();
    let body = {};
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      body = { raw: text };
    }

    if (!response.ok) {
      const error = body?.error ?? {};
      throw new GraphError(`Graph API ${response.status}: ${error.message ?? 'request failed'}`, {
        status: response.status,
        code: error.code ?? null,
        subcode: error.error_subcode ?? null,
        fbtraceId: error.fbtrace_id ?? null,
        body,
      });
    }

    return { messageId: body?.messages?.[0]?.id ?? '', status: response.status, body };
  }

  /** A free-form text message. Only allowed inside the 24-hour customer service window. */
  async sendText(to, text, { previewUrl = false } = {}) {
    assertRecipient(to);
    if (typeof text !== 'string' || !text.trim()) throw new ValidationError('text must not be empty');
    if (text.length > MAX_TEXT) throw new ValidationError(`text is ${text.length} characters, Meta allows ${MAX_TEXT}`);
    return this.#post({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'text',
      text: { preview_url: previewUrl, body: text },
    });
  }

  /** An approved template message. This is what you send outside the 24-hour window. */
  async sendTemplate(to, { name, language = 'en_US', bodyParams = [], headerParams = [] } = {}) {
    assertRecipient(to);
    if (typeof name !== 'string' || !TEMPLATE_NAME.test(name)) {
      throw new ValidationError(`template name must be lowercase letters, digits and underscores, got ${JSON.stringify(name)}`);
    }
    if (typeof language !== 'string' || !LANGUAGE.test(language)) {
      throw new ValidationError(`template language must be a code like "en_US" or "ar", got ${JSON.stringify(language)}`);
    }
    const header = params(headerParams, 'headerParams');
    const body = params(bodyParams, 'bodyParams');
    const components = [];
    if (header.length) {
      components.push({ type: 'header', parameters: header.map((value) => ({ type: 'text', text: value })) });
    }
    if (body.length) {
      components.push({ type: 'body', parameters: body.map((value) => ({ type: 'text', text: value })) });
    }
    return this.#post({
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: { name, language: { code: language }, ...(components.length ? { components } : {}) },
    });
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
}
