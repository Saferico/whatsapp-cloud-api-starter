import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';

/**
 * A local stand-in for graph.facebook.com, so the whole send path runs without
 * a Meta app, a token or a phone number. It answers the same shapes Meta does
 * for messages and media, and keeps every request it received for the inspector
 * and the tests.
 */

const MESSAGE_TYPES = new Set(['text', 'template', 'image', 'audio', 'video', 'document', 'sticker', 'interactive', 'location', 'reaction', 'contacts']);

// A 1x1 PNG, a tiny OGG header and a few bytes of PDF: enough for a download to be real bytes.
const SAMPLES = {
  image: { mimeType: 'image/png', bytes: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') },
  audio: { mimeType: 'audio/ogg', bytes: Buffer.from('OggS\0mock voice note', 'binary') },
  video: { mimeType: 'video/mp4', bytes: Buffer.from('\0\0\0\x18ftypmp42mock video', 'binary') },
  document: { mimeType: 'application/pdf', bytes: Buffer.from('%PDF-1.4\n% mock document\n%%EOF\n') },
  sticker: { mimeType: 'image/webp', bytes: Buffer.from('RIFF\x10\0\0\0WEBPmock', 'binary') },
};

const graphError = (message, code = 100, type = 'OAuthException') => ({ error: { message, type, code, fbtrace_id: 'mock' } });

export function startMockGraph({ port = 0, host = '127.0.0.1', latencyMs = 0, maxBodyBytes = 1024 * 1024, maxUploadBytes = 110 * 1024 * 1024 } = {}) {
  const requests = [];
  const media = new Map();
  const flowPublicKeys = new Map();
  let counter = 0;
  let origin = '';

  function storeMedia(bytes, mimeType, filename = '') {
    const id = String(4000000000000000 + media.size + 1);
    media.set(id, { id, bytes, mimeType, filename, sha256: createHash('sha256').update(bytes).digest('hex'), token: randomBytes(8).toString('hex') });
    return media.get(id);
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`);
    const authorized = Boolean(req.headers.authorization?.startsWith('Bearer '));

    if (req.method === 'GET' && url.pathname === '/_requests') {
      return json(res, 200, { count: requests.length, requests });
    }

    // The download URL Meta hands out: it needs the bearer token, like the real one.
    const download = url.pathname.match(/^\/_media\/(\d+)$/);
    if (req.method === 'GET' && download) {
      const item = media.get(download[1]);
      if (!authorized) return json(res, 401, graphError('Invalid OAuth access token.', 190));
      if (!item || url.searchParams.get('t') !== item.token) return json(res, 404, graphError('media not found'));
      res.writeHead(200, { 'Content-Type': item.mimeType, 'Content-Length': item.bytes.length });
      return res.end(item.bytes);
    }

    if (latencyMs) await new Promise((resolve) => setTimeout(resolve, latencyMs));

    const encryption = url.pathname.match(/^\/(v\d+\.\d+)\/(\d+)\/whatsapp_business_encryption$/);
    if (encryption) {
      if (!authorized) return json(res, 401, graphError('Invalid OAuth access token.', 190));
      if (req.method === 'POST') {
        const form = new URLSearchParams((await readRaw(req, maxBodyBytes)).toString('utf8'));
        const key = form.get('business_public_key') ?? '';
        if (!key.includes('-----BEGIN PUBLIC KEY-----')) return json(res, 400, graphError('(#100) business_public_key is not a PEM public key', 100));
        flowPublicKeys.set(encryption[2], key);
        requests.push({ at: new Date().toISOString(), kind: 'flow-key', status: 200 });
        return json(res, 200, { success: true });
      }
      const key = flowPublicKeys.get(encryption[2]);
      return json(res, 200, { data: key ? [{ business_public_key: key, business_public_key_signature_status: 'VALID' }] : [] });
    }

    const upload = url.pathname.match(/^\/(v\d+\.\d+)\/(\d+)\/media$/);
    if (req.method === 'POST' && upload) {
      if (!authorized) return json(res, 401, graphError('Invalid OAuth access token.', 190));
      let raw;
      try {
        raw = await readRaw(req, maxUploadBytes);
      } catch (error) {
        return json(res, error.status ?? 400, graphError(error.message));
      }
      const form = parseMultipart(raw, req.headers['content-type'] ?? '');
      if (!form || form.fields.messaging_product !== 'whatsapp' || !form.file || !form.fields.type) {
        requests.push({ at: new Date().toISOString(), kind: 'upload', status: 400 });
        return json(res, 400, graphError('upload needs messaging_product=whatsapp, type and file', 100));
      }
      const item = storeMedia(form.file.bytes, form.fields.type, form.file.filename);
      requests.push({ at: new Date().toISOString(), kind: 'upload', status: 200, mediaId: item.id, mimeType: item.mimeType, size: item.bytes.length });
      return json(res, 200, { id: item.id });
    }

    const mediaRoute = url.pathname.match(/^\/(v\d+\.\d+)\/(\d{6,})$/);
    if (mediaRoute && (req.method === 'GET' || req.method === 'DELETE')) {
      if (!authorized) return json(res, 401, graphError('Invalid OAuth access token.', 190));
      const item = media.get(mediaRoute[2]);
      if (!item) return json(res, 404, graphError(`Unsupported get request. Object with ID '${mediaRoute[2]}' does not exist`, 100));
      if (req.method === 'DELETE') {
        media.delete(item.id);
        return json(res, 200, { success: true });
      }
      return json(res, 200, {
        messaging_product: 'whatsapp',
        url: `${origin}/_media/${item.id}?t=${item.token}`,
        mime_type: item.mimeType,
        sha256: item.sha256,
        file_size: String(item.bytes.length),
        id: item.id,
      });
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

      if (!authorized) {
        requests.push({ ...record, status: 401 });
        return json(res, 401, graphError('Invalid OAuth access token.', 190));
      }

      if (payload?.messaging_product !== 'whatsapp') {
        requests.push({ ...record, status: 400 });
        return json(res, 400, graphError('(#100) The parameter messaging_product is required.', 100));
      }

      // Read receipts and the typing indicator answer { success: true }, not a message id.
      if (payload.status === 'read') {
        requests.push({ ...record, status: 200 });
        return json(res, 200, { success: true });
      }

      if (!MESSAGE_TYPES.has(payload.type) || !payload[payload.type]) {
        requests.push({ ...record, status: 400 });
        return json(res, 400, graphError(`(#100) Param ${payload.type ?? 'type'} is not valid`, 100));
      }
      const mediaRef = payload[payload.type]?.id;
      if (['image', 'audio', 'video', 'document', 'sticker'].includes(payload.type) && mediaRef && !media.has(String(mediaRef))) {
        requests.push({ ...record, status: 400 });
        return json(res, 400, graphError('(#131053) Media upload error: the media id does not exist', 131053));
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
        message: `the mock Graph API does not implement ${req.method} ${url.pathname}`,
        type: 'MockGraphError',
        code: 100,
      },
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const address = server.address();
      origin = `http://${host}:${address.port}`;
      resolve({
        server,
        url: origin,
        requests,
        media,
        /** Puts a sample file in the mock's store, as if a customer had sent it. */
        seedMedia(kind = 'image') {
          const sample = SAMPLES[kind] ?? SAMPLES.document;
          return storeMedia(sample.bytes, sample.mimeType);
        },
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

function readRaw(req, limit) {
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
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req, limit) {
  const raw = (await readRaw(req, limit)).toString('utf8');
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    const error = new Error('request body is not valid JSON');
    error.status = 400;
    throw error;
  }
}

/** Just enough multipart/form-data parsing for the upload route: text fields and one file. */
export function parseMultipart(raw, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  if (!match) return null;
  const boundary = Buffer.from(`--${match[1] ?? match[2]}`);
  const fields = {};
  let file = null;
  let start = raw.indexOf(boundary);
  while (start !== -1) {
    const next = raw.indexOf(boundary, start + boundary.length);
    if (next === -1) break;
    const part = raw.subarray(start + boundary.length + 2, next - 2);
    const split = part.indexOf('\r\n\r\n');
    if (split !== -1) {
      const head = part.subarray(0, split).toString('utf8');
      const body = part.subarray(split + 4);
      const name = /name="([^"]*)"/i.exec(head)?.[1];
      const filename = /filename="([^"]*)"/i.exec(head)?.[1];
      if (filename !== undefined) file = { name, filename, bytes: Buffer.from(body), type: /content-type:\s*([^\r\n]+)/i.exec(head)?.[1] ?? '' };
      else if (name) fields[name] = body.toString('utf8');
    }
    start = next;
  }
  return { fields, file };
}
