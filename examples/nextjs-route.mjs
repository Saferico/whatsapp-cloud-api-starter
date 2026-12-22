/**
 * The whole bot inside a Next.js App Router project, as one route file:
 *
 *   app/api/whatsapp/[...path]/route.js   (copy this file there)
 *
 * Meta's webhook URL is then https://your-site/api/whatsapp/webhook, and the Flows
 * endpoint https://your-site/api/whatsapp/flows. It needs the Node.js runtime (the
 * default), because the signature check and Flows use node:crypto.
 */
import { buildConfig, createApp, createFetchHandler } from 'whatsapp-cloud-api-starter';
// import { onMessage, onFlow } from '../../../../bot.mjs';

export const runtime = 'nodejs';

// One app per server process. buildConfig reads WA_MODE, WA_APP_SECRET and the rest from process.env.
const ready = createApp(buildConfig(process.env), { /* onMessage, onFlow */ }).then((app) =>
  createFetchHandler(app, { basePath: '/api/whatsapp' })
);

async function handle(request) {
  const handler = await ready;
  // Replies go out after Meta gets its 200. Without a waitUntil the handler waits for them.
  return handler(request);
}

export const GET = handle;
export const POST = handle;
