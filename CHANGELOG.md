# Changelog

Every version below is on `main`, with the tests that cover it. The README's version badge points at the tag.

## 1.6

For a small team running more than one line: several numbers, who the customers are, a page to answer from, and a
real HTTPS deployment.

- **Several numbers:** `WA_PHONE_NUMBER_IDS` adds the other numbers of the business account. Each customer is
  answered from the number they wrote to, the 24-hour window is kept per number, `from` picks the number for API sends
  and broadcasts, and `"business_number"` keeps a rule to one number. `ctx.number` and `ctx.client` follow the message.
- **Contacts and tags:** every customer is kept with name, first and last message, number and message count.
  `"tag"` on rules, `ctx.tag()` / `ctx.untag()`, `GET /api/contacts` with tag, search and recency filters, CSV export
  with formula cells written as text, `POST /api/contacts/:number/tags`, and broadcasts to an `audience` by tag.
- **Team inbox:** `/inbox`, a page with no data of its own behind a strict Content-Security-Policy: waiting chats with
  unread counts, the conversation, reply, tags, take a chat and give it back to the bot.
- **Reloading rules:** `POST /api/rules/reload`, `SIGHUP`, and in mock mode saving the file. A bad file is refused and
  the rules in use stay.
- **docker compose with HTTPS:** the app behind Caddy with automatic certificates and the state on a volume; CI
  validates the compose file and the Caddyfile. The image makes `/app/data` writable for the `node` user.
- The shipped rules tag `lead` and `customer`.
- 17 shipped rules, 147 tests, still zero dependencies.

## 1.5

The day-to-day work of a shop on WhatsApp: hours, people, lists and the systems around the bot.

- **Business hours:** a `business_hours` block in the rules file (time zone, ranges per day, days off), `"hours":
  "open"` or `"closed"` on any rule, and `{{opens_next}}` / `{{opens_next_ar}}` for "we open today at 10:00". The new
  `human-handoff-closed` rule answers after hours with the time the team is back. `ctx.isOpen` and `/health` say the same.
- **Handing a chat to a person:** `"handoff": true` on a rule or `ctx.handoff()` in code. The bot goes quiet for that
  customer, keeps their messages, and the team uses `GET /api/conversations`, `POST /api/conversations/:number/reply`,
  `/resume` and `/handoff`; `WA_HANDOFF_TTL` gives the chat back if nobody answers. The inspector has a bar for it.
- **Broadcasts:** `POST /api/broadcasts` and `npm run broadcast` send an approved template to a CSV or JSON list with
  per-row values, skipping bad numbers, repeats, opted-out customers and rows with a missing value, with a dry run,
  pacing, cancel, and delivery totals and Meta's reasons per broadcast.
- **Event forwarding:** `WA_FORWARD_URL` and `WA_FORWARD_SECRET` post every message, status, handoff, opt-out and
  broadcast as signed JSON, after the replies, with a timeout and one retry.
- **Metrics:** `GET /metrics` in Prometheus format.
- **Location requests:** `kind: "location_request"` and the shipped `share-location` and `location-received` rules.
- Rule matching looks at business hours last and reuses one date formatter per time zone.
- 17 shipped rules, 137 tests, still zero dependencies.

## 1.4

What a bot needs once real customers write to it, and a way to use it inside a server you already run. Still no install step.

- **Meta's error codes, explained:** about 50 codes with what went wrong and what to do, in English and Arabic
  (`explainError`). `GraphError` carries `hint` and `title`, the send APIs answer with the hint, and a failed delivery's
  log line says why.
- **Delivery status:** every sent message is recorded, Meta's `sent` / `delivered` / `read` / `failed` webhooks update it
  (never backwards, `failed` sticks), and `GET /api/messages/:id` answers where it stands. In mock mode the statuses
  arrive by themselves, `POST /mock/status` plays any status or failure, and the inspector shows the ticks.
- **State that survives a restart:** `WA_STATE_FILE` keeps the dedupe memory, 24-hour windows, opt-outs, sessions and
  delivery status in one JSON file, written atomically with owner-only permissions. A broken file stops start-up with
  its path instead of silently starting empty.
- **STOP and START:** opt-out keywords in English and Arabic (`WA_OPT_OUT_KEYWORDS`, `WA_OPT_IN_KEYWORDS`) are answered
  before your code and the rules; templates to an opted-out number are refused with `409`.
- **Sessions:** `ctx.session` and `ctx.endSession()` in `onMessage`, expiring after `WA_SESSION_TTL`.
- **Pacing and retries:** `WA_MAX_SENDS_PER_SECOND` (20 in live mode) spaces outgoing calls; codes 2 and 131016 are
  now retried as temporary.
- **A library:** `import { createApp } from 'whatsapp-cloud-api-starter'`, `app.handle` for Express and `node:http`,
  `createFetchHandler` for Fetch-API routes such as Next.js, and hand-written TypeScript types in `index.d.ts` that CI
  compiles against `typecheck/usage.ts`. Examples for Express and Next.js.
- The mock's own webhooks (inbound, statuses, Flows) are delivered in process, signed, through the same handler Meta
  calls, instead of over a second HTTP connection.
- 14 shipped rules, 119 tests, still zero dependencies.

## 1.3

The rest of the gap to whatsapp-api-js: Flows, commerce and contact cards, still with no install step.

- **WhatsApp Flows:** send a Flow (`kind: "flow"`, by `flowId` or `flowName`, with a flow token and the first
  screen's data), and receive the finished form as `message.flow` with `response` parsed and `flowToken` pulled out.
  Rules match a finished flow with `"type": ["flow"]`.
- **The Flows data endpoint** at `POST /flows` (`WA_FLOW_PATH`): the signature is checked with the app secret (`432`
  when it is wrong), the AES key is unwrapped with RSA-OAEP-SHA256, the request is decrypted with AES-128-GCM, and the
  answer is encrypted back with the flipped IV, as Meta's guide describes. A body that does not decrypt is `421`, so
  Meta re-fetches the key; throwing `FlowTokenError` from your code is `427`. Health checks and error notifications
  are answered for you. Your `onFlow({ action, screen, data, flowToken })`, exported from the `WA_HANDLER` module,
  returns the next screen; `examples/handler.mjs` books a showroom visit across two screens and ends the flow.
- **`npm run flow-keys`** makes the 2048-bit RSA key pair Meta requires (optionally with a passphrase) and, with
  `--upload`, uploads the public key for your number. `client.uploadFlowPublicKey()` and `getFlowPublicKey()`.
- **`POST /mock/flow`** plays Meta's part in mock mode: it encrypts and signs a request with a throwaway key, calls the
  app's own endpoint and decrypts the answer, so a Flow's back end can be built with no Meta app.
- **Commerce:** single product, product list (up to 30 products in up to 10 sections, header required) and catalog
  messages. An order from the catalog arrives as `message.order` with its items and a total per currency, and the new
  `order-received` rule confirms it with `{{order_items}}` and `{{order_total}}`.
- **Contact cards:** send them (`name.formatted_name` required, `wa_id`, email and birthday checked) and read the ones
  customers send. The new `shop-contact` rule sends the shop's card.
- **Templates:** an image, video or document header, and values for quick-reply, dynamic URL and copy-code buttons
  (coupon up to 20 characters).
- 14 shipped rules, 105 tests, still zero dependencies.

## 1.2

The gap to the bigger libraries, closed without adding an install step.

- **Media both ways:** send an image, audio, video, document or sticker by https link or uploaded id.
  `client.uploadMedia()` checks Meta's accepted types and size limits before uploading. Inbound media is parsed into
  `message.media`, and `client.downloadMedia()` fetches it with three checks: the access token only goes to Meta's own
  hosts, the size is capped, and the bytes must match the sha256 Meta reported. `getMedia()` and `deleteMedia()` too.
- **Interactive messages:** reply buttons (up to 3), list messages (up to 10 rows), CTA URL buttons, location pins,
  reactions, and replies that quote the customer's message. Inbound button taps, list picks and template quick replies
  arrive as `message.replyId`.
- **`src/messages.js`:** one builder per kind, each enforcing Meta's documented limits, shared by the client, the
  HTTP API and the rules file, so a 21-character button title fails before it is sent, and in the rules file at
  start-up.
- **Rules:** any message kind as a reply, `id_any` to answer a tapped button or list row by id in every language,
  `"quote": true`, and the `{{reply_id}}` placeholder. The shipped file has 11 rules, with a button menu, a list
  catalogue, a link button and a map pin.
- **Your own code:** `WA_HANDLER` points at a module whose `onMessage(message, ctx)` runs before the rules and returns
  replies, nothing, or lets the rules answer. If it throws, the rules answer. `examples/handler.mjs` downloads a
  customer's photo, reacts to it and quotes it.
- **`POST /api/messages`** sends any kind. When the app knows a customer's 24-hour window has closed it answers `409`
  and asks for a template, instead of letting Meta refuse the send.
- **Retries:** a send Meta throttles (`429`, codes 4, 80007, 130429) is retried after `Retry-After`, up to
  `WA_MAX_RETRIES` (2 by default). Other errors are not retried, because the message may already be out.
- **Mock Graph API:** media upload (multipart), lookup, the authenticated download and delete, read receipts answered
  the way Meta answers them, and Meta's error for an unknown media id.
- **Inspector:** buttons and list rows in a reply are clickable and go back in as the customer's tap; a chip sends a
  photo in as a customer.
- **Docker:** a `Dockerfile` with no install step, running as the `node` user with a health check. CI builds it.
- 88 tests, still zero dependencies.

## 1.1

Fixes found in a review of 1.0, each with a test in `test/hardening.test.js`.

- **Graph API version:** the default moves from `v21.0`, which Meta stops serving on 21 January 2027, to `v26.0`.
  `WA_GRAPH_VERSION` is now checked for the `vNN.N` shape.
- **The send API was open by default:** with no `ADMIN_TOKEN`, anyone who reached the port could send from the
  business number. Live mode now refuses `/api/send` and `/api/send-template` until `ADMIN_TOKEN` is set; mock mode
  without a token only accepts calls from the same machine. The token is compared in constant time.
- **Mock mode used real secrets:** `.env.example` said `npm run mock` ignores the live values, but a real access token
  and app secret in `.env` were used in mock mode, and `/mock/inbound` would sign with the real app secret. Mock mode
  now always uses the mock values.
- **Webhook timing:** the webhook now answers Meta with `200` before it sends the reply, so a slow Graph API no longer
  makes Meta retry. Replies go out in arrival order.
- **Other numbers on the same account:** a message sent to a different phone number on the same WhatsApp Business
  Account is logged and not answered from this number.
- **Secrets in the console:** `maskSecret` showed 8 of 9 characters of a 9-character secret. Short secrets are now fully
  masked and long ones show only the last 4 characters.
- **Input checks before anything is sent:** text over 4,096 characters, template names that are not lowercase
  `a-z0-9_`, malformed language codes, template parameters that are not an array of strings, and non-object bodies are
  refused with `400` and a reason. Meta's own refusals come back as `502`.
- **Signature header:** a doubled or malformed `X-Hub-Signature-256` is refused before the HMAC runs; uppercase hex is
  accepted.
- **Smaller fixes:** the handshake no longer echoes a challenge that contains markup; a `Content-Length` over the limit
  is refused before the body is read; `nosniff` on every response; the inspector page escapes the values it embeds; a
  Graph timeout says "timed out after N ms"; live mode refuses a plain-http `WA_GRAPH_BASE_URL` and a display number in
  `WA_PHONE_NUMBER_ID`; regex rules are compiled once; the dedupe memory is capped and swept in arrival order; the
  `.env` reader understands `export` and inline comments.
- **New:** `WA_MARK_READ=true` marks each inbound message as read and shows the typing indicator while the reply goes
  out, and `client.markRead(id, { typing: true })` does the same from code.
- **CI never ran:** a `run:` line in `.github/workflows/ci.yml` held `": "` unquoted, so GitHub rejected the whole
  workflow file and every push showed a failed run with no jobs. Fixed, and CI now runs on Node 20, 22 and 24.
- 66 tests, still zero dependencies.

## 1.0

- Webhook: the `GET` verify-token handshake, and `POST` with `X-Hub-Signature-256` checked against the raw body in
  constant time, before the body is parsed. A 1 MB body cap.
- Sending: free-form text and template messages, from `POST /api/send`, `POST /api/send-template`, `npm run send` and
  `npm run send-template`. `ADMIN_TOKEN` locks the two endpoints when it is set.
- Rules: 7 rules in `config/rules.json`, validated at start-up with a named error for every mistake, first match wins,
  text or template replies, `{{placeholder}}` rendering.
- A local mock of the Graph API, so the whole loop runs with no Meta app, no token and no phone number.
- An inspector page that reads the app's own event log, in mock mode only.
- Retry-safe: a message id is answered once and remembered for ten minutes.
- 50 tests, zero runtime dependencies, README in seven languages.
