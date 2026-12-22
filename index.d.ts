// Types for whatsapp-cloud-api-starter. Hand-written to match src/; checked in CI with
// `tsc --strict` against typecheck/usage.ts.

export type Mode = 'mock' | 'live';

export interface Config {
  mode: Mode;
  host: string;
  port: number;
  verifyToken: string;
  appSecret: string;
  accessToken: string;
  phoneNumberId: string;
  graphBaseUrl: string;
  graphVersion: string;
  rulesPath: string;
  adminToken: string;
  bodyLimitBytes: number;
  dedupeTtlSeconds: number;
  requestTimeoutMs: number;
  markRead: boolean;
  maxRetries: number;
  handlerPath: string;
  flowPath: string;
  flowPrivateKeyPem: string;
  flowKeyPassphrase: string;
  stateFile: string;
  sessionTtlSeconds: number;
  maxSendsPerSecond: number;
  optOutKeywords: string[];
  optInKeywords: string[];
  optOutReply: string;
  optInReply: string;
  mockStatuses: boolean | null;
  version?: string;
}

export class ConfigError extends Error {}
export function buildConfig(env?: Record<string, string | undefined>, options?: { mode?: Mode }): Config;
export function configFromEnv(options?: { mode?: Mode }): Config;
export function maskSecret(value: string | undefined): string;
export function loadEnvFile(path?: string, env?: Record<string, string | undefined>): Record<string, string | undefined>;

// Messages: one shape per kind, the same in rules, the HTTP API and the client.

export interface Quotable { replyTo?: string }
export interface MediaRef { id?: string; link?: string }
export type TextHeader = string;
export type MediaHeader = { type: 'image' | 'video' | 'document'; id?: string; link?: string; filename?: string };

export interface TextReply extends Quotable { kind: 'text'; text: string; previewUrl?: boolean }
export interface TemplateButton {
  type: 'quick_reply' | 'url' | 'copy_code';
  index?: number;
  payload?: string;
  text?: string;
  code?: string;
}
export interface TemplateReply extends Quotable {
  kind: 'template';
  name: string;
  language?: string;
  bodyParams?: Array<string | number>;
  headerParams?: Array<string | number>;
  headerMedia?: MediaHeader;
  buttons?: TemplateButton[];
}
export interface MediaReply extends Quotable, MediaRef {
  kind: 'image' | 'audio' | 'video' | 'document' | 'sticker';
  caption?: string;
  filename?: string;
}
export interface ButtonsReply extends Quotable {
  kind: 'buttons';
  text: string;
  buttons: Array<{ id: string; title: string }>;
  header?: TextHeader | MediaHeader | { type: 'text'; text: string };
  footer?: string;
}
export interface ListReply extends Quotable {
  kind: 'list';
  text: string;
  button: string;
  sections: Array<{ title?: string; rows: Array<{ id: string; title: string; description?: string }> }>;
  header?: string;
  footer?: string;
}
export interface CtaUrlReply extends Quotable { kind: 'cta_url'; text: string; label: string; url: string; header?: string; footer?: string }
export interface LocationReply extends Quotable { kind: 'location'; latitude: number; longitude: number; name?: string; address?: string }
export interface ReactionReply { kind: 'reaction'; messageId?: string; emoji: string }
export interface FlowReply extends Quotable {
  kind: 'flow';
  text: string;
  label: string;
  flowId?: string;
  flowName?: string;
  flowToken?: string;
  screen?: string;
  data?: Record<string, unknown>;
  mode?: 'draft' | 'published';
  action?: 'navigate' | 'data_exchange';
  header?: string;
  footer?: string;
}
export interface ProductReply extends Quotable { kind: 'product'; catalogId: string; productId: string; text?: string; footer?: string }
export interface ProductListReply extends Quotable {
  kind: 'product_list';
  catalogId: string;
  header: string;
  text: string;
  footer?: string;
  sections: Array<{ title?: string; productIds: string[] }>;
}
export interface CatalogReply extends Quotable { kind: 'catalog'; text: string; thumbnailProductId?: string; footer?: string }
export interface ContactCard {
  name: { formatted_name: string; first_name?: string; last_name?: string; middle_name?: string; suffix?: string; prefix?: string };
  phones?: Array<{ phone?: string; type?: string; wa_id?: string }>;
  emails?: Array<{ email?: string; type?: string }>;
  urls?: Array<{ url?: string; type?: string }>;
  addresses?: Array<{ street?: string; city?: string; state?: string; zip?: string; country?: string; country_code?: string; type?: string }>;
  org?: { company?: string; department?: string; title?: string };
  birthday?: string;
}
export interface ContactsReply extends Quotable { kind: 'contacts'; contacts: ContactCard[] }

export type Reply =
  | TextReply | TemplateReply | MediaReply | ButtonsReply | ListReply | CtaUrlReply | LocationReply
  | ReactionReply | FlowReply | ProductReply | ProductListReply | CatalogReply | ContactsReply;

/** The Cloud API JSON for a reply, after every Meta limit was checked. */
export type GraphPayload = Record<string, unknown> & { messaging_product: 'whatsapp'; to: string; type: string };

export class ValidationError extends Error { status: 400 }
export function buildMessage(to: string, reply: Reply): GraphPayload;
export function summarize(reply: Reply): string;
export const LIMITS: Readonly<Record<string, number>>;
export const REPLY_KINDS: readonly string[];

// Inbound

export interface InboundMedia { kind: 'image' | 'audio' | 'video' | 'document' | 'sticker'; id: string; mimeType: string; sha256: string; caption: string; filename: string; voice: boolean }
export interface InboundOrder {
  catalogId: string;
  text: string;
  items: Array<{ productId: string; quantity: number; price: number; currency: string }>;
  totals: Record<string, number>;
}
export interface InboundMessage {
  id: string;
  from: string;
  timestamp: number;
  type: string;
  text: string;
  replyId: string;
  media: InboundMedia | null;
  location: { latitude: number; longitude: number; name: string; address: string } | null;
  flow: { name: string; response: Record<string, unknown> | null; flowToken: string } | null;
  order: InboundOrder | null;
  contacts: ContactCard[] | null;
  replyTo: string;
  errors: unknown[];
  name: string;
  phoneNumberId: string;
  raw: unknown;
}
export interface InboundStatus { id: string; status: string; recipient: string; timestamp: number; error: { code?: number; title?: string } | null; raw: unknown }

export function parseWebhook(payload: unknown): { messages: InboundMessage[]; statuses: InboundStatus[] };
export function verifySignature(rawBody: Uint8Array | string, header: string | string[] | undefined, appSecret: string): { ok: boolean; reason: string };
export function signBody(rawBody: Uint8Array | string, appSecret: string): string;
export function checkHandshake(query: URLSearchParams, verifyToken: string): { ok: boolean; status: number; reason?: string; body?: string };

// Errors

export interface ExplainedError { code: number; title: string; hint: string; retry: boolean }
export function explainError(code: number | string | null | undefined, options?: { lang?: 'en' | 'ar' }): ExplainedError | null;
export const ERROR_CODES: Readonly<Record<number, { title: string; en: string; ar: string; retry: boolean }>>;

export class GraphError extends Error {
  status: number;
  code: number | null;
  subcode: number | null;
  fbtraceId: string | null;
  body: unknown;
  /** What Meta's code means and what to do, when the code is a known one. */
  hint: string;
  title: string;
}

// The client

export interface SendResult { messageId: string; status: number; body: unknown }
export interface ClientOptions {
  accessToken: string;
  phoneNumberId: string;
  graphBaseUrl?: string;
  graphVersion?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxRetries?: number;
  retryBaseMs?: number;
  maxDownloadBytes?: number;
  maxPerSecond?: number;
}
export const DEFAULT_GRAPH_VERSION: string;
export const MEDIA_RULES: Readonly<Record<string, { max: number; types: string[] }>>;
export function mediaKindOf(mimeType: string): MediaReply['kind'] | null;

type Without<T, K extends string> = Omit<T, 'kind' | K>;

export class WhatsAppClient {
  constructor(options: ClientOptions);
  readonly messagesUrl: string;
  send(to: string, reply: Reply): Promise<SendResult>;
  sendText(to: string, text: string, options?: { previewUrl?: boolean; replyTo?: string }): Promise<SendResult>;
  sendTemplate(to: string, options: Without<TemplateReply, never>): Promise<SendResult>;
  sendMedia(to: string, kind: MediaReply['kind'], options: Without<MediaReply, never>): Promise<SendResult>;
  sendImage(to: string, options: Without<MediaReply, never>): Promise<SendResult>;
  sendDocument(to: string, options: Without<MediaReply, never>): Promise<SendResult>;
  sendButtons(to: string, options: Without<ButtonsReply, never>): Promise<SendResult>;
  sendList(to: string, options: Without<ListReply, never>): Promise<SendResult>;
  sendCtaUrl(to: string, options: Without<CtaUrlReply, never>): Promise<SendResult>;
  sendLocation(to: string, options: Without<LocationReply, never>): Promise<SendResult>;
  react(to: string, messageId: string, emoji: string): Promise<SendResult>;
  markRead(messageId: string, options?: { typing?: boolean }): Promise<SendResult>;
  uploadMedia(data: Uint8Array, options: { mimeType: string; filename?: string }): Promise<{ id: string; kind: MediaReply['kind'] }>;
  getMedia(mediaId: string): Promise<{ id: string; url: string; mimeType: string; sha256: string; fileSize: number }>;
  downloadMedia(mediaId: string, options?: { maxBytes?: number }): Promise<{ buffer: Uint8Array; mimeType: string; sha256: string; size: number }>;
  deleteMedia(mediaId: string): Promise<boolean>;
  uploadFlowPublicKey(publicKeyPem: string): Promise<boolean>;
  getFlowPublicKey(): Promise<{ publicKey: string; status: string }>;
}

// Rules

export interface Rule { name: string; description: string; enabled: boolean; match: Record<string, unknown>; reply: Record<string, unknown> }
export class RulesError extends Error {}
export function validateRules(doc: unknown): Rule[];
export function matchRule(rules: Rule[], message: Partial<InboundMessage>): Rule | null;
export function buildReply(rule: Rule, message: Partial<InboundMessage>): Record<string, unknown>;
export function sendable(reply: Record<string, unknown>, message: Partial<InboundMessage>): Reply;

// Your code

export interface MessageContext {
  client: WhatsAppClient;
  config: Config;
  log: (event: Record<string, unknown>) => unknown;
  /** This customer's session: change it in place and it is kept until WA_SESSION_TTL after their last message. */
  session: Record<string, unknown>;
  endSession: () => void;
  optedOut: boolean;
  download: () => Promise<{ buffer: Uint8Array; mimeType: string; sha256: string; size: number }>;
  reply: (reply: Reply) => Promise<SendResult>;
}
/** Return replies to send, null or false to send nothing, or undefined to let the rules answer. */
export type OnMessage = (message: InboundMessage, context: MessageContext) => Promise<Reply | Reply[] | null | false | undefined> | Reply | Reply[] | null | false | undefined;

export interface FlowRequest { version: string; action: 'INIT' | 'BACK' | 'data_exchange'; screen: string; data: Record<string, unknown>; flowToken: string }
export type OnFlow = (request: FlowRequest) => Promise<{ screen: string; data: Record<string, unknown> }> | { screen: string; data: Record<string, unknown> };

export class FlowError extends Error { status: number; body: unknown }
export class FlowTokenError extends FlowError { constructor(message?: string) }
export function generateFlowKeys(options?: { passphrase?: string }): { publicKey: string; privateKey: string };
export function decryptRequest(body: unknown, privateKey: unknown): { request: Record<string, unknown>; aesKey: Uint8Array; iv: Uint8Array };
export function encryptResponse(response: unknown, aesKey: Uint8Array, iv: Uint8Array): string;

// The app

export interface MessageStatus {
  id: string;
  to: string;
  kind: string;
  status: 'accepted' | 'sent' | 'delivered' | 'read' | 'played' | 'failed';
  at: string;
  history: Array<{ status: string; at: string }>;
  error?: { code: number | null; title: string; hint: string };
}
export interface Store {
  seen: Map<string, number>;
  windows: Map<string, number>;
  optOuts: Map<string, { at: string; keyword: string }>;
  statuses: Map<string, MessageStatus>;
  sessions: Map<string, { data: Record<string, unknown>; updatedAt: number }>;
  flush(): void;
  touch(): void;
}
export function createStore(options?: { path?: string; saveDelayMs?: number; sessionTtlMs?: number }): Store;

export interface App {
  config: Config;
  rules: Rule[];
  client: WhatsAppClient;
  store: Store;
  /** A node:http style handler, for Express (mounted before any body parser), Fastify with a raw body, or your own server. */
  handle: (req: unknown, res: unknown) => Promise<void>;
  /** Resolves once every webhook received so far has been answered. */
  idle(): Promise<void>;
  start(): Promise<App>;
  stop(): Promise<void>;
  readonly url: string;
}
export function createApp(config: Config, options?: { fetchImpl?: typeof fetch; onMessage?: OnMessage | null; onFlow?: OnFlow | null }): Promise<App>;

export function createFetchHandler(app: App, options?: { basePath?: string }): (request: Request, context?: { waitUntil?: (promise: Promise<unknown>) => void; remoteAddress?: string }) => Promise<Response>;

export function startMockGraph(options?: { port?: number; host?: string; latencyMs?: number }): Promise<{ url: string; requests: unknown[]; close(): Promise<void> }>;
