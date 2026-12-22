/**
 * Runs the app's request handler without a listening server: for the Fetch API
 * (Next.js route handlers, Bun, Deno, any (Request) => Response runtime), and for the
 * app's own in-process calls in mock mode. The handler reads the raw bytes, so the
 * signature check works the same as behind node:http.
 */
import { Readable } from 'node:stream';

/** Calls a node:http style listener with an in-memory request and collects the response. */
export async function runListener(listener, { method = 'GET', url = '/', headers = {}, body = Buffer.alloc(0), remoteAddress = '127.0.0.1' } = {}) {
  const bytes = Buffer.isBuffer(body) ? body : Buffer.from(body);
  const req = Readable.from(bytes.length ? [bytes] : []);
  req.method = method;
  req.url = url;
  req.headers = Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]));
  if (bytes.length && req.headers['content-length'] === undefined) req.headers['content-length'] = String(bytes.length);
  req.socket = { remoteAddress };

  const result = { status: 200, headers: {}, body: Buffer.alloc(0) };
  const chunks = [];
  const res = {
    headersSent: false,
    writeHead(status, head = {}) {
      result.status = status;
      Object.assign(result.headers, head);
      this.headersSent = true;
      return this;
    },
    setHeader(name, value) {
      result.headers[name] = value;
    },
    write(chunk) {
      chunks.push(Buffer.from(chunk));
      return true;
    },
    end(chunk) {
      if (chunk !== undefined) chunks.push(Buffer.from(chunk));
      this.headersSent = true;
    },
  };
  await listener(req, res);
  result.body = Buffer.concat(chunks);
  return result;
}

/**
 * A (Request, context?) => Response handler for the app. In live mode, replies to a
 * webhook are sent after Meta gets its 200; on a platform that stops work once the
 * response is out, pass its waitUntil (Vercel, Cloudflare and Deno Deploy all have one)
 * as context.waitUntil, or the handler waits for the replies before it answers.
 */
export function createFetchHandler(app, { basePath = '' } = {}) {
  const prefix = basePath.replace(/\/+$/, '');
  return async function handle(request, context = {}) {
    const url = new URL(request.url);
    const path = prefix && url.pathname.startsWith(prefix) ? url.pathname.slice(prefix.length) || '/' : url.pathname;
    const body = request.method === 'GET' || request.method === 'HEAD' ? Buffer.alloc(0) : Buffer.from(await request.arrayBuffer());
    const result = await runListener(app.handle, {
      method: request.method,
      url: `${path}${url.search}`,
      headers: { ...Object.fromEntries(request.headers), host: url.host },
      body,
      remoteAddress: context.remoteAddress ?? '',
    });
    const pending = app.idle();
    if (typeof context.waitUntil === 'function') context.waitUntil(pending);
    else await pending;
    return new Response(result.status === 204 ? null : result.body, { status: result.status, headers: result.headers });
  };
}
