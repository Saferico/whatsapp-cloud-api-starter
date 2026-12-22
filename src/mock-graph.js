import { createServer } from 'node:http';

/**
 * A local stand-in for graph.facebook.com, so the whole send path runs without
 * a Meta app, a token or a phone number. It answers the same shape Meta does
 * and keeps every request it received for the inspector and the tests.
 */
export function startMockGraph({ port = 0, host = '127.0.0.1', latencyMs = 0, maxBodyBytes = 1024 * 1024 } = {}) {
  const requests = [];
  let counter = 0;

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`);

    if (req.method === 'GET' && url.pathname === '/_requests') {
      return json(res, 200, { count: requests.length, requests });
    }

    const route = url.pathname.match(/^\/(v\d+\.\d+)\/(\d+)\/messages$/);
    if (req.method === 'POST' && route) {
      let payload;
      try {
        payload = await readJson(req, maxBodyBytes);
      } catch (error) {
        requests.push({ at: new Date().toISOString(), status: error.status ?? 400, error: error.message });
        return json(res, error.status ?? 400, { error: { message: error.message, type: 'MockGraphError', code: 100 } });
      }

      const record = {
        at: new Date().toISOString(),
        version: route[1],
        phoneNumberId: route[2],
        authorization: req.headers.authorization ? 'Bearer ***' : '',
        body: payload,
      };

      if (latencyMs) await new Promise((resolve) => setTimeout(resolve, latencyMs));

      if (!req.headers.authorization?.startsWith('Bearer ')) {
        requests.push({ ...record, status: 401 });
        return json(res, 401, {
          error: { message: 'Invalid OAuth access token.', type: 'OAuthException', code: 190, fbtrace_id: 'mock' },
        });
      }

      counter += 1;
      const messageId = `wamid.mock.${String(counter).padStart(6, '0')}`;
      requests.push({ ...record, status: 200, messageId });
      return json(res, 200, {
        messaging_product: 'whatsapp',
        contacts: [{ input: payload.to, wa_id: payload.to }],
        messages: [{ id: messageId, message_status: 'accepted' }],
      });
    }

    json(res, 404, {
      error: {
        message: `the mock Graph API only implements POST /{version}/{phone-number-id}/messages, got ${req.method} ${url.pathname}`,
        type: 'MockGraphError',
        code: 100,
      },
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const address = server.address();
      resolve({
        server,
        url: `http://${host}:${address.port}`,
        requests,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

function json(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(text) });
  res.end(text);
}

function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        const error = new Error(`request body is larger than ${limit} bytes`);
        error.status = 413;
        reject(error);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        const error = new Error('request body is not valid JSON');
        error.status = 400;
        reject(error);
      }
    });
    req.on('error', reject);
  });
}
