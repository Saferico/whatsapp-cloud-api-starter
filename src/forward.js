/**
 * Event forwarding: every message in, delivery status, handoff and opt-out is posted
 * as JSON to a URL of yours (a CRM, a helpdesk, Zapier, a Slack bridge), signed with
 * your own secret so the receiver can tell it came from this app.
 *
 *   X-Starter-Event:     message | status | handoff | resume | opt_out | opt_in | broadcast
 *   X-Starter-Signature: sha256=<hex HMAC-SHA256 of the raw body with WA_FORWARD_SECRET>
 *
 * Forwarding never holds up a reply: events go out one at a time behind the replies,
 * each with a timeout and one retry, and a failure is logged, not thrown.
 */
import { createHmac } from 'node:crypto';

export function signForward(body, secret) {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

export function createForwarder({ url = '', secret = '', fetchImpl = globalThis.fetch, timeoutMs = 5000, retries = 1, onError = () => {}, onSent = () => {} } = {}) {
  let chain = Promise.resolve();
  let sent = 0;
  let failed = 0;

  async function post(event, data) {
    const body = JSON.stringify({ event, at: new Date().toISOString(), data });
    const headers = { 'Content-Type': 'application/json', 'X-Starter-Event': event, 'User-Agent': 'whatsapp-cloud-api-starter' };
    if (secret) headers['X-Starter-Signature'] = signForward(body, secret);
    let lastError = null;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        const response = await fetchImpl(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(timeoutMs) });
        if (response.ok) {
          sent += 1;
          onSent(event);
          return;
        }
        lastError = new Error(`answered ${response.status}`);
        // A 4xx means the receiver refused this event; trying again will not change its mind.
        if (response.status >= 400 && response.status < 500 && response.status !== 429) break;
      } catch (error) {
        lastError = error;
      }
      if (attempt < retries) await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
    }
    failed += 1;
    onError(event, lastError);
  }

  return {
    enabled: Boolean(url),
    emit(event, data) {
      if (!url) return chain;
      chain = chain.then(() => post(event, data)).catch(() => {});
      return chain;
    },
    idle() {
      return chain;
    },
    get counts() {
      return { sent, failed };
    },
  };
}
