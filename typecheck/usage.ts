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

// 1.5: business hours, handoff, broadcasts, forwarding
import { isOpen, nextOpening, parseBusinessHours, planBroadcast, createForwarder } from 'whatsapp-cloud-api-starter';
import type { BroadcastPlan, Handoff } from 'whatsapp-cloud-api-starter';

const hours = parseBusinessHours({ timezone: 'Africa/Cairo', week: { sat: '10:00-22:00' } });
const openNow: boolean = isOpen(hours, new Date());
const when: string | undefined = nextOpening(hours)?.ar;
void openNow; void when;

const askWhere: Reply = { kind: 'location_request', text: 'Where should we deliver?' };
buildMessage('15550100001', askWhere);

const handOver: OnMessage = (message, { handoff, isOpen: open }) => {
  if (!open && message.text?.includes('human')) handoff('asked for a person after hours');
  return undefined;
};
void handOver;

const plan: BroadcastPlan = planBroadcast({ template: { name: 'order_update', bodyParams: ['{{name}}'] }, csv: 'to,name\n15550100001,Nour' });
void plan.skipped.optedOut.length;
const taken: Handoff = app.handoff('15550100001', 'vip');
void taken.since; void app.resume('15550100001');
const forwarder = createForwarder({ url: 'https://example.com/hook', secret: 's' });
void forwarder.emit('message', { id: 'x' });

// 1.6: several numbers, contacts and tags, audiences, reloading rules
const tagging: OnMessage = (message, { tag, number, contact, client: numberClient }) => {
  if (contact.messages === 1) tag('new');
  void number; void numberClient.phoneNumberId;
  return message.text === 'price' ? { kind: 'text', text: 'From 9,500 EGP.' } : undefined;
};
void tagging;
const toVips = planBroadcast({ template: { name: 'order_update' }, audience: { tag: ['vip'], activeWithinDays: 30 }, from: '100000000000002' });
void toVips;
const reloaded = app.reloadRules('deploy');
if (!reloaded.ok) void reloaded.error;
const numbers: string[] = app.numbers;
void numbers; void app.clientFor(numbers[0]);
