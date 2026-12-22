import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { timingSafeEqual } from 'node:crypto';
import { checkHandshake, parseWebhook, signBody, verifySignature } from './webhook.js';
import { buildReply, matchRule, sendable, validateRules } from './rules.js';
import { summarize } from './messages.js';
import { GraphError, ValidationError, WhatsAppClient } from './whatsapp.js';
import { startMockGraph } from './mock-graph.js';
import { inspectorPage } from './inspector.js';
import { createStore } from './store.js';
import { explainError } from './errors.js';
import { runListener } from './adapters.js';
import { FlowError, answerFlowRequest, decryptRequest, decryptResponseForTest, encryptRequestForTest, encryptResponse, generateFlowKeys, loadPrivateKey } from './flows.js';
import { createPublicKey } from 'node:crypto';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function readBody(req, limit) {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > limit) {
    req.resume();
    return Promise.reject(new HttpError(413, `request body is larger than ${limit} bytes`));
  }
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new HttpError(413, `request body is larger than ${limit} bytes`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function json(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(text);
}

function sameToken(given, expected) {
  const a = Buffer.from(String(given), 'utf8');
  const b = Buffer.from(String(expected), 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

function isLoopback(address = '') {
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
}

const DEDUPE_MAX = 10000;

/** "Stop", " STOP. " and "stop!" all count as the keyword stop. */
function normalizeKeyword(text) {
  return String(text ?? '').trim().toLowerCase().replace(/[.!؟?،,\s]+$/u, '').replace(/^[\s]+/, '');
}

/**
 * Wires the rules, the Graph client and an event log together. Everything the
 * inspector shows comes from this one log, so it cannot show something the app
 * did not do.
 */
const WINDOW_MS = 24 * 60 * 60 * 1000;
const FREE_FORM = new Set(['text', 'image', 'audio', 'video', 'document', 'sticker', 'buttons', 'list', 'cta_url', 'location', 'reaction']);

/**
 * onMessage, when given, is your own code. It runs before the rules for every new
 * message and can return a reply object (or an array of them) to send, null or false
 * to send nothing, or undefined to let the rules answer.
 */
export async function createApp(config, { fetchImpl = globalThis.fetch, onMessage = null, onFlow = null } = {}) {
  const rules = validateRules(JSON.parse(readFileSync(config.rulesPath, 'utf8')));

  const store = createStore({ path: config.stateFile ?? '', sessionTtlMs: (config.sessionTtlSeconds ?? 86400) * 1000 });
  const state = {
    startedAt: Date.now(),
    events: [],
    seen: store.seen,
    windows: store.windows,
    store,
    counts: { received: 0, replied: 0, unmatched: 0, rejected: 0, duplicates: 0 },
    mockGraphUrl: '',
  };

  let mockGraph = null;
  if (config.mode === 'mock') {
    mockGraph = await startMockGraph({ port: 0, host: '127.0.0.1' });
  }

  // The Flows endpoint key. Live mode reads yours from WA_FLOW_PRIVATE_KEY; mock mode makes
  // a throwaway pair so POST /mock/flow can play Meta's part end to end.
  let flowKey = null;
  let flowPublicKey = null;
  if (config.flowPrivateKeyPem) {
    flowKey = loadPrivateKey(config.flowPrivateKeyPem, config.flowKeyPassphrase);
    flowPublicKey = createPublicKey(flowKey);
  } else if (config.mode === 'mock') {
    const pair = generateFlowKeys();
    flowKey = loadPrivateKey(pair.privateKey);
    flowPublicKey = createPublicKey(pair.publicKey);
    state.mockGraphUrl = mockGraph.url;
  }

  const client = new WhatsAppClient({
    accessToken: config.accessToken,
    phoneNumberId: config.phoneNumberId,
    graphBaseUrl: mockGraph ? mockGraph.url : config.graphBaseUrl,
    graphVersion: config.graphVersion,
    fetchImpl,
    timeoutMs: config.requestTimeoutMs,
    maxRetries: config.maxRetries ?? 2,
    maxPerSecond: config.maxSendsPerSecond ?? 0,
  });

  let eventId = 0;
  function log(entry) {
    eventId += 1;
    const event = { seq: eventId, at: new Date().toISOString(), ...entry };
    state.events.push(event);
    if (state.events.length > 500) state.events.shift();
    return event;
  }

  // The Map keeps insertion order, which is arrival order, so expired ids are always
  // at the front: the sweep stops at the first live one instead of scanning everything.
  function isDuplicate(messageId) {
    const now = Date.now();
    for (const [id, at] of state.seen) {
      if (now - at <= config.dedupeTtlSeconds * 1000 && state.seen.size <= DEDUPE_MAX) break;
      state.seen.delete(id);
    }
    if (state.seen.has(messageId)) return true;
    state.seen.set(messageId, now);
    store.touch();
    return false;
  }

  // Replies go out one batch at a time, in arrival order, after Meta has had its 200.
  let queue = Promise.resolve();
  function enqueue(work) {
    queue = queue.then(work).catch((error) => {
      log({ direction: 'system', kind: 'error', text: `${error.name}: ${error.message}` });
    });
    return queue;
  }

  function outDetail(reply) {
    if (reply.kind === 'template') return { template: { name: reply.name, language: reply.language ?? 'en_US', bodyParams: reply.bodyParams ?? [] } };
    if (reply.kind === 'buttons') return { buttons: reply.buttons };
    if (reply.kind === 'list') return { button: reply.button, sections: reply.sections };
    if (reply.kind === 'cta_url') return { label: reply.label, url: reply.url };
    if (['image', 'audio', 'video', 'document', 'sticker'].includes(reply.kind)) {
      return { media: { kind: reply.kind, ...(reply.link ? { link: reply.link } : { id: reply.id }) } };
    }
    return null;
  }

  async function safeDeliver(to, reply, rule) {
    try {
      await deliver(to, reply, { rule });
    } catch (error) {
      log({ direction: 'system', kind: 'error', text: `${error.name}: ${error.message}`, rule });
    }
  }

  async function deliver(to, reply, { rule = null } = {}) {
    const sent = await client.send(to, reply);
    store.recordSent(sent.messageId, { to, kind: reply.kind });
    if (config.mode === 'mock' && config.mockStatuses) simulateStatuses(sent.messageId, to);
    state.counts.replied += 1;
    log({
      direction: 'out',
      kind: reply.kind,
      to,
      text: summarize(reply),
      rule: rule ?? undefined,
      messageId: sent.messageId,
      detail: outDetail(reply),
    });
    return sent;
  }

  async function handleMessage(message) {
    if (isDuplicate(message.id)) {
      state.counts.duplicates += 1;
      log({ direction: 'system', kind: 'duplicate', messageId: message.id, text: `ignored a retry of ${message.id}` });
      return;
    }

    state.counts.received += 1;
    state.windows.delete(message.from);
    state.windows.set(message.from, Date.now());
    if (state.windows.size > DEDUPE_MAX) state.windows.delete(state.windows.keys().next().value);
    store.touch();

    // STOP and START are handled before anything else, so no rule or code can talk over them.
    const keyword = (message.type === 'text' || message.type === 'button' || message.type === 'interactive') ? normalizeKeyword(message.text) : '';
    if (keyword && config.optOutKeywords?.includes(keyword)) {
      store.optOut(message.from, keyword);
      log({ direction: 'in', kind: 'message', from: message.from, name: message.name, text: message.text, type: message.type, messageId: message.id, rule: 'opt-out' });
      if (config.optOutReply) await safeDeliver(message.from, { kind: 'text', text: config.optOutReply }, 'opt-out');
      return;
    }
    if (keyword && config.optInKeywords?.includes(keyword) && store.optOuts.has(message.from)) {
      store.optIn(message.from);
      log({ direction: 'in', kind: 'message', from: message.from, name: message.name, text: message.text, type: message.type, messageId: message.id, rule: 'opt-in' });
      if (config.optInReply) await safeDeliver(message.from, { kind: 'text', text: config.optInReply }, 'opt-in');
      return;
    }

    let handled;
    if (onMessage) {
      const session = store.session(message.from);
      try {
        handled = await onMessage(message, {
          client,
          config,
          log,
          session,
          optedOut: store.optOuts.has(message.from),
          endSession: () => {
            for (const key of Object.keys(session)) delete session[key];
          },
          download: () => {
            if (!message.media) throw new ValidationError('this message carries no media');
            return client.downloadMedia(message.media.id);
          },
          reply: (reply) => deliver(message.from, reply, { rule: 'code' }),
        });
      } catch (error) {
        // Your code threw: log it and let the rules answer, so the customer still hears back.
        log({ direction: 'system', kind: 'error', text: `onMessage failed, the rules answer instead: ${error.name}: ${error.message}` });
        handled = undefined;
      }
      store.saveSession(message.from, session);
    }

    const rule = handled === undefined ? matchRule(rules, message) : null;
    log({
      direction: 'in',
      kind: 'message',
      from: message.from,
      name: message.name,
      text: message.text,
      type: message.type,
      messageId: message.id,
      rule: handled === undefined ? (rule?.name ?? null) : 'code',
      detail: message.media ? { media: message.media } : message.replyId ? { replyId: message.replyId } : null,
    });

    const replies =
      handled === undefined
        ? rule
          ? [sendable(buildReply(rule, message), message)]
          : []
        : handled
          ? (Array.isArray(handled) ? handled : [handled])
          : [];

    if (handled === undefined && !rule) {
      state.counts.unmatched += 1;
      log({ direction: 'system', kind: 'unmatched', text: `no rule matched "${message.text}"` });
      return;
    }
    if (!replies.length) return;

    if (config.markRead) {
      try {
        await client.markRead(message.id, { typing: true });
      } catch (error) {
        log({ direction: 'system', kind: 'error', text: `mark as read failed: ${error.message}` });
      }
    }

    for (const reply of replies) {
      try {
        await deliver(message.from, reply, { rule: rule?.name ?? 'code' });
      } catch (error) {
        log({
          direction: 'system',
          kind: 'error',
          text: `${error.name}: ${error.message}`,
          rule: rule?.name ?? 'code',
          detail: error.body ?? null,
        });
      }
    }
  }

  async function handleWebhook(req, res) {
    let raw;
    try {
      raw = await readBody(req, config.bodyLimitBytes);
    } catch (error) {
      state.counts.rejected += 1;
      log({ direction: 'system', kind: 'rejected', text: error.message });
      return json(res, error.status ?? 400, { ok: false, error: error.message });
    }

    const signature = req.headers['x-hub-signature-256'];
    const check = verifySignature(raw, signature, config.appSecret);
    if (!check.ok) {
      state.counts.rejected += 1;
      log({ direction: 'system', kind: 'rejected', text: `signature rejected: ${check.reason}` });
      return json(res, 401, { ok: false, error: check.reason });
    }

    let payload;
    try {
      payload = JSON.parse(raw.toString('utf8'));
    } catch {
      state.counts.rejected += 1;
      log({ direction: 'system', kind: 'rejected', text: 'body is not valid JSON' });
      return json(res, 400, { ok: false, error: 'body is not valid JSON' });
    }

    if (payload?.object !== undefined && payload.object !== 'whatsapp_business_account') {
      log({ direction: 'system', kind: 'ignored', text: `ignored a webhook for object "${payload.object}"` });
      return json(res, 200, { ok: true, messages: 0, statuses: 0 });
    }

    const parsed = parseWebhook(payload);
    // A WhatsApp Business Account can hold several numbers, and Meta sends all of them
    // to the same webhook. Only answer messages that were sent to this app's number.
    const foreign = (item) => item.phoneNumberId && String(item.phoneNumberId) !== String(config.phoneNumberId);
    const messages = parsed.messages.filter((message) => !foreign(message));
    const statuses = parsed.statuses;
    for (const message of parsed.messages.filter(foreign)) {
      log({ direction: 'system', kind: 'ignored', messageId: message.id, text: `ignored a message to phone number id ${message.phoneNumberId}` });
    }
    for (const status of statuses) {
      const explained = status.error ? explainError(status.error.code) : null;
      const error = status.error
        ? { code: status.error.code ?? null, title: status.error.title ?? explained?.title ?? '', hint: explained?.hint ?? status.error.error_data?.details ?? '' }
        : null;
      store.recordStatus({ id: status.id, status: status.status, recipient: status.recipient, timestamp: status.timestamp, error });
      log({
        direction: 'system',
        kind: 'status',
        messageId: status.id,
        text: `delivery status "${status.status}" for ${status.recipient}${error ? ` · ${error.code}: ${error.title}${error.hint ? `. ${error.hint}` : ''}` : ''}`,
        detail: error ? { error } : null,
      });
    }

    // Answer Meta first: it retries a webhook that is slow to return 200, and a reply
    // that waits on the Graph API should not hold the delivery open.
    json(res, 200, { ok: true, messages: messages.length, statuses: statuses.length });
    if (messages.length) {
      enqueue(async () => {
        for (const message of messages) await handleMessage(message);
      });
    }
    return undefined;
  }

  /** The send and status API: a bearer token when ADMIN_TOKEN is set, otherwise shut in live mode and loopback-only in mock. */
  function authorize(req, res) {
    if (config.adminToken) {
      const header = req.headers.authorization ?? '';
      if (!sameToken(header, `Bearer ${config.adminToken}`)) {
        json(res, 401, { ok: false, error: 'admin token missing or wrong' });
        return false;
      }
      return true;
    }
    if (config.mode === 'live') {
      // Without a token this endpoint would let anyone who reaches the port send from
      // your business number, so live mode keeps it shut until ADMIN_TOKEN is set.
      json(res, 403, { ok: false, error: 'set ADMIN_TOKEN to use the API in live mode' });
      return false;
    }
    if (!isLoopback(req.socket?.remoteAddress)) {
      json(res, 403, { ok: false, error: 'set ADMIN_TOKEN to use the API from another machine' });
      return false;
    }
    return true;
  }

  async function handleApiSend(req, res, kind) {
    if (!authorize(req, res)) return undefined;
    const body = await readBody(req, config.bodyLimitBytes);
    let input;
    try {
      input = JSON.parse(body.toString('utf8') || '{}');
    } catch {
      return json(res, 400, { ok: false, error: 'body is not valid JSON' });
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return json(res, 400, { ok: false, error: 'body must be a JSON object' });
    }

    const message =
      kind === 'text'
        ? { kind: 'text', text: input.text, previewUrl: Boolean(input.previewUrl), replyTo: input.replyTo }
        : kind === 'template'
          ? { kind: 'template', name: input.name, language: input.language ?? 'en_US', bodyParams: input.bodyParams ?? [], headerParams: input.headerParams ?? [] }
          : input.message;

    // Someone who sent STOP gets no template, which is how business-initiated messages go out.
    const optedOut = store.optOuts.get(input.to);
    if (message && message.kind === 'template' && optedOut) {
      return json(res, 409, { ok: false, error: `${input.to} opted out with "${optedOut.keyword}" on ${optedOut.at}; they have to send START before you message them first again` });
    }

    // The app only knows the 24-hour window of people who wrote to it since it started.
    // When it knows the window is closed, it says so instead of letting Meta refuse the send.
    const last = state.windows.get(input.to);
    if (message && FREE_FORM.has(message.kind) && last && Date.now() - last > WINDOW_MS) {
      return json(res, 409, {
        ok: false,
        error: `the 24-hour window with ${input.to} closed at ${new Date(last + WINDOW_MS).toISOString()}: send an approved template instead`,
      });
    }

    try {
      const sent = await client.send(input.to, message);
      store.recordSent(sent.messageId, { to: input.to, kind: message.kind });
      if (config.mode === 'mock' && config.mockStatuses) simulateStatuses(sent.messageId, input.to);
      log({ direction: 'out', kind: 'api', to: input.to, text: summarize(message), messageId: sent.messageId, detail: outDetail(message) });
      return json(res, 200, { ok: true, messageId: sent.messageId });
    } catch (error) {
      log({ direction: 'system', kind: 'error', text: `${error.name}: ${error.message}`, detail: error.body ?? null });
      // 400: the request was wrong and nothing was sent. 502: Meta refused it or could not be reached.
      const status = error instanceof ValidationError ? 400 : error instanceof GraphError ? 502 : 500;
      return json(res, status, { ok: false, error: error.message, ...(error.hint ? { hint: error.hint } : {}), graph: error.body ?? null });
    }
  }

  // What a customer's message looks like inside Meta's payload, for the mock inbound route.
  async function mockBody(type, { text, replyId, kind, caption, response }) {
    if (type === 'text') return { text: { body: text } };
    if (type === 'flow') {
      const answers = response && typeof response === 'object' && !Array.isArray(response) ? response : { visit_date: '2027-01-09', visit_time: '11:00' };
      return { interactive: { type: 'nfm_reply', nfm_reply: { name: 'flow', body: 'Sent', response_json: JSON.stringify({ flow_token: 'mock-flow-token', ...answers }) } } };
    }
    if (type === 'order') {
      return {
        order: {
          catalog_id: '100000000000777',
          text: text || '',
          product_items: [
            { product_retailer_id: 'SOFA-3S-GREY', quantity: 1, item_price: 9500, currency: 'EGP' },
            { product_retailer_id: 'CUSHION-SET', quantity: 2, item_price: 450, currency: 'EGP' },
          ],
        },
      };
    }
    if (type === 'contacts') {
      return { contacts: [{ name: { formatted_name: text || 'Omar Saleh', first_name: 'Omar' }, phones: [{ phone: '+15550100077', type: 'MOBILE', wa_id: '15550100077' }] }] };
    }
    if (type === 'interactive') {
      const pick = { id: replyId, title: text || replyId };
      return { interactive: kind === 'list_reply' ? { type: 'list_reply', list_reply: pick } : { type: 'button_reply', button_reply: pick } };
    }
    if (type === 'location') {
      return { location: { latitude: 31.2001, longitude: 29.9187, name: text || 'Pinned location', address: '' } };
    }
    if (['image', 'audio', 'video', 'document', 'sticker'].includes(type) && mockGraph) {
      const sample = mockGraph.seedMedia(type);
      return { [type]: { id: sample.id, mime_type: sample.mimeType, sha256: sample.sha256, ...(caption ? { caption } : {}) } };
    }
    return {};
  }

  async function handleMockInbound(req, res) {
    const body = await readBody(req, config.bodyLimitBytes);
    let input = {};
    try {
      input = JSON.parse(body.toString('utf8') || '{}');
    } catch {
      return json(res, 400, { ok: false, error: 'body is not valid JSON' });
    }
    const from = String(input.from ?? '15550100001');
    const replyId = input.replyId === undefined ? '' : String(input.replyId);
    if (!/^\d{6,15}$/.test(from)) return json(res, 400, { ok: false, error: 'from must be 6 to 15 digits' });
    const text = String(input.text ?? '');
    const name = String(input.name ?? 'Nour');
    const type = String(input.type ?? 'text');
    if (!['text', 'interactive', 'location', 'image', 'audio', 'video', 'document', 'sticker', 'flow', 'order', 'contacts'].includes(type)) {
      return json(res, 400, { ok: false, error: `the mock cannot send a "${type}" message` });
    }

    const payload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'mock-waba',
          changes: [
            {
              field: 'messages',
              value: {
                messaging_product: 'whatsapp',
                metadata: { display_phone_number: '15550100000', phone_number_id: config.phoneNumberId },
                contacts: [{ profile: { name }, wa_id: from }],
                messages: [
                  {
                    from,
                    id: `wamid.mockin.${Date.now()}`,
                    timestamp: String(Math.floor(Date.now() / 1000)),
                    type: type === 'flow' ? 'interactive' : type,
                    ...(await mockBody(type, { text, replyId, kind: input.replyKind, response: input.response, caption: input.caption === undefined ? '' : String(input.caption).slice(0, 1024) })),
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const response = await postSignedWebhook(payload);
    await queue; // so the inspector sees the reply as soon as this call returns
    json(res, response.status, response.answer);
  }

  async function handleFlowEndpoint(req, res) {
    const raw = await readBody(req, config.bodyLimitBytes);
    // Meta signs every Flows endpoint request with the app secret, like the webhook.
    const check = verifySignature(raw, req.headers['x-hub-signature-256'], config.appSecret);
    if (!check.ok) {
      log({ direction: 'system', kind: 'flow', text: `flow request refused: ${check.reason}` });
      return json(res, 432, { error: check.reason });
    }
    if (!flowKey) {
      return json(res, 503, { error: 'set WA_FLOW_PRIVATE_KEY to the PEM file of the key you uploaded to Meta' });
    }

    let decrypted;
    try {
      decrypted = decryptRequest(JSON.parse(raw.toString('utf8')), flowKey);
    } catch (error) {
      const status = error instanceof FlowError ? error.status : 421;
      log({ direction: 'system', kind: 'flow', text: `flow request not decrypted (${status}): ${error.message}` });
      return json(res, status, { error: error.message });
    }

    const { request, aesKey, iv } = decrypted;
    let answer;
    let status = 200;
    try {
      answer = await answerFlowRequest(request, onFlow);
    } catch (error) {
      status = error instanceof FlowError ? error.status : 500;
      answer = error.body ?? { error_msg: status === 500 ? 'something went wrong, please try again' : error.message };
      log({ direction: 'system', kind: 'error', text: `flow ${request.action} failed (${status}): ${error.message}` });
    }
    if (request.action !== 'ping') {
      log({
        direction: 'system',
        kind: 'flow',
        text: `flow ${request.action}${request.screen ? ` on ${request.screen}` : ''} → ${answer.screen ?? (status === 200 ? 'answered' : status)}`,
        detail: { request: { action: request.action, screen: request.screen, data: request.data }, answer },
      });
    }
    const text = encryptResponse(answer, aesKey, iv);
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': Buffer.byteLength(text), 'Cache-Control': 'no-store' });
    return res.end(text);
  }

  // Plays Meta's side against this app's own /flows: encrypt, sign, post, decrypt the answer.
  async function handleMockFlow(req, res) {
    let input;
    try {
      input = JSON.parse((await readBody(req, config.bodyLimitBytes)).toString('utf8') || '{}');
    } catch {
      return json(res, 400, { ok: false, error: 'body is not valid JSON' });
    }
    const request = {
      version: '3.0',
      action: String(input.action ?? 'INIT'),
      ...(input.screen ? { screen: String(input.screen) } : {}),
      ...(input.data && typeof input.data === 'object' ? { data: input.data } : {}),
      flow_token: String(input.flowToken ?? 'mock-flow-token'),
    };
    const { body, aesKey, iv } = encryptRequestForTest(request, flowPublicKey.export({ type: 'spki', format: 'pem' }));
    const rawBody = Buffer.from(JSON.stringify(body));
    const response = await runListener(listener, {
      method: 'POST',
      url: config.flowPath,
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': signBody(rawBody, config.appSecret) },
      body: rawBody,
    });
    const text = response.body.toString('utf8');
    let answer = null;
    try {
      answer = String(response.headers['Content-Type'] ?? '').startsWith('text/plain') ? decryptResponseForTest(text, aesKey, iv) : JSON.parse(text);
    } catch {
      answer = { raw: text };
    }
    return json(res, 200, { status: response.status, request, answer });
  }

  /** Posts a payload to this app's own /webhook, signed with its app secret, without a network hop. */
  async function postSignedWebhook(payload) {
    const raw = Buffer.from(JSON.stringify(payload), 'utf8');
    const response = await runListener(listener, {
      method: 'POST',
      url: '/webhook',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': signBody(raw, config.appSecret) },
      body: raw,
    });
    let answer = {};
    try {
      answer = JSON.parse(response.body.toString('utf8'));
    } catch {
      answer = {};
    }
    return { status: response.status, answer };
  }

  function statusPayload(messageId, recipient, status, error) {
    return {
      object: 'whatsapp_business_account',
      entry: [{ id: 'mock-waba', changes: [{ field: 'messages', value: {
        messaging_product: 'whatsapp',
        metadata: { display_phone_number: '15550100000', phone_number_id: config.phoneNumberId },
        statuses: [{ id: messageId, status, timestamp: String(Math.floor(Date.now() / 1000)), recipient_id: recipient, ...(error ? { errors: [error] } : {}) }],
      } }] }],
    };
  }

  // In mock mode, Meta's "sent", "delivered" and "read" come back as real signed status webhooks.
  const timers = new Set();
  function simulateStatuses(messageId, to) {
    if (!messageId) return;
    ['sent', 'delivered', 'read'].forEach((status, index) => {
      const timer = setTimeout(() => {
        timers.delete(timer);
        postSignedWebhook(statusPayload(messageId, to, status)).catch(() => {});
      }, 250 * (index + 1));
      timer.unref?.();
      timers.add(timer);
    });
  }

  async function handleMockStatus(req, res) {
    let input;
    try {
      input = JSON.parse((await readBody(req, config.bodyLimitBytes)).toString('utf8') || '{}');
    } catch {
      return json(res, 400, { ok: false, error: 'body is not valid JSON' });
    }
    const messageId = String(input.messageId ?? '');
    const record = store.statuses.get(messageId);
    if (!record) return json(res, 404, { ok: false, error: `no message ${messageId} was sent by this app` });
    const status = ['sent', 'delivered', 'read', 'failed'].includes(input.status) ? input.status : 'failed';
    const code = Number(input.code ?? 131047);
    const known = explainError(code);
    const error = status === 'failed' ? { code, title: known?.title ?? 'Failed', error_data: { details: known?.hint ?? '' } } : null;
    const response = await postSignedWebhook(statusPayload(messageId, record.to, status, error));
    return json(res, response.status, { ok: true, status: store.statuses.get(messageId) });
  }

  const inspector = inspectorPage({ config, rules });

  const listener = async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`);
    try {
      if (req.method === 'GET' && url.pathname === '/health') {
        return json(res, 200, {
          ok: true,
          mode: config.mode,
          version: config.version ?? 'dev',
          rules: rules.length,
          uptimeMs: Date.now() - state.startedAt,
          counts: state.counts,
        });
      }

      if (req.method === 'GET' && url.pathname === '/webhook') {
        const result = checkHandshake(url.searchParams, config.verifyToken);
        if (!result.ok) {
          log({ direction: 'system', kind: 'handshake', text: `handshake rejected: ${result.reason}` });
          return json(res, result.status, { ok: false, error: result.reason });
        }
        log({ direction: 'system', kind: 'handshake', text: 'handshake accepted, challenge returned' });
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
        return res.end(result.body);
      }

      if (req.method === 'POST' && url.pathname === '/webhook') {
        return await handleWebhook(req, res);
      }

      if (req.method === 'POST' && url.pathname === '/api/send') {
        return await handleApiSend(req, res, 'text');
      }

      if (req.method === 'POST' && url.pathname === '/api/send-template') {
        return await handleApiSend(req, res, 'template');
      }

      if (req.method === 'POST' && url.pathname === config.flowPath) {
        return await handleFlowEndpoint(req, res);
      }

      if (config.mode === 'mock' && req.method === 'POST' && url.pathname === '/mock/flow') {
        return await handleMockFlow(req, res);
      }

      const statusRoute = req.method === 'GET' && url.pathname.match(/^\/api\/messages\/([\w.=+-]{1,200})$/);
      if (statusRoute) {
        if (!authorize(req, res)) return undefined;
        const record = store.statuses.get(statusRoute[1]);
        return record ? json(res, 200, { ok: true, message: record }) : json(res, 404, { ok: false, error: 'no message with that id has been seen' });
      }

      if (config.mode === 'mock' && req.method === 'POST' && url.pathname === '/mock/status') {
        return await handleMockStatus(req, res);
      }

      if (req.method === 'POST' && url.pathname === '/api/messages') {
        return await handleApiSend(req, res, 'any');
      }

      if (config.mode === 'mock' && req.method === 'GET' && url.pathname === '/') {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
          'Referrer-Policy': 'no-referrer',
        });
        return res.end(inspector.html);
      }

      if (config.mode === 'mock' && req.method === 'GET' && url.pathname === '/mock/state') {
        return json(res, 200, {
          mode: config.mode,
          phoneNumberId: config.phoneNumberId,
          graph: state.mockGraphUrl,
          rules: inspector.rules,
          counts: state.counts,
          events: state.events.slice(-80),
          statuses: Object.fromEntries([...store.statuses].slice(-80).map(([id, record]) => [id, { status: record.status, error: record.error ?? null }])),
          graphRequests: mockGraph ? mockGraph.requests.slice(-40) : [],
        });
      }

      if (config.mode === 'mock' && req.method === 'POST' && url.pathname === '/mock/inbound') {
        return await handleMockInbound(req, res);
      }

      if (config.mode === 'mock' && req.method === 'POST' && url.pathname === '/mock/reset') {
        state.events.length = 0;
        state.seen.clear();
        state.counts = { received: 0, replied: 0, unmatched: 0, rejected: 0, duplicates: 0 };
        if (mockGraph) mockGraph.requests.length = 0;
        return json(res, 200, { ok: true });
      }

      return json(res, 404, { ok: false, error: `no route for ${req.method} ${url.pathname}` });
    } catch (error) {
      const status = error.status ?? 500;
      if (status >= 500) log({ direction: 'system', kind: 'error', text: `${error.name}: ${error.message}` });
      if (!res.headersSent) json(res, status, { ok: false, error: error.message });
      return undefined;
    }
  };

  const server = createServer(listener);

  return {
    config,
    rules,
    state,
    server,
    client,
    log,
    store,
    /** The request handler, for mounting in Express, Fastify (raw body) or a node:http server of your own. */
    handle: listener,
    /** Resolves once every webhook received so far has been answered. */
    idle() {
      return queue;
    },
    async start() {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(config.port, config.host, resolve);
      });
      return this;
    },
    async stop() {
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      await queue;
      store.flush();
      await new Promise((resolve) => server.close(resolve));
      if (mockGraph) await mockGraph.close();
    },
    get url() {
      const address = server.address();
      return address ? `http://${config.host}:${address.port}` : '';
    },
  };
}
