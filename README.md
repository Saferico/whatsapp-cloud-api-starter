# WhatsApp Cloud API starter

**English** · [العربية](README.ar.md) · [中文](README.zh-CN.md) · [Español](README.es.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Português (BR)](README.pt-BR.md)

**A WhatsApp Cloud API bot you can watch working in one minute: webhook, signature check, text, templates, media, buttons and lists, WhatsApp Flows with the encrypted endpoint, products and orders, rules in a JSON file, and your own code when the rules are not enough.**

[![version](https://img.shields.io/badge/version-1.6.0-2ea44f)](https://github.com/Saferico/whatsapp-cloud-api-starter/releases/tag/v1.6.0)
![license](https://img.shields.io/badge/license-MIT-2ea44f)
![node](https://img.shields.io/badge/node-%E2%89%A520-339933)
![tests](https://img.shields.io/badge/tests-147%20passing-2ea44f)
![dependencies](https://img.shields.io/badge/runtime%20dependencies-0-2ea44f)
![rules](https://img.shields.io/badge/rules-17-2ea44f)

![The inspector: three messages typed in, each one arriving as a signed webhook, matching a rule, and the reply appearing as the body the Graph call received](docs/hero.gif)

[▶ demo.mp4](docs/demo.mp4) · 23.0 s · 1280x800 · H.264 · no audio
[⚖ Comparison with the alternatives](docs/COMPARISON.md)

*Recorded from the app actually running: `npm run mock`, then messages typed into the inspector. The two terminal panels in the video are the real output of `npm run mock` and `npm test`.*

## Why this exists

The Cloud API documentation is complete, and the first hour with it still goes the same way for most people: you need a public HTTPS URL before you can even see the webhook handshake, the signature check is easy to write in a way that silently never matches, and the difference between a text message and a template only becomes real when Meta rejects your first send outside the 24-hour window.

This starter puts those four things in one process you can read end to end: the handshake, the signature check over the raw bytes, a send call, and one template. It also runs with no Meta app at all, against a local mock of the Graph API, so you can watch the whole loop before you create an app, a business portfolio or a phone number.

## Install

```bash
git clone https://github.com/Saferico/whatsapp-cloud-api-starter.git && cd whatsapp-cloud-api-starter && npm run mock
```

Open <http://127.0.0.1:3000> and type a message. Node 20 or newer, no `npm install` step, no dependency to download: the server, the signature check, the rule engine and the tests use only Node's standard library.

## What it looks like

| Screenshot | What it shows |
| --- | --- |
| <img src="docs/screenshot-inspector.png" width="460" alt="The inspector with a conversation and the event log beside it"> | **The inspector.** `npm run mock`, then type as the customer. Each message arrives as a signed webhook, the rule that matched is named on the line, and the reply shown in the chat is the body the Graph call actually received. The last line is a real unsigned webhook, refused by the signature check. |
| <img src="docs/screenshot-template.png" width="300" alt="The event log at the template send, with its JSON payload"> | **A template, end to end.** "order status" matches the template rule, and the payload the app posted is `order_update` in `en_US` with its three body parameters filled from the message and the rule. |
| <img src="docs/screenshot-tests.png" width="460" alt="The end of the test run: 147 passing"> | **The tests.** `npm test`: 147 tests over the handshake, the signature, the parser, the rules, every message builder against Meta's limits, media upload and download, retries, the mock, and the full webhook-to-reply path. This is the end of a real run. |
| <img src="docs/screenshot-send.png" width="420" alt="A terminal showing npm run send and the exact Graph payload"> | **The send call.** `npm run send` in mock mode prints the exact request the app would post to Meta, then the id the API answered with. Nothing is sent anywhere. |

## What is in it

| | What | Detail |
| --- | --- | --- |
| 🔌 | **Both halves of the webhook** | `GET /webhook` answers Meta's verify-token handshake with the challenge; `POST /webhook` verifies `X-Hub-Signature-256` as an HMAC of the raw body, compared in constant time. |
| ✍️ | **A send call** | `POST /api/send` and `npm run send` for free-form text, and `POST /api/messages` for any kind below. When the app knows a customer's 24-hour window has closed, it answers `409` instead of letting Meta refuse the send. |
| 🖼️ | **Media both ways** | Send an image, audio, video, document or sticker by https link or uploaded id; `client.uploadMedia()` checks Meta's types and size limits first. Inbound media is parsed, and `downloadMedia()` fetches it with the bearer token sent only to Meta's own hosts, a size cap, and the bytes checked against the sha256 Meta reported. |
| 🔘 | **Buttons, lists, links, pins, reactions** | Up to 3 reply buttons, a list of up to 10 rows, a call-to-action URL button, a location pin, a reaction, and a reply that quotes the customer's message. Every builder in `src/messages.js` enforces Meta's documented limits, so a 21-character button title fails before it is sent. |
| 📨 | **One template example** | `order_update` with three body parameters: as a rule reply, through `POST /api/send-template`, and from `npm run send-template`. |
| 🧠 | **Rules in a JSON file** | `config/rules.json`: 17 rules, first match wins, `contains_any` / `equals_any` / `starts_with` / `regex` / `id_any` / `always`, filtered by message type, with `{{first_name}}`-style placeholders. A rule can answer with any message kind, and a tapped button is matched by its id, so the menu works in every language. Every reply is built once at start-up through the same code that sends it, so a mistake is refused with the rule name and Meta's limit. |
| 🧩 | **Your own code next to the rules** | `WA_HANDLER=examples/handler.mjs`: an `onMessage(message, ctx)` that runs before the rules and returns replies, nothing, or lets the rules answer. The example downloads a customer's photo, reacts to it and quotes it. A handler that throws is logged and the rules answer, so nobody is left without a reply. |
| 🧪 | **A local mock of the Graph API** | `src/mock-graph.js` answers messages, media upload, media lookup, the authenticated download and delete the way Meta does, with Meta's error for an unknown media id, so the whole path runs with no Meta app, no token and no phone number. |
| 🖥️ | **An inspector** | A dev page that reads the app's own event log: inbound webhook, matched rule, outgoing Graph call, and the payload. Buttons and list rows in a reply are clickable and go back in as the customer's tap, and a photo can be sent in as a customer. |
| 🔁 | **Retry-safe, both directions** | Meta retries webhooks; a message id is answered once and remembered for 10 minutes (`WA_DEDUPE_TTL`). When Meta throttles a send (`429`, codes 2, 4, 80007, 130429, 131016), the client waits for `Retry-After` and tries again, up to `WA_MAX_RETRIES`; any other error is not retried, because the message may already be out. |
| 🐳 | **A Dockerfile with no install step** | `docker build -t wa-starter . && docker run --env-file .env -e HOST=0.0.0.0 -p 3000:3000 wa-starter`. The image is `node:22-alpine` and this repository, running as the `node` user, with a health check on `/health`. |
| 📝 | **WhatsApp Flows, end to end** | Send a Flow (`kind: "flow"`), receive the finished form as `message.flow.response`, and answer Meta's encrypted data endpoint at `POST /flows`: RSA-OAEP-SHA256 and AES-128-GCM with the flipped IV, the signature checked, `421` / `427` / `432` where Meta expects them, and health checks answered for you. `npm run flow-keys` makes the 2048-bit key pair and uploads the public half; `POST /mock/flow` plays Meta's part locally. |
| 🛍️ | **Products, catalogs and orders** | Single product, a product list of up to 30 items, and the catalog message. A cart the customer sends arrives as `message.order` with its items and a total per currency, and the shipped `order-received` rule confirms it. |
| 👤 | **Contact cards and richer templates** | Send contact cards (checked `wa_id`, email and birthday) and read the ones customers send. Templates take an image, video or PDF header and values for quick-reply, dynamic URL and copy-code buttons. |
| 📅 | **A Graph version Meta still serves** | `v26.0` by default. `v21.0`, which many tutorials still use, stops working on 21 January 2027. |
| 🔒 | **Secrets stay out of the logs** | Every secret is masked where it is printed (at most the last 4 characters), the token is never stored in the event log, and mock mode never touches the real values in `.env`. |
| 🛡️ | **A send API that is shut by default** | In live mode `/api/send` and `/api/send-template` refuse every call until `ADMIN_TOKEN` is set, and the token is compared in constant time. Bad input is a `400` with the reason, before anything reaches Meta. |
| ⚡ | **Meta gets its 200 first** | The webhook answers Meta before the reply is sent, so a slow Graph call never triggers a retry. Messages to another number on the same business account are ignored. `WA_MARK_READ=true` adds blue ticks and the typing indicator. |
| 🧾 | **Meta's errors, explained** | A failed send raises a `GraphError` that keeps the HTTP status, Meta's `code`, `error_subcode` and `fbtrace_id`, and adds what the code means and what to do about it: about 50 codes, in English and Arabic (`explainError(code, { lang: 'ar' })`). The same explanation is in the API's answer and in the log line of a delivery that failed. |
| ✅ | **Delivery status for every message** | Meta's `sent`, `delivered`, `read` and `failed` webhooks are stored against the message id, never moving backwards, and `GET /api/messages/:id` answers where a message stands. In mock mode the ticks arrive by themselves, `POST /mock/status` plays a failure, and the inspector shows 🕓 ✓ ✓✓ and ✗ with the reason. |
| 💾 | **State that survives a restart** | `WA_STATE_FILE=data/state.json` keeps the dedupe memory, the 24-hour windows, opt-outs, sessions and delivery status in one JSON file, written to a temporary file and renamed so a crash never leaves half of it. Without it everything stays in memory, as before. |
| 🙅 | **STOP and START, built in** | "stop", "unsubscribe", "إلغاء" and the rest of `WA_OPT_OUT_KEYWORDS` mark the number as opted out and answer once, before your code or the rules see the message; a template to that number is refused with `409` until the customer writes "start". |
| 🗣️ | **Sessions for conversations with steps** | `ctx.session` in `onMessage` is a per-customer object that is saved after each message and expires after `WA_SESSION_TTL` seconds (a day by default); `ctx.endSession()` clears it. |
| 🚦 | **Sends paced under Meta's limit** | `WA_MAX_SENDS_PER_SECOND` (20 in live mode) spaces outgoing calls so a burst does not run into Meta's throughput limit, and the retry also covers codes 2 and 131016, which Meta documents as temporary. |
| 📦 | **A library, with types** | `npm install github:Saferico/whatsapp-cloud-api-starter`, then `import { createApp } from 'whatsapp-cloud-api-starter'`. `app.handle` mounts the bot in Express or any `node:http` server, `createFetchHandler(app)` answers a Fetch-API route such as a Next.js route handler, and `index.d.ts` has hand-written TypeScript types that CI compiles against real usage. Examples are in `examples/express.mjs` and `examples/nextjs-route.mjs`. |
| 🕘 | **Business hours in the rules** | A `business_hours` block in `config/rules.json` (time zone, hours per day, days off) and `"hours": "closed"` or `"open"` on any rule. `{{opens_next}}` and `{{opens_next_ar}}` fill in "today at 10:00" or "السبت الساعة 10:00", so the shipped after-hours rule tells the customer when the team is back. |
| 🙋 | **Handing a chat to a person** | `"handoff": true` on a rule, or `ctx.handoff()` in your code, passes the conversation to the team: the bot stays quiet, every message is kept, and `GET /api/conversations` lists who is waiting with what they wrote. The team answers with `POST /api/conversations/:number/reply` and gives the chat back with `/resume`, or the bot takes it back after `WA_HANDOFF_TTL`. The inspector has the same buttons. STOP still works throughout. |
| 📣 | **Broadcasts from a CSV** | `npm run broadcast -- --csv list.csv --template order_update --param "{{name}}"`, or `POST /api/broadcasts`: one approved template to each row, with that row's values. Bad numbers, repeats, anyone who sent STOP and rows with an empty column are left out and counted; every message is built before the first one goes; sends are paced; `--dry-run` shows the first payload and sends nothing. `GET /api/broadcasts/:id` gives sent, delivered, read and failed, with Meta's reasons. |
| 🔗 | **Events forwarded to your systems** | `WA_FORWARD_URL` receives every message, delivery status, handoff, opt-out and finished broadcast as JSON, signed as `X-Starter-Signature` with `WA_FORWARD_SECRET`, behind the replies, with a timeout and one retry, so a slow CRM never delays a customer. |
| 📈 | **Metrics** | `GET /metrics` in Prometheus format: messages in, sends by kind, send errors by Meta code, delivery statuses, open handoffs, opt-outs, broadcast sends, forwarding results and whether the shop is open. Behind `ADMIN_TOKEN`, like the rest of the API. |
| 📍 | **Asking for a location** | `kind: "location_request"` shows WhatsApp's own "Send location" button; the shipped `share-location` rule uses it for delivery quotes and `location-received` answers the pin. |
| 📞 | **Several numbers, one app** | `WA_PHONE_NUMBER_IDS` adds the other numbers on your business account. Each customer is answered from the number they wrote to, the 24-hour window is kept per number as Meta counts it, `from` picks the number for an API send or a broadcast, and `"business_number"` keeps a rule to one line, such as sales or support. |
| 🏷️ | **Contacts and tags** | Everyone who writes in is a contact: name, first and last message, which number, how many messages. `"tag": "lead"` on a rule or `ctx.tag()` in code labels them, `GET /api/contacts?tag=lead` lists them (or `&format=csv` for a spreadsheet, with formula cells made harmless), and a broadcast can go to an audience such as every `vip` who wrote in the last 30 days. |
| 📥 | **A team inbox** | `/inbox` is a page for the people who take handed-over chats: who is waiting and how many messages are unread, the conversation, a reply box, tags and "give back to the bot". It holds no data itself; everything comes from the API with `ADMIN_TOKEN`, and customer text is shown as text only, never as HTML. |
| 🔄 | **New rules without a restart** | `POST /api/rules/reload` or `kill -HUP` reads `config/rules.json` again, and in mock mode saving the file is enough. A file with a mistake is refused with the reason and the rules in use keep answering. |
| 🔐 | **HTTPS in one command** | `DOMAIN=bot.example.com docker compose up -d` runs the app behind Caddy, which gets and renews the certificate Meta's webhook needs, with the state file on a volume. CI validates the compose file and the Caddy config. |
| 🧷 | **Checked against Meta's policy, in CI** | `integrations/policy-check/` replays two fake conversations through the mock and writes the traffic log [wa-policy-check](https://github.com/Saferico/whatsapp-policy-checker) reads, so a CI job proves a reply inside the 24-hour window passes and a reply outside it is flagged. The checker runs unmodified, at a pinned commit. |
| ⚙️ | **No dependencies** | `node:http`, `node:crypto`, `node:test`. `package.json` has empty `dependencies` and `devDependencies`. |

## Measured numbers

Every number below was measured on this tree, on the machine named under the table. `npm run bench` re-measures the first three.

| What | Number | How it was measured |
| --- | --- | --- |
| Test suite | **149 tests, 2.57 s** | `npm test`, the Node test runner's own timing |
| Cold start to the first `200` | **216.2 ms** (median of 5) | `node src/server.js --mock` in a new process, polled at `/health` every 2 ms; the five runs were 216.2, 192.6, 290.4, 187.0 and 271.5 ms |
| Webhook in to reply sent | **2.6 ms** (median of 20) | a signed `POST /webhook` over localhost, timed until the reply has gone through the mock Graph API (the `200` to Meta comes before that) |
| Rule matching | **12.0 µs per message** | `matchRule` over the 17 shipped rules, 1,000 messages, one pass |
| Rules | **17** | counted from `config/rules.json` |
| Languages | **7** READMEs, and rules that match Arabic and English text | the files in this repository |
| Code | **4,681 lines** in `src/` (JS and the inspector page), 2,503 of tests | `cat src/*.js src/*.html \| wc -l` and `cat test/*.js \| wc -l` |
| Runtime dependencies | **0** | `package.json` has no `dependencies` and no `devDependencies`; there is no install step |

Machine: four vCPUs on an Intel Xeon at 2.30 GHz, 16 GB RAM, Linux 6.18, Node 22.24.0. The latency numbers are localhost numbers against the mock: over the internet, the round trip to Meta dominates them by two or three orders of magnitude.

## How it works

The diagram below is generated from the module tree by `docs/gen-architecture.mjs`: the nodes are the files in this repository and the arrows are the imports that actually exist between them. A test fails when it goes stale. The same graph with a line count per module is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

In words: Meta posts to `/webhook`, `src/webhook.js` checks the signature on the raw bytes and parses the payload, `src/app.js` gives the message to your `onMessage` if you have one and otherwise asks `src/rules.js` for the first matching rule, `src/messages.js` builds the reply and checks it against Meta's limits, and `src/whatsapp.js` posts it to the Graph API, or to `src/mock-graph.js` when the app runs in mock mode. `src/inspector.html` only reads the event log that `src/app.js` writes.

<!-- architecture:start -->
```mermaid
flowchart TD
  subgraph src["src"]
    src_adapters_js["adapters.js"]
    src_app_js["app.js"]
    src_broadcast_js["broadcast.js"]
    src_config_js["config.js"]
    src_env_js["env.js"]
    src_errors_js["errors.js"]
    src_flows_js["flows.js"]
    src_forward_js["forward.js"]
    src_hours_js["hours.js"]
    src_inbox_html["inbox.html"]
    src_index_js["index.js"]
    src_inspector_html["inspector.html"]
    src_inspector_js["inspector.js"]
    src_messages_js["messages.js"]
    src_mock_graph_js["mock-graph.js"]
    src_rules_js["rules.js"]
    src_server_js["server.js"]
    src_store_js["store.js"]
    src_webhook_js["webhook.js"]
    src_whatsapp_js["whatsapp.js"]
  end
  subgraph scripts["scripts"]
    scripts_bench_mjs["bench.mjs"]
    scripts_broadcast_mjs["broadcast.mjs"]
    scripts_flow_keys_mjs["flow-keys.mjs"]
    scripts_send_template_mjs["send-template.mjs"]
    scripts_send_mjs["send.mjs"]
  end
  src_app_js --> src_adapters_js
  src_app_js --> src_broadcast_js
  src_app_js --> src_errors_js
  src_app_js --> src_flows_js
  src_app_js --> src_forward_js
  src_app_js --> src_hours_js
  src_app_js --> src_inspector_js
  src_app_js --> src_messages_js
  src_app_js --> src_mock_graph_js
  src_app_js --> src_rules_js
  src_app_js --> src_store_js
  src_app_js --> src_webhook_js
  src_app_js --> src_whatsapp_js
  src_config_js --> src_env_js
  src_config_js --> src_whatsapp_js
  src_index_js --> src_adapters_js
  src_index_js --> src_app_js
  src_index_js --> src_broadcast_js
  src_index_js --> src_config_js
  src_index_js --> src_env_js
  src_index_js --> src_errors_js
  src_index_js --> src_flows_js
  src_index_js --> src_forward_js
  src_index_js --> src_hours_js
  src_index_js --> src_messages_js
  src_index_js --> src_mock_graph_js
  src_index_js --> src_rules_js
  src_index_js --> src_store_js
  src_index_js --> src_webhook_js
  src_index_js --> src_whatsapp_js
  src_rules_js --> src_hours_js
  src_rules_js --> src_messages_js
  src_server_js --> src_app_js
  src_server_js --> src_config_js
  src_server_js --> src_env_js
  src_server_js --> src_hours_js
  src_whatsapp_js --> src_errors_js
  src_whatsapp_js --> src_messages_js
  scripts_bench_mjs --> src_app_js
  scripts_bench_mjs --> src_config_js
  scripts_bench_mjs --> src_rules_js
  scripts_bench_mjs --> src_webhook_js
  scripts_broadcast_mjs --> src_env_js
  scripts_flow_keys_mjs --> src_config_js
  scripts_flow_keys_mjs --> src_env_js
  scripts_flow_keys_mjs --> src_flows_js
  scripts_flow_keys_mjs --> src_mock_graph_js
  scripts_flow_keys_mjs --> src_whatsapp_js
  scripts_send_template_mjs --> src_config_js
  scripts_send_template_mjs --> src_env_js
  scripts_send_template_mjs --> src_mock_graph_js
  scripts_send_template_mjs --> src_whatsapp_js
  scripts_send_mjs --> src_config_js
  scripts_send_mjs --> src_env_js
  scripts_send_mjs --> src_mock_graph_js
  scripts_send_mjs --> src_whatsapp_js
```
<!-- architecture:end -->

Three rules hold the design together:

1. **The signature is checked on bytes, not on a parsed object.** `verifySignature` runs before `JSON.parse`, because re-serialising the body changes the HMAC and the check would never match in production.
2. **The mock is a transport, not a branch.** In mock mode the app talks to a real local HTTP server that answers like the Graph API, so the send path is the same code in both modes.
3. **The rules are data.** `config/rules.json` is validated on start with a named error for every mistake, and a rule can only answer with a message. Nothing in the file can execute; code goes in `WA_HANDLER`, where it is plainly code.

## Going live

1. Create a Meta app with the WhatsApp product, and copy the **Phone number ID**, the **temporary access token** and the **App secret** into `.env` (see `.env.example`), with `WA_MODE=live`. Set `ADMIN_TOKEN` to a long random string if you want to use the send API; without it live mode keeps that API shut.
2. Put the server behind a public HTTPS URL. Meta only calls HTTPS, and it calls the exact path you type.
3. In the app's WhatsApp configuration, set the callback URL to `https://your-host/webhook` and the verify token to the same string as `WA_VERIFY_TOKEN`. Meta calls `GET /webhook` immediately; the app answers with the challenge.
4. Subscribe to the `messages` field, then send a message to your test number. The reply comes back through the Graph API.

For WhatsApp Flows that call your server, run `npm run flow-keys -- --upload` once: it writes the key pair to `keys/` (ignored by git), uploads the public key for your number, and tells you to set `WA_FLOW_PRIVATE_KEY`. Then point the Flow's endpoint at `https://your-host/flows`.

Outside the 24-hour customer service window a free-form text is refused by Meta. That is what the template rule is for: a template has to be approved in WhatsApp Manager first, and `order_update` here is an example of one, not a template that exists on your account.

## What this is not

- **Not a bot platform.** One process for the numbers of one business account, one rules file. No multi-tenant routing and no database; the team inbox and the inspector are the only pages.
- **Not a template manager.** It sends templates; it does not create or submit them for approval.
- **Not a media store.** Media is downloaded on request and handed to your code; nothing is stored or transcribed for you.
- **Not a database.** `WA_STATE_FILE` is one JSON file for one process, and the event log stays in memory. Several instances behind a load balancer need a shared store that you add.
- **Not a compliance tool.** Opt-in records, the 24-hour window and Meta's commerce rules are your responsibility; the app explains where they apply but cannot enforce them for you.
- **Not all of the Graph API.** It covers text, templates with media headers and button values, media, reply buttons, lists, CTA URL buttons, WhatsApp Flows, product and catalog messages, orders, contact cards, locations, reactions, read receipts and the typing indicator. Calling, payments, groups and the business management endpoints (creating templates, registering numbers) are not implemented.

## Roadmap

A ticked item is in this release, with its tests; an unticked one is not claimed as done.

- [x] Media: download an inbound image or voice note, upload and send one back (1.2)
- [x] Interactive replies: buttons and lists, inbound and outbound (1.2)
- [x] Rules that answer a tapped menu by id instead of only matching text (1.2)
- [x] A second template shape with a header parameter and a URL button (1.3)
- [x] State that survives a restart: dedupe, 24-hour windows, opt-outs, sessions and delivery status in one JSON file (1.4)
- [x] Use it as a library, with TypeScript types and adapters for Express and Fetch-API routes (1.4)
- [x] Business hours, handing a chat to a person, broadcasts from a CSV, event forwarding and metrics (1.5)
- [ ] A SQLite or Redis store for several instances of the app
- [x] A `docker compose up` path that terminates TLS in front of the app (1.6)
- [x] Several numbers in one app, contacts and tags, a team inbox and reloading rules without a restart (1.6)
- [x] WhatsApp Flows and product messages (1.3)

A longer guide, with a worked example, the FAQ and troubleshooting, is in [docs/GUIDE.md](docs/GUIDE.md).

## Contributing

```bash
npm test          # 147 tests, two to three seconds
npm run mock      # the app and the inspector on http://127.0.0.1:3000
npm run bench     # re-measure the numbers in this README
```

The suite is the contract. If you change a rule shape, add its test next to the others; if you change a number in this README, re-measure it in the same pull request. House rules: zero runtime dependencies, one feature per pull request, and the signature check stays on the raw body. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Community

- **Issues** are the place to report a bug, ask a question or propose a feature. There is no Discord, no chat room and no mailing list: this project does not claim a community it does not have.
- **Security:** if you find a way to make the app do something it should not, open an issue that describes the impact without a working exploit, and a private channel will be arranged.

## License

MIT. See [LICENSE](LICENSE).
