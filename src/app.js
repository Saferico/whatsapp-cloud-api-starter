import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { timingSafeEqual } from 'node:crypto';
import { checkHandshake, parseWebhook, signBody, verifySignature } from './webhook.js';
import { buildReply, matchRule, validateRules } from './rules.js';
import { GraphError, ValidationError, WhatsAppClient } from './whatsapp.js';
import { startMockGraph } from './mock-graph.js';
import { inspectorPage } from './inspector.js';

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

/**
 * Wires the rules, the Graph client and an event log together. Everything the
 * inspector shows comes from this one log, so it cannot show something the app
 * did not do.
 */
export async function createApp(config, { fetchImpl = globalThis.fetch } = {}) {
  const rules = validateRules(JSON.parse(readFileSync(config.rulesPath, 'utf8')));

  const state = {
    startedAt: Date.now(),
    events: [],
    seen: new Map(),
    counts: { received: 0, replied: 0, unmatched: 0, rejected: 0, duplicates: 0 },
    mockGraphUrl: '',
  };

  let mockGraph = null;
  if (config.mode === 'mock') {
    mockGraph = await startMockGraph({ port: 0, host: '127.0.0.1' });
    state.mockGraphUrl = mockGraph.url;
  }

  const client = new WhatsAppClient({
    accessToken: config.accessToken,
    phoneNumberId: config.phoneNumberId,
    graphBaseUrl: mockGraph ? mockGraph.url : config.graphBaseUrl,
    graphVersion: config.graphVersion,
    fetchImpl,
    timeoutMs: config.requestTimeoutMs,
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

  async function handleMessage(message) {
    if (isDuplicate(message.id)) {
      state.counts.duplicates += 1;
      log({ direction: 'system', kind: 'duplicate', messageId: message.id, text: `ignored a retry of ${message.id}` });
      return;
    }

    state.counts.received += 1;
    const rule = matchRule(rules, message);
    log({
      direction: 'in',
      kind: 'message',
      from: message.from,
      name: message.name,
      text: message.text,
      type: message.type,
      messageId: message.id,
      rule: rule?.name ?? null,
    });

    if (!rule) {
      state.counts.unmatched += 1;
      log({ direction: 'system', kind: 'unmatched', text: `no rule matched "${message.text}"` });
      return;
    }

    if (config.markRead) {
      try {
        await client.markRead(message.id, { typing: true });
      } catch (error) {
        log({ direction: 'system', kind: 'error', text: `mark as read failed: ${error.message}` });
      }
    }

    const reply = buildReply(rule, message);
    try {
      if (reply.kind === 'text') {
        const sent = await client.sendText(message.from, reply.text);
        state.counts.replied += 1;
        log({ direction: 'out', kind: 'text', to: message.from, text: reply.text, rule: rule.name, messageId: sent.messageId });
      } else {
        const sent = await client.sendTemplate(message.from, reply.template);
        state.counts.replied += 1;
        log({
          direction: 'out',
          kind: 'template',
          to: message.from,
          text: `${reply.template.name} (${reply.template.language}) · ${reply.template.bodyParams.length} parameters: ${reply.template.bodyParams.join(' · ')}`,
          rule: rule.name,
          messageId: sent.messageId,
          detail: { template: reply.template },
        });
      }
    } catch (error) {
      log({
        direction: 'system',
        kind: 'error',
        text: `${error.name}: ${error.message}`,
        rule: rule.name,
        detail: error.body ?? null,
      });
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
      log({
        direction: 'system',
        kind: 'status',
        messageId: status.id,
        text: `delivery status "${status.status}" for ${status.recipient}`,
        detail: status.error ? { error: status.error } : null,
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

  async function handleApiSend(req, res, kind) {
    if (config.adminToken) {
      const header = req.headers.authorization ?? '';
      if (!sameToken(header, `Bearer ${config.adminToken}`)) {
        return json(res, 401, { ok: false, error: 'admin token missing or wrong' });
      }
    } else if (config.mode === 'live') {
      // Without a token this endpoint would let anyone who reaches the port send from
      // your business number, so live mode keeps it shut until ADMIN_TOKEN is set.
      return json(res, 403, { ok: false, error: 'set ADMIN_TOKEN to use the send API in live mode' });
    } else if (!isLoopback(req.socket.remoteAddress)) {
      return json(res, 403, { ok: false, error: 'set ADMIN_TOKEN to use the send API from another machine' });
    }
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

    try {
      const sent = kind === 'text'
        ? await client.sendText(input.to, input.text, { previewUrl: Boolean(input.previewUrl) })
        : await client.sendTemplate(input.to, {
            name: input.name,
            language: input.language ?? 'en_US',
            bodyParams: input.bodyParams ?? [],
            headerParams: input.headerParams ?? [],
          });
      log({ direction: 'out', kind: 'api', to: input.to, text: kind === 'text' ? input.text : input.name, messageId: sent.messageId });
      return json(res, 200, { ok: true, messageId: sent.messageId });
    } catch (error) {
      log({ direction: 'system', kind: 'error', text: `${error.name}: ${error.message}`, detail: error.body ?? null });
      // 400: the request was wrong and nothing was sent. 502: Meta refused it or could not be reached.
      const status = error instanceof ValidationError ? 400 : error instanceof GraphError ? 502 : 500;
      return json(res, status, { ok: false, error: error.message, graph: error.body ?? null });
    }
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
    if (!/^\d{6,15}$/.test(from)) return json(res, 400, { ok: false, error: 'from must be 6 to 15 digits' });
    const text = String(input.text ?? '');
    const name = String(input.name ?? 'Nour');
    const type = String(input.type ?? 'text');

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
                    type,
                    ...(type === 'text' ? { text: { body: text } } : {}),
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const raw = Buffer.from(JSON.stringify(payload), 'utf8');
    const response = await fetchImpl(`http://127.0.0.1:${server.address().port}/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': signBody(raw, config.appSecret) },
      body: raw,
    });
    const answer = await response.json().catch(() => ({}));
    await queue; // so the inspector sees the reply as soon as this call returns
    json(res, response.status, answer);
  }

  const inspector = inspectorPage({ config, rules });

  const server = createServer(async (req, res) => {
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
  });

  return {
    config,
    rules,
    state,
    server,
    client,
    log,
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
      await queue;
      await new Promise((resolve) => server.close(resolve));
      if (mockGraph) await mockGraph.close();
    },
    get url() {
      const address = server.address();
      return address ? `http://${config.host}:${address.port}` : '';
    },
  };
}
