import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { checkHandshake, parseWebhook, signBody, verifySignature } from './webhook.js';
import { buildReply, matchRule, validateRules } from './rules.js';
import { WhatsAppClient } from './whatsapp.js';
import { startMockGraph } from './mock-graph.js';
import { inspectorPage } from './inspector.js';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function readBody(req, limit) {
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
  });
  res.end(text);
}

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

  function isDuplicate(messageId) {
    const now = Date.now();
    for (const [id, at] of state.seen) {
      if (now - at > config.dedupeTtlSeconds * 1000) state.seen.delete(id);
    }
    if (state.seen.has(messageId)) return true;
    state.seen.set(messageId, now);
    return false;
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

    const { messages, statuses } = parseWebhook(payload);
    for (const status of statuses) {
      log({
        direction: 'system',
        kind: 'status',
        messageId: status.id,
        text: `delivery status "${status.status}" for ${status.recipient}`,
        detail: status.error ? { error: status.error } : null,
      });
    }
    for (const message of messages) {
      await handleMessage(message);
    }

    json(res, 200, { ok: true, messages: messages.length, statuses: statuses.length });
  }

  async function handleApiSend(req, res, kind) {
    if (config.adminToken) {
      const header = req.headers.authorization ?? '';
      if (header !== `Bearer ${config.adminToken}`) {
        return json(res, 401, { ok: false, error: 'admin token missing or wrong' });
      }
    }
    const body = await readBody(req, config.bodyLimitBytes);
    let input;
    try {
      input = JSON.parse(body.toString('utf8') || '{}');
    } catch {
      return json(res, 400, { ok: false, error: 'body is not valid JSON' });
    }

    try {
      const sent = kind === 'text'
        ? await client.sendText(input.to, input.text, { previewUrl: Boolean(input.previewUrl) })
        : await client.sendTemplate(input.to, {
            name: input.name,
            language: input.language,
            bodyParams: input.bodyParams ?? [],
            headerParams: input.headerParams ?? [],
          });
      log({ direction: 'out', kind: 'api', to: input.to, text: kind === 'text' ? input.text : input.name, messageId: sent.messageId });
      return json(res, 200, { ok: true, messageId: sent.messageId });
    } catch (error) {
      log({ direction: 'system', kind: 'error', text: `${error.name}: ${error.message}`, detail: error.body ?? null });
      return json(res, error.status && error.status >= 400 && error.status < 500 ? 502 : 500, {
        ok: false,
        error: error.message,
        graph: error.body ?? null,
      });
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
          version: config.version ?? '1.0.0',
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
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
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
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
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
    async start() {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(config.port, config.host, resolve);
      });
      return this;
    },
    async stop() {
      await new Promise((resolve) => server.close(resolve));
      if (mockGraph) await mockGraph.close();
    },
    get url() {
      const address = server.address();
      return address ? `http://${config.host}:${address.port}` : '';
    },
  };
}
