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

const RECIPIENT = /^\d{6,15}$/;

function assertRecipient(to) {
  if (typeof to !== 'string' || !RECIPIENT.test(to)) {
    throw new Error(`recipient must be digits only, in international format without "+" (e.g. 15551234567), got "${to}"`);
  }
}

export class WhatsAppClient {
  constructor({
    accessToken,
    phoneNumberId,
    graphBaseUrl = 'https://graph.facebook.com',
    graphVersion = 'v21.0',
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
      throw new GraphError(`could not reach the Graph API: ${error.message}`, { body: null });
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
    if (typeof text !== 'string' || !text.trim()) throw new Error('text must not be empty');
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
    if (!name) throw new Error('template name is required');
    const components = [];
    if (headerParams.length) {
      components.push({ type: 'header', parameters: headerParams.map((value) => ({ type: 'text', text: String(value) })) });
    }
    if (bodyParams.length) {
      components.push({ type: 'body', parameters: bodyParams.map((value) => ({ type: 'text', text: String(value) })) });
    }
    return this.#post({
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: { name, language: { code: language }, ...(components.length ? { components } : {}) },
    });
  }

  /** Marks an inbound message as read (the blue ticks) and optionally shows "typing…". */
  async markRead(messageId) {
    if (!messageId) throw new Error('message id is required');
    return this.#post({ messaging_product: 'whatsapp', status: 'read', message_id: messageId });
  }
}
