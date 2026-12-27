import { createServer } from 'node:http';
import { readFileSync, watch } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { timingSafeEqual } from 'node:crypto';
import { checkHandshake, parseWebhook, signBody, verifySignature } from './webhook.js';
import { buildReply, matchRule, sendable, validateRules } from './rules.js';
import { buildMessage, summarize } from './messages.js';
import { isOpen, nextOpening } from './hours.js';
import { createForwarder } from './forward.js';
import { BroadcastError, planBroadcast } from './broadcast.js';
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
const FREE_FORM = new Set(['text', 'image', 'audio', 'video', 'document', 'sticker', 'buttons', 'list', 'cta_url', 'location', 'location_request', 'reaction']);
const WA_ID = /^\d{6,15}$/;

/** One line for a customer's message in a handoff transcript or a forwarded event. */
function describeIncoming(message) {
  if (message.text) return message.text;
  if (message.location) return `📍 ${message.location.latitude}, ${message.location.longitude}`;
  return `[${message.type}]`;
}

/**
 * onMessage, when given, is your own code. It runs before the rules for every new
 * message and can return a reply object (or an array of them) to send, null or false
 * to send nothing, or undefined to let the rules answer.
 */
export async function createApp(config, { fetchImpl = globalThis.fetch, onMessage = null, onFlow = null, now = () => new Date() } = {}) {
  // let, not const: POST /api/rules/reload, SIGHUP and (in mock mode) saving the file swap in a new set.
  let rules = validateRules(JSON.parse(readFileSync(config.rulesPath, 'utf8')));

  const store = createStore({
    path: config.stateFile ?? '',
    sessionTtlMs: (config.sessionTtlSeconds ?? 86400) * 1000,
    handoffTtlMs: (config.handoffTtlSeconds ?? 43200) * 1000,
  });
  const state = {
    startedAt: Date.now(),
    events: [],
    seen: store.seen,
    windows: store.windows,
    store,
    counts: { received: 0, replied: 0, unmatched: 0, rejected: 0, duplicates: 0 },
    // For GET /metrics: what was sent, what failed and why, what Meta reported back.
    metrics: { sentByKind: {}, errorsByCode: {}, statuses: {}, handoffs: 0, optOuts: 0, optIns: 0, broadcastSends: 0 },
    broadcasts: new Map(),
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

  // One client per business number: each has its own pacing, because Meta's throughput limit is per number.
  const numbers = (config.phoneNumberIds?.length ? config.phoneNumberIds : [config.phoneNumberId]).map(String);
  const clients = new Map(
    numbers.map((id) => [
      id,
      new WhatsAppClient({
        accessToken: config.accessToken,
        phoneNumberId: id,
        graphBaseUrl: mockGraph ? mockGraph.url : config.graphBaseUrl,
        graphVersion: config.graphVersion,
        fetchImpl,
        timeoutMs: config.requestTimeoutMs,
        maxRetries: config.maxRetries ?? 2,
        maxPerSecond: config.maxSendsPerSecond ?? 0,
      }),
    ])
  );
  const primary = String(config.phoneNumberId);
  const client = clients.get(primary);
  const clientFor = (id) => clients.get(String(id ?? '')) ?? client;
  /** The number a customer is answered from: the one they last wrote to, or the default. */
  const numberFor = (waId) => {
    const last = store.contacts.get(waId)?.lastNumber;
    return last && clients.has(last) ? last : primary;
  };
  // Meta's 24-hour window is per business number and customer. The default number keeps the plain
  // customer id as its key, so a state file from 1.5 still reads the same.
  const windowKey = (number, waId) => (String(number) === primary ? waId : `${number}:${waId}`);

  let eventId = 0;
  let mockInboundSeq = 0;
  function log(entry) {
    eventId += 1;
    const event = { seq: eventId, at: new Date().toISOString(), ...entry };
    state.events.push(event);
    if (state.events.length > 500) state.events.shift();
    return event;
  }

  const forwarder = createForwarder({
    url: config.forwardUrl ?? '',
    secret: config.forwardSecret ?? '',
    fetchImpl,
    onError: (event, error) => log({ direction: 'system', kind: 'error', text: `forwarding "${event}" to WA_FORWARD_URL failed: ${error?.message ?? 'no answer'}` }),
  });

  const bump = (bucket, key) => {
    bucket[key] = (bucket[key] ?? 0) + 1;
  };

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

  async function safeDeliver(to, reply, rule, from) {
    try {
      await deliver(to, reply, { rule, from });
    } catch (error) {
      log({ direction: 'system', kind: 'error', text: `${error.name}: ${error.message}`, rule });
    }
  }

  async function sendCounted(to, reply, from = primary) {
    try {
      const sent = await clientFor(from).send(to, reply);
      bump(state.metrics.sentByKind, reply.kind);
      return sent;
    } catch (error) {
      bump(state.metrics.errorsByCode, error instanceof GraphError ? String(error.code ?? error.status ?? 'graph') : error.name);
      throw error;
    }
  }

  async function deliver(to, reply, { rule = null, from = primary } = {}) {
    const sent = await sendCounted(to, reply, from);
    store.recordSent(sent.messageId, { to, kind: reply.kind, from: from === primary ? '' : from });
    if (config.mode === 'mock' && config.mockStatuses) simulateStatuses(sent.messageId, to, from);
    state.counts.replied += 1;
    log({
      direction: 'out',
      kind: reply.kind,
      to,
      text: summarize(reply),
      rule: rule ?? undefined,
      messageId: sent.messageId,
      ...(numbers.length > 1 ? { number: from } : {}),
      detail: outDetail(reply),
    });
    return sent;
  }

  function startHandoff(waId, reason, { name = '' } = {}) {
    const already = store.handoffOf(waId);
    const entry = store.handoff(waId, { reason });
    if (!already) {
      state.metrics.handoffs += 1;
      log({ direction: 'system', kind: 'handoff', to: waId, text: `${waId} handed to a person (${reason || 'no reason given'}); the bot stays quiet until the team resumes it` });
      forwarder.emit('handoff', { waId, name, reason, since: entry.since });
    }
    return entry;
  }

  function resumeBot(waId, by = 'team') {
    if (!store.resume(waId)) return false;
    log({ direction: 'system', kind: 'handoff', to: waId, text: `the bot answers ${waId} again (resumed by ${by})` });
    forwarder.emit('resume', { waId, by });
    return true;
  }

  async function handleMessage(message) {
    if (isDuplicate(message.id)) {
      state.counts.duplicates += 1;
      log({ direction: 'system', kind: 'duplicate', messageId: message.id, text: `ignored a retry of ${message.id}` });
      return;
    }

    state.counts.received += 1;
    // The number this customer wrote to is the number that answers them.
    const from = clients.has(String(message.phoneNumberId)) ? String(message.phoneNumberId) : primary;
    const key = windowKey(from, message.from);
    state.windows.delete(key);
    state.windows.set(key, Date.now());
    if (state.windows.size > DEDUPE_MAX) state.windows.delete(state.windows.keys().next().value);
    const contact = store.seeContact(message.from, { name: message.name, number: from === primary ? '' : from });
    store.touch();
    const handoff = store.handoffOf(message.from);
    forwarder.emit('message', { ...message, handedOff: Boolean(handoff), tags: contact.tags });

    // STOP and START are handled before anything else, so no rule or code can talk over them.
    const keyword = (message.type === 'text' || message.type === 'button' || message.type === 'interactive') ? normalizeKeyword(message.text) : '';
    if (keyword && config.optOutKeywords?.includes(keyword)) {
      store.optOut(message.from, keyword);
      state.metrics.optOuts += 1;
      forwarder.emit('opt_out', { waId: message.from, keyword });
      log({ direction: 'in', kind: 'message', from: message.from, name: message.name, text: message.text, type: message.type, messageId: message.id, rule: 'opt-out' });
      if (config.optOutReply) await safeDeliver(message.from, { kind: 'text', text: config.optOutReply }, 'opt-out', from);
      return;
    }
    if (keyword && config.optInKeywords?.includes(keyword) && store.optOuts.has(message.from)) {
      store.optIn(message.from);
      state.metrics.optIns += 1;
      forwarder.emit('opt_in', { waId: message.from, keyword });
      log({ direction: 'in', kind: 'message', from: message.from, name: message.name, text: message.text, type: message.type, messageId: message.id, rule: 'opt-in' });
      if (config.optInReply) await safeDeliver(message.from, { kind: 'text', text: config.optInReply }, 'opt-in', from);
      return;
    }

    // A person has this conversation: keep the message for them and stay out of the way.
    if (handoff) {
      store.noteHandoff(message.from, { from: 'customer', text: describeIncoming(message), messageId: message.id });
      log({ direction: 'in', kind: 'message', from: message.from, name: message.name, text: message.text, type: message.type, messageId: message.id, rule: 'handoff', detail: message.media ? { media: message.media } : null });
      return;
    }

    let handled;
    let handoffReason = null;
    const numberClient = clientFor(from);
    if (onMessage) {
      const session = store.session(message.from);
      try {
        handled = await onMessage(message, {
          client: numberClient,
          number: from,
          contact,
          tag: (...tags) => store.tagContact(message.from, { add: tags.flat() }),
          untag: (...tags) => store.tagContact(message.from, { remove: tags.flat() }),
          config,
          log,
          session,
          optedOut: store.optOuts.has(message.from),
          endSession: () => {
            for (const key of Object.keys(session)) delete session[key];
          },
          now: now(),
          isOpen: isOpen(rules.businessHours, now()),
          handoff: (reason = 'code') => {
            handoffReason = String(reason);
          },
          download: () => {
            if (!message.media) throw new ValidationError('this message carries no media');
            return numberClient.downloadMedia(message.media.id);
          },
          reply: (reply) => deliver(message.from, reply, { rule: 'code', from }),
        });
      } catch (error) {
        // Your code threw: log it and let the rules answer, so the customer still hears back.
        log({ direction: 'system', kind: 'error', text: `onMessage failed, the rules answer instead: ${error.name}: ${error.message}` });
        handled = undefined;
      }
      store.saveSession(message.from, session);
    }

    const at = now();
    const rule = handled === undefined ? matchRule(rules, message, { now: at, number: from }) : null;
    if (rule?.handoff) handoffReason = rule.name;
    if (rule?.tags?.length) store.tagContact(message.from, { add: rule.tags });
    log({
      direction: 'in',
      kind: 'message',
      from: message.from,
      name: message.name,
      text: message.text,
      type: message.type,
      messageId: message.id,
      rule: handled === undefined ? (rule?.name ?? null) : 'code',
      ...(numbers.length > 1 ? { number: from } : {}),
      detail: message.media ? { media: message.media } : message.replyId ? { replyId: message.replyId } : null,
    });

    const replies =
      handled === undefined
        ? rule
          ? [sendable(buildReply(rule, message, { now: at }), message)]
          : []
        : handled
          ? (Array.isArray(handled) ? handled : [handled])
          : [];

    if (handled === undefined && !rule) {
      state.counts.unmatched += 1;
      log({ direction: 'system', kind: 'unmatched', text: `no rule matched "${message.text}"` });
      return;
    }
    if (!replies.length) {
      if (handoffReason) {
        startHandoff(message.from, handoffReason, { name: message.name });
        store.noteHandoff(message.from, { from: 'customer', text: describeIncoming(message), messageId: message.id });
      }
      return;
    }

    if (config.markRead) {
      try {
        await numberClient.markRead(message.id, { typing: true });
      } catch (error) {
        log({ direction: 'system', kind: 'error', text: `mark as read failed: ${error.message}` });
      }
    }

    for (const reply of replies) {
      try {
        await deliver(message.from, reply, { rule: rule?.name ?? 'code', from });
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
    if (handoffReason) {
      startHandoff(message.from, handoffReason, { name: message.name });
      store.noteHandoff(message.from, { from: 'customer', text: describeIncoming(message), messageId: message.id });
      for (const reply of replies) store.noteHandoff(message.from, { from: 'bot', text: summarize(reply) });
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
    const foreign = (item) => item.phoneNumberId && !clients.has(String(item.phoneNumberId));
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
      bump(state.metrics.statuses, status.status);
      forwarder.emit('status', { id: status.id, status: status.status, recipient: status.recipient, error });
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

  // The app only knows the 24-hour window of people who wrote to it (since it started, or
  // since WA_STATE_FILE was created). When it knows the window is closed, it says so
  // instead of letting Meta refuse the send.
  function windowClosed(to, message, from = primary) {
    const last = state.windows.get(windowKey(from, to));
    if (message && FREE_FORM.has(message.kind) && last && Date.now() - last > WINDOW_MS) {
      return `the 24-hour window with ${to} closed at ${new Date(last + WINDOW_MS).toISOString()}: send an approved template instead`;
    }
    return null;
  }

  async function readJson(req) {
    const body = await readBody(req, config.bodyLimitBytes);
    let input;
    try {
      input = JSON.parse(body.toString('utf8') || '{}');
    } catch {
      throw new HttpError(400, 'body is not valid JSON');
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError(400, 'body must be a JSON object');
    return input;
  }

  function sendError(res, error) {
    const status = error instanceof ValidationError || error instanceof BroadcastError ? 400 : error instanceof GraphError ? 502 : error.status ?? 500;
    return json(res, status, { ok: false, error: error.message, ...(error.hint ? { hint: error.hint } : {}), ...(error.body ? { graph: error.body } : {}) });
  }

  /** The team's side of a handoff: the list, taking a conversation, answering in it, giving it back. */
  async function handleConversations(req, res, waId, action) {
    if (!authorize(req, res)) return undefined;
    if (!waId && req.method === 'GET') {
      const open = [...store.handoffs.keys()].map((id) => store.handoffOf(id)).filter(Boolean);
      return json(res, 200, { ok: true, conversations: open.map(({ waId: id, since, reason, unread, messages }) => ({ waId: id, name: store.contacts.get(id)?.name ?? '', tags: store.contacts.get(id)?.tags ?? [], since, reason, unread, last: messages.at(-1) ?? null })) });
    }
    if (!WA_ID.test(waId ?? '')) return json(res, 400, { ok: false, error: 'the number must be 6 to 15 digits' });
    if (req.method === 'GET' && !action) {
      const entry = store.handoffOf(waId);
      return json(res, 200, { ok: true, waId, handedOff: Boolean(entry), conversation: entry, optedOut: store.optOuts.has(waId), session: store.session(waId) });
    }
    const input = await readJson(req);
    if (action === 'handoff') {
      return json(res, 200, { ok: true, conversation: startHandoff(waId, String(input.reason ?? 'api')) });
    }
    if (action === 'resume') {
      const resumed = resumeBot(waId, 'api');
      if (resumed && typeof input.text === 'string' && input.text.trim()) {
        try {
          await deliver(waId, { kind: 'text', text: input.text }, { rule: 'resume', from: numberFor(waId) });
        } catch (error) {
          return sendError(res, error);
        }
      }
      return json(res, resumed ? 200 : 404, resumed ? { ok: true } : { ok: false, error: `${waId} is not handed to a person` });
    }
    if (action === 'reply') {
      const message = input.message ?? { kind: 'text', text: input.text };
      const from = numberFor(waId);
      const closed = windowClosed(waId, message, from);
      if (closed) return json(res, 409, { ok: false, error: closed });
      try {
        const sent = await deliver(waId, message, { rule: 'team', from });
        if (!store.handoffOf(waId)) startHandoff(waId, 'the team replied');
        store.noteHandoff(waId, { from: 'team', text: summarize(message), messageId: sent.messageId }, { fromTeam: true });
        return json(res, 200, { ok: true, messageId: sent.messageId });
      } catch (error) {
        return sendError(res, error);
      }
    }
    return json(res, 404, { ok: false, error: `no conversation action "${action}"` });
  }

  function broadcastView(job) {
    const delivery = { accepted: 0, sent: 0, delivered: 0, read: 0, failed: 0 };
    const errors = {};
    for (const messageId of job.messageIds) {
      const record = store.statuses.get(messageId);
      if (!record) continue;
      delivery[record.status] = (delivery[record.status] ?? 0) + 1;
      if (record.error?.code) errors[record.error.code] = (errors[record.error.code] ?? 0) + 1;
    }
    for (const failure of job.failures) errors[failure.code] = (errors[failure.code] ?? 0) + 1;
    return {
      id: job.id,
      template: job.template,
      state: job.state,
      createdAt: job.createdAt,
      finishedAt: job.finishedAt,
      total: job.total,
      queued: job.queued,
      sent: job.messageIds.length,
      failed: job.failures.length,
      skipped: Object.fromEntries(Object.entries(job.skipped).map(([key, list]) => [key, list.length])),
      delivery,
      errors: Object.entries(errors).map(([code, count]) => ({ code: Number(code) || code, count, ...(explainError(Number(code)) ? { title: explainError(Number(code)).title, hint: explainError(Number(code)).hint } : {}) })),
    };
  }

  let broadcastSeq = 0;
  async function handleBroadcasts(req, res, id, action) {
    if (!authorize(req, res)) return undefined;
    if (req.method === 'GET' && !id) return json(res, 200, { ok: true, broadcasts: [...state.broadcasts.values()].map(broadcastView) });
    if (req.method === 'GET') {
      const job = state.broadcasts.get(id);
      return job ? json(res, 200, { ok: true, broadcast: broadcastView(job) }) : json(res, 404, { ok: false, error: `no broadcast ${id}` });
    }
    if (id && action === 'cancel') {
      const job = state.broadcasts.get(id);
      if (!job) return json(res, 404, { ok: false, error: `no broadcast ${id}` });
      if (job.state === 'running') job.state = 'cancelling';
      return json(res, 200, { ok: true, broadcast: broadcastView(job) });
    }
    if (id) return json(res, 404, { ok: false, error: 'no such broadcast action' });

    let plan;
    let broadcastFrom = primary;
    try {
      const input = await readJson(req);
      if (input.from !== undefined && !clients.has(String(input.from))) {
        throw new BroadcastError(`from must be one of this app's phone number ids: ${numbers.join(', ')}`);
      }
      // An audience instead of a list: everyone with these tags who wrote in recently, with their name as a value.
      if (input.audience && !input.recipients && input.csv === undefined) {
        const audience = input.audience;
        const chosen = selectContacts({ tag: audience.tag ?? audience.tags ?? '', activeWithinDays: Number(audience.activeWithinDays ?? 0) || 0 });
        if (!chosen.length) throw new BroadcastError('nobody in the contacts matches that audience');
        input.recipients = chosen.map((contact) => ({ to: contact.waId, name: contact.name || contact.waId, first_name: (contact.name || contact.waId).split(/\s+/)[0] }));
      }
      broadcastFrom = input.from !== undefined ? String(input.from) : primary;
      plan = planBroadcast(input, { isOptedOut: (to) => store.optOuts.has(to) });
      // Every message is built once before the first one goes, so a bad template fails the whole broadcast, not message 1,200.
      for (const item of plan.send) buildMessage(item.to, item.message);
      if (input.dryRun === true) {
        return json(res, 200, {
          ok: true,
          dryRun: true,
          total: plan.total,
          queued: plan.send.length,
          skipped: plan.skipped,
          first: plan.send[0] ? buildMessage(plan.send[0].to, plan.send[0].message) : null,
        });
      }
    } catch (error) {
      return sendError(res, error);
    }

    broadcastSeq += 1;
    const job = {
      id: `b${Date.now().toString(36)}${broadcastSeq}`,
      template: plan.send[0]?.message.name ?? '',
      state: plan.send.length ? 'running' : 'done',
      createdAt: new Date().toISOString(),
      finishedAt: plan.send.length ? null : new Date().toISOString(),
      total: plan.total,
      queued: plan.send.length,
      skipped: plan.skipped,
      messageIds: [],
      failures: [],
    };
    state.broadcasts.set(job.id, job);
    while (state.broadcasts.size > 20) state.broadcasts.delete(state.broadcasts.keys().next().value);
    log({ direction: 'system', kind: 'broadcast', text: `broadcast ${job.id}: ${job.template} to ${job.queued} of ${job.total}, ${job.total - job.queued} left out` });

    job.done = (async () => {
      for (const item of plan.send) {
        if (job.state !== 'running') break;
        // Someone may send STOP while the broadcast is going out.
        if (store.optOuts.has(item.to)) {
          job.skipped.optedOut.push(item.to);
          continue;
        }
        try {
          const sent = await deliver(item.to, item.message, { rule: `broadcast ${job.id}`, from: broadcastFrom });
          job.messageIds.push(sent.messageId);
          state.metrics.broadcastSends += 1;
        } catch (error) {
          job.failures.push({ to: item.to, code: error.code ?? error.status ?? error.name, error: error.message });
        }
      }
      job.state = job.state === 'running' ? 'done' : 'cancelled';
      job.finishedAt = new Date().toISOString();
      log({ direction: 'system', kind: 'broadcast', text: `broadcast ${job.id} ${job.state}: ${job.messageIds.length} sent, ${job.failures.length} failed` });
      forwarder.emit('broadcast', broadcastView(job));
    })();
    return json(res, 202, { ok: true, broadcast: broadcastView(job) });
  }

  function metricsText() {
    const lines = [];
    const metric = (name, help, type, samples) => {
      lines.push(`# HELP ${name} ${help}`, `# TYPE ${name} ${type}`);
      for (const [labels, value] of samples) lines.push(`${name}${labels} ${value}`);
    };
    const label = (key, value) => `{${key}="${String(value).replace(/["\\\n]/g, '_')}"}`;
    metric('wa_messages_received_total', 'Messages received from customers, retries not counted.', 'counter', [['', state.counts.received]]);
    metric('wa_messages_unmatched_total', 'Messages no rule or code answered.', 'counter', [['', state.counts.unmatched]]);
    metric('wa_webhooks_rejected_total', 'Webhooks refused: bad signature, bad JSON or too large.', 'counter', [['', state.counts.rejected]]);
    metric('wa_webhook_duplicates_total', 'Webhook retries that were recognised and not answered twice.', 'counter', [['', state.counts.duplicates]]);
    metric('wa_messages_sent_total', 'Messages the Graph API accepted, by kind.', 'counter', Object.entries(state.metrics.sentByKind).map(([kind, n]) => [label('kind', kind), n]));
    metric('wa_send_errors_total', 'Sends that failed, by Meta error code.', 'counter', Object.entries(state.metrics.errorsByCode).map(([code, n]) => [label('code', code), n]));
    metric('wa_delivery_statuses_total', 'Status webhooks from Meta, by status.', 'counter', Object.entries(state.metrics.statuses).map(([status, n]) => [label('status', status), n]));
    metric('wa_handoffs_total', 'Conversations handed to a person.', 'counter', [['', state.metrics.handoffs]]);
    metric('wa_handoffs_open', 'Conversations a person has right now.', 'gauge', [['', [...store.handoffs.keys()].filter((id) => store.handoffOf(id)).length]]);
    metric('wa_opt_outs_total', 'STOP messages received.', 'counter', [['', state.metrics.optOuts]]);
    metric('wa_opted_out', 'Numbers currently opted out.', 'gauge', [['', store.optOuts.size]]);
    metric('wa_contacts', 'Customers who have written to the app.', 'gauge', [['', store.contacts.size]]);
    metric('wa_broadcast_messages_total', 'Template messages sent by broadcasts.', 'counter', [['', state.metrics.broadcastSends]]);
    metric('wa_forwarded_events_total', 'Events posted to WA_FORWARD_URL, by result.', 'counter', [[label('result', 'ok'), forwarder.counts.sent], [label('result', 'failed'), forwarder.counts.failed]]);
    if (rules.businessHours) metric('wa_business_open', '1 while business_hours says the shop is open.', 'gauge', [['', isOpen(rules.businessHours, now()) ? 1 : 0]]);
    metric('wa_uptime_seconds', 'Seconds since the app started.', 'gauge', [['', Math.round((Date.now() - state.startedAt) / 1000)]]);
    return `${lines.join('\n')}\n`;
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

    // "from" picks one of your numbers; without it the customer hears from the number they last wrote to.
    if (input.from !== undefined && !clients.has(String(input.from))) {
      return json(res, 400, { ok: false, error: `from must be one of this app's phone number ids: ${numbers.join(', ')}` });
    }
    const from = input.from !== undefined ? String(input.from) : numberFor(input.to);
    const closed = windowClosed(input.to, message, from);
    if (closed) return json(res, 409, { ok: false, error: closed });

    try {
      const sent = await sendCounted(input.to, message, from);
      store.recordSent(sent.messageId, { to: input.to, kind: message.kind, from: from === primary ? '' : from });
      if (config.mode === 'mock' && config.mockStatuses) simulateStatuses(sent.messageId, input.to, from);
      log({ direction: 'out', kind: 'api', to: input.to, text: summarize(message), messageId: sent.messageId, ...(numbers.length > 1 ? { number: from } : {}), detail: outDetail(message) });
      return json(res, 200, { ok: true, messageId: sent.messageId });
    } catch (error) {
      log({ direction: 'system', kind: 'error', text: `${error.name}: ${error.message}`, detail: error.body ?? null });
      // 400: the request was wrong and nothing was sent. 502: Meta refused it or could not be reached.
      const status = error instanceof ValidationError ? 400 : error instanceof GraphError ? 502 : 500;
      return json(res, status, { ok: false, error: error.message, ...(error.hint ? { hint: error.hint } : {}), graph: error.body ?? null });
    }
  }

  function hoursView() {
    if (!rules.businessHours) return null;
    const at = now();
    return { open: isOpen(rules.businessHours, at), timezone: rules.businessHours.timezone, opensNext: nextOpening(rules.businessHours, at) };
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
    // "to" plays a message sent to another of your numbers, when WA_PHONE_NUMBER_IDS lists more than one.
    const toNumber = String(input.to ?? primary);
    if (!clients.has(toNumber)) return json(res, 400, { ok: false, error: `to must be one of this app's phone number ids: ${numbers.join(', ')}` });
    const replyId = input.replyId === undefined ? '' : String(input.replyId);
    if (!/^\d{6,15}$/.test(from)) return json(res, 400, { ok: false, error: 'from must be 6 to 15 digits' });
    const text = String(input.text ?? '');
    const name = String(input.name ?? 'Nour');
    const type = String(input.type ?? 'text');
    // Meta stamps every message, and a webhook that arrives late still carries the
    // original time, so the mock takes one too: epoch seconds or an ISO 8601 string.
    // Without it the message is stamped now.
    let at = Date.now();
    if (input.ts !== undefined && input.ts !== null) {
      at = typeof input.ts === 'number' ? input.ts * 1000 : Date.parse(String(input.ts));
      if (!Number.isFinite(at)) return json(res, 400, { ok: false, error: 'ts must be epoch seconds or an ISO 8601 date' });
    }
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
                metadata: { display_phone_number: '15550100000', phone_number_id: toNumber },
                contacts: [{ profile: { name }, wa_id: from }],
                messages: [
                  {
                    from,
                    id: `wamid.mockin.${at}.${(mockInboundSeq += 1)}`,
                    timestamp: String(Math.floor(at / 1000)),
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

  function statusPayload(messageId, recipient, status, error, from = primary) {
    return {
      object: 'whatsapp_business_account',
      entry: [{ id: 'mock-waba', changes: [{ field: 'messages', value: {
        messaging_product: 'whatsapp',
        metadata: { display_phone_number: '15550100000', phone_number_id: from },
        statuses: [{ id: messageId, status, timestamp: String(Math.floor(Date.now() / 1000)), recipient_id: recipient, ...(error ? { errors: [error] } : {}) }],
      } }] }],
    };
  }

  // In mock mode, Meta's "sent", "delivered" and "read" come back as real signed status webhooks.
  const timers = new Set();
  function simulateStatuses(messageId, to, from = primary) {
    if (!messageId) return;
    ['sent', 'delivered', 'read'].forEach((status, index) => {
      const timer = setTimeout(() => {
        timers.delete(timer);
        postSignedWebhook(statusPayload(messageId, to, status, null, from)).catch(() => {});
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
    const response = await postSignedWebhook(statusPayload(messageId, record.to, status, error, record.from || primary));
    return json(res, response.status, { ok: true, status: store.statuses.get(messageId) });
  }

  let inspector = inspectorPage({ config, rules });
  const inboxHtml = readFileSync(fileURLToPath(new URL('./inbox.html', import.meta.url)), 'utf8');

  /** Reads the rules file again. A file with a mistake is refused and the rules in use stay as they are. */
  function reloadRules(by = 'api') {
    try {
      const next = validateRules(JSON.parse(readFileSync(config.rulesPath, 'utf8')));
      rules = next;
      inspector = inspectorPage({ config, rules });
      log({ direction: 'system', kind: 'rules', text: `rules reloaded (${by}): ${rules.length} from ${config.rulesPath}` });
      return { ok: true, rules: rules.length };
    } catch (error) {
      log({ direction: 'system', kind: 'error', text: `rules not reloaded (${by}), the ones in use stay: ${error.message}` });
      return { ok: false, error: error.message };
    }
  }

  // In mock mode, saving the rules file is enough: the next message uses the new rules.
  let watcher = null;
  if (config.mode === 'mock' && config.watchRules !== false) {
    let pending = null;
    try {
      watcher = watch(config.rulesPath, () => {
        clearTimeout(pending);
        pending = setTimeout(() => reloadRules('file saved'), 150);
        pending.unref?.();
      });
      watcher.unref?.();
    } catch {
      watcher = null;
    }
  }

  function contactView(contact) {
    return { ...contact, optedOut: store.optOuts.has(contact.waId), handedOff: Boolean(store.handoffOf(contact.waId)) };
  }

  /** Everyone who wrote in, filtered by tag, by name or number, or by how recently they wrote; JSON or CSV. */
  function selectContacts({ tag = '', q = '', activeWithinDays = 0 } = {}) {
    const tags = [].concat(tag).flatMap((value) => String(value).split(',')).map((value) => value.trim().toLowerCase()).filter(Boolean);
    const since = activeWithinDays > 0 ? Date.now() - activeWithinDays * 24 * 60 * 60 * 1000 : 0;
    const needle = String(q).trim().toLowerCase();
    return [...store.contacts.values()].filter(
      (contact) =>
        (!tags.length || tags.every((value) => contact.tags.includes(value))) &&
        (!since || Date.parse(contact.lastSeen) >= since) &&
        (!needle || contact.waId.includes(needle) || contact.name.toLowerCase().includes(needle))
    );
  }

  const csvCell = (value) => {
    const text = String(value ?? '');
    // A cell that starts with = + - or @ is a formula to a spreadsheet; the quote keeps it text.
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };

  async function handleContacts(req, res, url, waId, action) {
    if (!authorize(req, res)) return undefined;
    if (!waId) {
      const list = selectContacts({ tag: url.searchParams.get('tag') ?? '', q: url.searchParams.get('q') ?? '', activeWithinDays: Number(url.searchParams.get('activeWithinDays') ?? 0) || 0 });
      if (url.searchParams.get('format') === 'csv') {
        const header = ['to', 'name', 'tags', 'first_seen', 'last_seen', 'messages', 'opted_out'];
        const rows = list.map((c) => [c.waId, c.name, c.tags.join(' '), c.firstSeen, c.lastSeen, c.messages, store.optOuts.has(c.waId) ? 'yes' : 'no'].map(csvCell).join(','));
        const text = `${[header.join(','), ...rows].join('\n')}\n`;
        res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="contacts.csv"', 'Cache-Control': 'no-store' });
        return res.end(text);
      }
      const limit = Math.min(Number(url.searchParams.get('limit') ?? 200) || 200, 5000);
      return json(res, 200, { ok: true, total: list.length, contacts: list.slice(-limit).reverse().map(contactView) });
    }
    if (!WA_ID.test(waId)) return json(res, 400, { ok: false, error: 'the number must be 6 to 15 digits' });
    if (req.method === 'GET' && !action) {
      const contact = store.contacts.get(waId);
      return contact ? json(res, 200, { ok: true, contact: contactView(contact) }) : json(res, 404, { ok: false, error: `${waId} has not written to this app` });
    }
    if (req.method === 'POST' && action === 'tags') {
      const input = await readJson(req);
      const contact = store.tagContact(waId, { add: input.add ?? [], remove: input.remove ?? [] });
      return json(res, 200, { ok: true, contact: contactView(contact) });
    }
    return json(res, 404, { ok: false, error: 'no such contact action' });
  }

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
          ...(rules.businessHours ? { open: isOpen(rules.businessHours, now()) } : {}),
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

      const conversation = url.pathname.match(/^\/api\/conversations(?:\/([^/]+))?(?:\/(handoff|resume|reply))?$/);
      if (conversation && (req.method === 'GET' || (req.method === 'POST' && conversation[2]))) {
        return await handleConversations(req, res, conversation[1], conversation[2]);
      }

      const broadcast = url.pathname.match(/^\/api\/broadcasts(?:\/([\w-]{1,40}))?(?:\/(cancel))?$/);
      if (broadcast && (req.method === 'GET' || req.method === 'POST')) {
        return await handleBroadcasts(req, res, broadcast[1], broadcast[2]);
      }

      const contactRoute = url.pathname.match(/^\/api\/contacts(?:\/([^/]+))?(?:\/(tags))?$/);
      if (contactRoute && (req.method === 'GET' || (req.method === 'POST' && contactRoute[2]))) {
        return await handleContacts(req, res, url, contactRoute[1], contactRoute[2]);
      }

      if (req.method === 'POST' && url.pathname === '/api/rules/reload') {
        if (!authorize(req, res)) return undefined;
        const result = reloadRules('api');
        return json(res, result.ok ? 200 : 400, result);
      }

      // The team inbox: a page with no data in it; everything it shows comes from the API above, with the admin token.
      if (req.method === 'GET' && url.pathname === '/inbox') {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
          'Referrer-Policy': 'no-referrer',
          'Cache-Control': 'no-store',
        });
        return res.end(inboxHtml.replace('{{MODE}}', config.mode));
      }

      if (req.method === 'GET' && url.pathname === '/metrics') {
        if (!authorize(req, res)) return undefined;
        const text = metricsText();
        res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8', 'Content-Length': Buffer.byteLength(text), 'Cache-Control': 'no-store' });
        return res.end(text);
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
          handoffs: Object.fromEntries([...store.handoffs.keys()].map((id) => [id, store.handoffOf(id)]).filter(([, entry]) => entry).map(([id, entry]) => [id, { since: entry.since, reason: entry.reason, unread: entry.unread }])),
          businessHours: hoursView(),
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
    get rules() {
      return rules;
    },
    reloadRules,
    numbers,
    clientFor,
    state,
    server,
    client,
    log,
    store,
    /** The request handler, for mounting in Express, Fastify (raw body) or a node:http server of your own. */
    handle: listener,
    /** Resolves once every webhook received so far has been answered and its events forwarded. */
    async idle() {
      await queue;
      await forwarder.idle();
    },
    /** Hands a conversation to a person, or gives it back to the bot, from your own code. */
    handoff: (waId, reason = 'code') => startHandoff(waId, reason),
    resume: (waId) => resumeBot(waId, 'code'),
    broadcasts: state.broadcasts,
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
      for (const job of state.broadcasts.values()) if (job.state === 'running') job.state = 'cancelling';
      await Promise.all([...state.broadcasts.values()].map((job) => job.done));
      await queue;
      await forwarder.idle();
      store.flush();
      watcher?.close();
      await new Promise((resolve) => server.close(resolve));
      if (mockGraph) await mockGraph.close();
    },
    get url() {
      const address = server.address();
      return address ? `http://${config.host}:${address.port}` : '';
    },
  };
}
