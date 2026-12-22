// Compiled with `tsc --strict --noEmit` in CI: if index.d.ts drifts from how the library is meant to be used, CI fails.
import { buildConfig, buildMessage, createApp, createFetchHandler, explainError, WhatsAppClient } from 'whatsapp-cloud-api-starter';
import type { OnMessage, OnFlow, Reply } from 'whatsapp-cloud-api-starter';

const onMessage: OnMessage = async (message, { session, download }) => {
  const visits = Number(session.visits ?? 0) + 1;
  session.visits = visits;
  if (message.media) {
    const file = await download();
    return { kind: 'text', text: `${file.size} bytes`, replyTo: message.id };
  }
  if (message.order) return { kind: 'text', text: Object.keys(message.order.totals).join(', ') };
  return undefined;
};

const onFlow: OnFlow = ({ action }) => ({ screen: action === 'INIT' ? 'START' : 'DONE', data: {} });

const menu: Reply = { kind: 'buttons', text: 'Pick one', buttons: [{ id: 'a', title: 'A' }] };
buildMessage('15550100001', menu);

const app = await createApp(buildConfig({ WA_MODE: 'mock' }), { onMessage, onFlow });
const handler = createFetchHandler(app, { basePath: '/api/whatsapp' });
const response: Response = await handler(new Request('https://example.com/api/whatsapp/health'));
void response.status;

const client = new WhatsAppClient({ accessToken: 't', phoneNumberId: '1' });
void client.sendButtons('15550100001', { text: 'x', buttons: [{ id: 'y', title: 'Yes' }] });
const hint: string | undefined = explainError(131047, { lang: 'ar' })?.hint;
void hint;
