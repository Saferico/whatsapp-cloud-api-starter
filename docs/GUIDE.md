# Using the starter

Quickstart, a worked example on the shipped rules, the questions that come up, and what to do when something looks
wrong.

- [Quickstart](#quickstart)
- [A worked example: one message, one reply](#a-worked-example-one-message-one-reply)
- [Adding a rule](#adding-a-rule)
- [Going live](#going-live)
- [FAQ](#faq)
- [Troubleshooting](#troubleshooting)

## Quickstart

```bash
git clone https://github.com/Saferico/whatsapp-cloud-api-starter.git && cd whatsapp-cloud-api-starter
npm run mock
```

Node 20 or newer. There is no `npm install`: the app, the mock and the tests use only Node's standard library.

`npm run mock` starts three things in one process:

- the app on <http://127.0.0.1:3000>, with `GET` and `POST /webhook`;
- a local mock of the Graph API, on a port it prints at start-up;
- the inspector at the same address, which reads the app's own event log.

Type a message in the inspector. It is posted to `/mock/inbound`, which builds Meta's payload, signs it with the mock
app secret, and posts it to the real `/webhook` endpoint over HTTP. From there the normal path runs: signature check,
parse, rule match, Graph call, event log.

Without the inspector, the same loop from a terminal:

```bash
curl -s "http://127.0.0.1:3000/webhook?hub.mode=subscribe&hub.verify_token=mock-verify-token&hub.challenge=42"
curl -s -X POST http://127.0.0.1:3000/mock/inbound -H 'content-type: application/json' -d '{"text":"hi"}'
curl -s http://127.0.0.1:3000/mock/state | head -c 600
```

## A worked example: one message, one reply

Take the message "Do you deliver to Alexandria?".

1. **The webhook arrives.** Meta posts a JSON body with an `X-Hub-Signature-256` header. `verifySignature` recomputes
   the HMAC-SHA256 of the raw bytes with `WA_APP_SECRET` and compares it in constant time. A wrong or missing header is
   a `401` and no reply.
2. **The payload is flattened.** `parseWebhook` turns the nested `entry[].changes[].value.messages[]` into one object
   per message: `{ id, from, name, type, text, timestamp }`. The contact's profile name is joined in by `wa_id`.
3. **A rule matches.** `config/rules.json` is read in order and the first match wins. This message contains "deliver",
   so the `delivery` rule answers.
4. **The reply is rendered.** `{{first_name}}` and the other placeholders are filled from the message. A `text` reply
   becomes a text send; a `template` reply becomes a template send with its body parameters rendered.
5. **The Graph call goes out.** `POST /{version}/{phone-number-id}/messages` with the bearer token. In mock mode the
   base URL points at the local mock, so the request is real HTTP with the same body and the same error handling.

The inspector shows each of those steps as one line, and the chat pane shows the reply the Graph call received.

## Adding a rule

Add an object to `config/rules.json`, in the position where it should be checked:

```json
{
  "name": "refund-policy",
  "description": "Refund questions, answered with the shop's own words.",
  "match": { "type": ["text"], "contains_any": ["refund", "return", "استرجاع"] },
  "reply": { "kind": "text", "text": "Returns are open for 14 days with the receipt. Bring the item to the shop." }
}
```

What a rule can match on:

| Key | What it does |
| --- | --- |
| `type` | One message type or a list: `text`, `image`, `audio`, `video`, `document`, `sticker`, `button`, `interactive`, or `*` |
| `contains_any` | The message text contains at least one of these strings |
| `equals_any` | The whole message text is one of these strings, trimmed |
| `starts_with` | The message text starts with one of these strings |
| `regex` | A JavaScript regular expression, case-insensitive unless `case_sensitive` is true |
| `id_any` | The id of a tapped reply button, a list row or a template quick-reply payload. Checked first, so it works whatever language the button says |
| `always` | Matches anything the `type` filter allows, for a catch-all |
| `case_sensitive` | Opt out of case-insensitive matching |

Text conditions in one rule are ANDed; a matching `id_any` wins on its own. A rule needs at least one of
`contains_any`, `equals_any`, `starts_with`, `regex`, `id_any` or `always`; a file that breaks that, or a duplicate name, or a regex that does not compile, is refused at start-up with
the rule name and the reason.

A `template` reply names an approved template:

```json
"reply": {
  "kind": "template",
  "template": {
    "name": "order_update",
    "language": "en_US",
    "body_params": ["{{first_name}}", "#1042", "out for delivery today"]
  }
}
```

`order_update` is an example of the shape, not a template that exists on your account. Create it in WhatsApp Manager
and wait for approval before pointing a rule at it.

## Buttons, lists, links, pins and media

A rule can answer with any message kind. Each one is built when the app starts, through the same code that sends it,
so a reply Meta would refuse is refused at start-up with the rule name and the limit it breaks.

| `kind` | Fields | Meta's limits, checked before sending |
| --- | --- | --- |
| `text` | `text` | 4,096 characters |
| `buttons` | `text`, `buttons: [{ id, title }]`, optional `header` (text, or `{ type: "image", link }`) and `footer` | 1 to 3 buttons, titles up to 20 characters, ids up to 256 and unique, body up to 1,024, header and footer up to 60 |
| `list` | `text`, `button`, `sections: [{ title, rows: [{ id, title, description }] }]`, optional `header`, `footer` | up to 10 sections and 10 rows in all, row and section titles up to 24, descriptions up to 72, a section title is required when there is more than one section |
| `cta_url` | `text`, `label`, `url` | an https URL, a label up to 20 characters |
| `image`, `video`, `document` | `link` (https) or `id` (uploaded), optional `caption`; `document` also takes `filename` | exactly one of `link` or `id`, caption up to 1,024 |
| `audio`, `sticker` | `link` or `id` | no caption |
| `location` | `latitude`, `longitude`, optional `name`, `address` | latitude -90 to 90, longitude -180 to 180 |
| `reaction` | `emoji` | reacts to the message that matched the rule |
| `template` | `template: { name, language, body_params }` | lowercase names, a language code like `en_US` |
| `flow` | `text`, `label`, `flowId` or `flowName`, optional `flowToken`, `screen`, `data`, `mode`, `action` | exactly one of `flowId` or `flowName`, a label up to 30 characters with no emoji, `data` a non-empty object |
| `product` | `catalogId`, `productId`, optional `text`, `footer` | no header, body up to 1,024 |
| `product_list` | `catalogId`, `header`, `text`, `sections: [{ title, productIds: [...] }]` | header required, up to 10 sections and 30 products |
| `catalog` | `text`, optional `thumbnailProductId` | body up to 1,024 |
| `contacts` | `contacts: [{ name: { formatted_name }, phones, emails, urls, org, addresses, birthday }]` in Meta's field names | `formatted_name` required, `wa_id` digits only, birthday `YYYY-MM-DD`, up to 257 cards |

Add `"quote": true` to any reply to show it as an answer to the customer's message. Placeholders work in every text
field: `{{first_name}}`, `{{name}}`, `{{from}}`, `{{text}}`, `{{type}}`, `{{rule}}`, `{{reply_id}}` and `{{time}}`.

A menu is two kinds of rule: one that sends the buttons, and one per button that answers its `id`:

```json
{ "name": "menu", "match": { "equals_any": ["menu", "القائمة"] },
  "reply": { "kind": "buttons", "text": "What can I help with?",
             "buttons": [{ "id": "delivery", "title": "Delivery" }, { "id": "hours", "title": "Opening hours" }] } },
{ "name": "delivery", "match": { "type": ["text", "interactive"], "contains_any": ["delivery"], "id_any": ["delivery"] },
  "reply": { "kind": "text", "text": "Next day in Cairo and Alexandria." } }
```

In the inspector, the buttons and list rows in a reply are clickable, and each click goes back in as the customer's tap.

## Media

Sending: put an https `link` in the reply, or upload the bytes first and use the id, which Meta keeps for 30 days.

```js
const { id } = await app.client.uploadMedia(pdfBuffer, { mimeType: 'application/pdf', filename: 'invoice.pdf' });
await app.client.sendDocument('15551234567', { id, filename: 'invoice.pdf', caption: 'Your invoice' });
```

`uploadMedia` refuses a type Meta does not take (a GIF, for example) and anything over Meta's size for its kind:
5 MB for images, 16 MB for audio and video, 100 MB for documents, 500 KB for stickers.

Receiving: an inbound image, voice note, video, document or sticker arrives with `message.media` set to its id, MIME
type, sha256 and caption. `downloadMedia(id)` asks Meta for the short-lived URL and fetches it. Three checks run on the
way: the bearer token is only sent to Meta's own hosts (or to the mock), the size is capped (100 MB by default), and
the bytes are hashed and compared with the sha256 Meta reported. Media ids from webhooks expire after 7 days.

## Your own code

When a rule is not enough (look something up, call your own API, check a file), point `WA_HANDLER` at a module that
exports `onMessage`. It runs before the rules for every new message:

```js
export async function onMessage(message, { download, reply, client, log }) {
  if (message.media) {
    const file = await download();                        // { buffer, mimeType, sha256, size }
    return { kind: 'text', text: `Got ${file.size} bytes`, replyTo: message.id };
  }
  return undefined;                                       // let config/rules.json answer
}
```

Return a reply object or an array of them to send, `null` to send nothing, or `undefined` to let the rules answer. If
the handler throws, the error is logged and the rules answer, so a bug in your code never leaves a customer without a
reply. `examples/handler.mjs` downloads a customer's photo, reacts to it and quotes it; try it with
`WA_HANDLER=examples/handler.mjs npm run mock` and the photo chip in the inspector.

## WhatsApp Flows

A Flow is a form inside the chat: dates, choices, text fields, screens. There are two halves.

**Sending one and reading the answers.** Send it as any other kind:

```js
await app.client.send('15551234567', {
  kind: 'flow', text: 'Book a showroom visit', label: 'Book a visit',
  flowId: '1234567890', flowToken: 'visit-42', screen: 'PICK_DAY', data: { branch: 'smouha' },
});
```

When the customer finishes, the webhook brings an `interactive` message with `message.flow` set: `response` is the
parsed answers and `flowToken` the token you sent, which is how you tell one booking from another (Meta does not send
the flow id back). A rule matches it with `"type": ["flow"]`; the shipped `flow-done` rule thanks the customer.

**The data endpoint.** A Flow that needs your data while it runs (free slots, prices) calls your server on every step.
Meta encrypts those calls to a key you give it, so:

1. `npm run flow-keys -- --upload` makes a 2048-bit RSA pair in `keys/`, uploads the public key for your number, and
   tells you to set `WA_FLOW_PRIVATE_KEY=keys/flow-private.pem`. Add `--passphrase` to encrypt the private key file.
2. Export `onFlow` from your `WA_HANDLER` module. It gets `{ action, screen, data, flowToken }` for `INIT`, `BACK` and
   `data_exchange`, and returns `{ screen, data }` for the next screen. Put `error_message` in `data` to show an error
   on that screen. To end the Flow from the server, return `screen: "SUCCESS"` with
   `data.extension_message_response.params`, including the `flow_token`; Meta sends those params to your webhook.
3. Set the Flow's endpoint to `https://your-host/flows` (or `WA_FLOW_PATH`).

The app checks the signature (`432` if it is wrong), decrypts with your key (`421` if it cannot, which makes Meta fetch
the key again and retry), answers health checks and error notifications itself, and encrypts your answer back. Throw
`FlowTokenError` from `onFlow` for a token that is used up or unknown, and Meta gets the `427` it expects.

In mock mode the app makes a throwaway key and `POST /mock/flow` plays Meta: it encrypts and signs a request, calls the
app's own endpoint, and shows the decrypted answer. With the example handler:

```bash
WA_HANDLER=examples/handler.mjs npm run mock
curl -s -X POST localhost:3000/mock/flow -H 'content-type: application/json' \
  -d '{"action":"data_exchange","screen":"PICK_DAY","data":{"day":"2027-01-09"}}'
```

## Products and orders

With a catalog connected to your WhatsApp Business Account, send one product, a list of up to 30, or the whole catalog
behind one button (`product`, `product_list`, `catalog` above). When a customer sends a cart, the message has
`type: "order"` and `message.order` holds `catalogId`, the customer's note in `text`, the `items` (product, quantity,
price, currency) and `totals`, one per currency. The shipped `order-received` rule answers with `{{order_items}}` and
`{{order_total}}` and quotes the order; anything that needs your stock or prices belongs in `onMessage`.

## Contact cards and richer templates

`contacts` sends cards in Meta's own field names; a phone with a `wa_id` gets Message and Save buttons in WhatsApp, one
without gets an Invite button. A card a customer sends arrives as `message.contacts`, with the names in `message.text`.

Templates take more than text parameters:

```js
await app.client.sendTemplate('15551234567', {
  name: 'winter_sale', language: 'ar', bodyParams: ['Nour'],
  headerMedia: { type: 'image', link: 'https://example.com/sale.jpg' },
  buttons: [{ type: 'copy_code', code: 'WINTER25' }, { type: 'url', index: 1, text: 'sale?ref=wa' }, { type: 'quick_reply', index: 2, payload: 'STOP_PROMOS' }],
});
```

A header is either text parameters or media, not both; Meta takes no caption on a template header; a coupon is up to 20
characters; button indexes are 0 to 9 and must match the buttons as they are in the approved template.

## Delivery status, opt-outs and sessions

Every message the app sends is recorded against the id Meta returned. Meta's status webhooks move it from `sent` to
`delivered` to `read`, never backwards, or to `failed` with Meta's code and what that code means:

```bash
curl -s http://127.0.0.1:3000/api/messages/wamid.XXXX
```

In mock mode the ticks arrive by themselves a quarter of a second apart (`WA_MOCK_STATUSES=false` turns that off), and
`POST /mock/status` with `{ "messageId": "...", "status": "failed", "code": 131026 }` plays a failure, so you can see
what the inspector and the log show for it.

A customer who writes "stop", "unsubscribe", "إلغاء" or another word in `WA_OPT_OUT_KEYWORDS` is marked as opted out and
answered once with `WA_OPT_OUT_REPLY`; your handler and the rules never see that message. From then on a template to that
number is refused with `409`. "start" (or `WA_OPT_IN_KEYWORDS`) undoes it. This is a convenience, not your opt-in record:
keeping proof that someone agreed to hear from you is still yours to do.

For a conversation with steps, `ctx.session` in `onMessage` is an object per customer. Change it and it is saved after
the message; it expires after `WA_SESSION_TTL` seconds (a day by default), and `ctx.endSession()` clears it:

```js
export async function onMessage(message, { session, endSession }) {
  if (session.step === 'ask-name') {
    session.name = message.text; session.step = 'done';
    return { kind: 'text', text: `Thanks, ${session.name}` };
  }
}
```

All of this lives in memory unless `WA_STATE_FILE` is set. With `WA_STATE_FILE=data/state.json` the dedupe memory, the
24-hour windows, opt-outs, sessions and delivery status are written to that file a moment after they change and when the
app stops, through a temporary file and a rename, with permissions for the owner only. A file that does not parse stops
the app at start-up with the path in the error, rather than silently starting empty.

## Business hours

Add a `business_hours` block to the rules file and mark any rule with `"hours": "closed"` or `"hours": "open"`:

```json
"business_hours": {
  "timezone": "Africa/Cairo",
  "week": { "sat": "10:00-22:00", "sun": "10:00-22:00", "fri": "14:00-22:00", "mon": "09:00-13:00, 16:00-21:00" },
  "closed_on": ["2027-01-07"]
}
```

A day that is not listed is closed, and a range cannot cross midnight (write the part after midnight on the next day).
A rule with `"hours"` matches only when the shop is open or closed at that moment, in the shop's own time zone, and its
reply can say when the team is back with `{{opens_next}}` ("today at 10:00", "tomorrow at 14:00", "Sat at 10:00") or
`{{opens_next_ar}}` in Arabic. The shipped `human-handoff-closed` rule does exactly that. In your own code, `ctx.isOpen`
says the same thing, and `GET /health` carries `open`.

## Handing a chat to a person

Put `"handoff": true` on a rule, or call `ctx.handoff('reason')` in `onMessage`. After the reply goes out, the
conversation belongs to the team: the bot answers nothing else from that customer, every message is kept with the
conversation, and STOP still works.

```bash
curl -s -H "Authorization: Bearer $ADMIN_TOKEN" http://127.0.0.1:3000/api/conversations
curl -s -H "Authorization: Bearer $ADMIN_TOKEN" -d '{"text":"Hi, Sara here."}' http://127.0.0.1:3000/api/conversations/15551234567/reply
curl -s -H "Authorization: Bearer $ADMIN_TOKEN" -d '{"text":"Anything else, just ask."}' http://127.0.0.1:3000/api/conversations/15551234567/resume
```

The list shows who is waiting, since when, why, and how many messages nobody on the team has read. A reply goes out
through the same checks as any send, including the 24-hour window. `/resume` gives the chat back to the bot, with an
optional last message; if the team says nothing for `WA_HANDOFF_TTL` seconds (12 hours by default), the bot takes it
back by itself. `POST /api/conversations/:number/handoff` takes a chat without a rule. In mock mode the inspector shows
a bar with the same three actions.

## Broadcasts

A broadcast sends one approved template to each row of a list, with that row's values in the parameters:

```bash
npm run broadcast -- --csv examples/broadcast.csv --template order_update \
  --param "{{name}}" --param "{{order}}" --param "{{status}}" --dry-run
```

The CSV needs a `to` column; every other column can be used as `{{column}}`. Numbers like `+20 100 123 4567` are
cleaned up. Before anything is sent the list is checked, and bad numbers, repeats, anyone who sent STOP and rows that
leave a parameter empty are left out and counted. Every message is built before the first one goes, so a template
Meta would refuse fails the broadcast at once. `--dry-run` prints the first payload and sends nothing; without it the
script follows the broadcast until it is done. The same thing over HTTP is `POST /api/broadcasts` with `template`
and `recipients` or `csv`, then `GET /api/broadcasts/:id` for sent, delivered, read and failed, with Meta's reason for
each failure, and `POST /api/broadcasts/:id/cancel` to stop it.

Meta's own rules still apply: a broadcast is business-initiated, so only customers who agreed to hear from you should
be on the list, and Meta may hold back marketing templates to a customer who gets many (error 131049, explained in the
broadcast's report).

## Forwarding events and metrics

Set `WA_FORWARD_URL` (and, in live mode, `WA_FORWARD_SECRET`) and every message in, delivery status, handoff, resume,
opt-out, opt-in and finished broadcast is posted there as `{ "event", "at", "data" }`. The header `X-Starter-Event`
names the event, and `X-Starter-Signature` is `sha256=` and the HMAC-SHA256 of the body with your secret, the same
scheme Meta uses, so the receiver can check it in three lines. Events go out after the replies, one at a time, with a
5-second timeout and one retry; a receiver that is down is logged and counted and never delays a customer.

`GET /metrics` answers in Prometheus text format, behind `ADMIN_TOKEN` like the rest of the API: messages received,
messages sent by kind, send errors by Meta code, delivery statuses, open handoffs, opt-outs, broadcast sends,
forwarding results and `wa_business_open`.

## Several numbers

Put the other numbers of the same business account in `WA_PHONE_NUMBER_IDS`, comma-separated; `WA_PHONE_NUMBER_ID`
stays the default. A message to any of them is answered from that same number, and a message to a number that is not
listed is logged as ignored. The 24-hour window is kept per number and customer, the way Meta counts it. An API send,
a team reply or a broadcast goes from the number the customer last wrote to unless `"from"` names another, and a rule
can be kept to one number with `"business_number": "1234567890"`, for a sales line that answers differently from
support. In your code, `ctx.number` is the number the message came in on and `ctx.client` sends from it.

## Contacts and tags

Everyone who writes in is kept as a contact: name, first and last message, the number they last wrote to, how many
messages, and tags. A rule tags them with `"tag": "lead"` (or a list) when it answers; your code calls
`ctx.tag('wholesale')` or `ctx.untag(...)`; the team adds tags in the inbox or with
`POST /api/contacts/:number/tags` and `{ "add": [...], "remove": [...] }`. `GET /api/contacts?tag=lead&activeWithinDays=30`
lists them, `&q=` searches names and numbers, and `&format=csv` downloads a spreadsheet; a cell that starts like a
formula is written as text, so a customer called "=HYPERLINK(...)" stays a name. A broadcast can take
`"audience": { "tag": "vip", "activeWithinDays": 30 }` instead of a list, and `{{name}}` and `{{first_name}}` are
filled in from the contact.

## The team inbox

Open `/inbox`, paste `ADMIN_TOKEN` (not needed in mock mode on your own machine), and the page shows every chat that
is with a person: who, why, how many messages nobody read, and the last line. Pick one to read the conversation,
answer, add a tag, or give it back to the bot; "Take chat" takes any number off the bot. The page holds no data; it
calls the conversation and contact API with your token, and every piece of customer text is set as text, never as
HTML, because anyone can send you anything.

## Changing rules while it runs

`POST /api/rules/reload` (or `kill -HUP` on the process) reads the rules file again. A file with a mistake is refused
with the same message start-up would give, and the rules already in use keep answering. In mock mode the file is
watched, so saving it is enough.

## HTTPS with docker compose

On a server whose DNS name points at it, with ports 80 and 443 open:

```bash
cp .env.example .env    # WA_MODE=live, the four Meta values, ADMIN_TOKEN
DOMAIN=bot.example.com docker compose up -d --build
```

Caddy gets a Let's Encrypt certificate for `DOMAIN`, renews it, and passes requests to the app untouched, so the
signature check still sees Meta's bytes. The state file lives on a volume and survives a rebuild. Set Meta's callback
URL to `https://bot.example.com/webhook`.

## Using it inside your own server

Install it from GitHub in your project (`npm install github:Saferico/whatsapp-cloud-api-starter`), then:

```js
import { buildConfig, createApp } from 'whatsapp-cloud-api-starter';
const bot = await createApp(buildConfig(process.env));
```

- **Express or `node:http`:** `bot.handle(req, res)` is the app's request handler. Mount it before any body parser,
  because the signature is checked on the raw bytes. See `examples/express.mjs`.
- **A Fetch-API route (Next.js and the like):** `createFetchHandler(bot, { basePath: '/api/whatsapp' })` returns a
  function from `Request` to `Response`. It waits for the replies to go out before it returns, or hands that wait to
  `ctx.waitUntil` when the platform gives you one. See `examples/nextjs-route.mjs`.
- **TypeScript:** `index.d.ts` describes every export, the config, the parsed message and the reply kinds. CI compiles
  `typecheck/usage.ts` against it, so a change that breaks the types fails the build.

## Sending from your own systems

`POST /api/messages` takes `{ "to": "15551234567", "message": { "kind": ..., ... } }` with any kind from the table
above. A bad message is a `400` with the reason. When the app has seen that customer and knows their 24-hour window
closed, a free-form message is a `409` that tells you to send a template instead; the app only knows the windows of
people who wrote to it since it started (or, with `WA_STATE_FILE`, since the file was created), so for anyone else
Meta decides. A failed send answers with Meta's code and a `hint` that says what to do. When Meta throttles a send, the client waits
for `Retry-After` and tries again, up to `WA_MAX_RETRIES` times (2 by default).

## Going live

1. Copy `.env.example` to `.env`, set `WA_MODE=live`, and fill in `WA_VERIFY_TOKEN` (any long random string you choose),
   `WA_APP_SECRET`, `WA_ACCESS_TOKEN` and `WA_PHONE_NUMBER_ID`. In live mode the app refuses to start until all four
   are present, and lists the ones that are missing. Set `ADMIN_TOKEN` too if you want to call `/api/send` or
   `/api/send-template`: in live mode both refuse every call until it is set.
2. Run it somewhere Meta can reach over HTTPS. `npm start` listens on `127.0.0.1:3000` by default; put a TLS
   terminator in front of it, or set `HOST` and `PORT` to what your platform gives you.
3. In the Meta app's WhatsApp configuration, set the callback URL to `https://your-host/webhook` and the verify token to
   the same string as `WA_VERIFY_TOKEN`, then subscribe to the `messages` field. Meta calls `GET /webhook`
   immediately, and the app answers with the challenge it was sent.
4. Message the test number. The reply comes back through the Graph API.

Two things to keep in mind once real people use it: outside the 24-hour customer service window Meta refuses a
free-form text, so anything you start yourself has to be an approved template; and the replies are queued in memory
after Meta gets its `200`, so a crash between the two loses that reply. The dedupe memory stops a Meta retry from being
answered twice, and a durable queue in front of the handler is the right next step for real volume.

## FAQ

**Does it need a Meta app?**
No. `npm run mock` runs the whole loop against a local mock of the Graph API. You need a Meta app only to talk to the
real thing.

**Is the mock lying to me?**
No. In mock mode the app makes a real HTTP request to a local server that answers with Meta's response shape, through
the same client, the same error handling and the same event log. What it cannot tell you is whether Meta will accept a
template, or whether your number is allowed to send.

**Why does the signature check fail in production when it works locally?**
Because something re-serialised the body before the check. The HMAC is over the exact bytes Meta sent; a body that has
been parsed and stringified again has different bytes, and the check can never match. The app reads the raw buffer
first and only then parses.

**Why is my text message refused by Meta?**
Outside the 24-hour window that starts with the customer's last message, only approved templates can be sent. Inside
it, free-form text is fine.

**Can I use it with more than one phone number?**
Yes, the numbers of one business account: list the others in `WA_PHONE_NUMBER_IDS`, and each customer is answered from
the number they wrote to. A message to a number that is not listed is logged as ignored rather than answered from the
wrong one. Numbers on different business accounts, with different tokens, need one process each.

**Where do the rules live?**
`config/rules.json`, or wherever `WA_RULES` points. The file is validated at start-up, so a mistake is a clear error
rather than a rule that silently never matches.

**What happens if the same message arrives twice?**
Meta retries. The app remembers message ids for `WA_DEDUPE_TTL` seconds (600 by default) and answers once. With
`WA_STATE_FILE` set it remembers them across a restart too.

**What does Meta's error 131047 (or any other code) mean?**
`explainError(131047)` answers in English, and `explainError(131047, { lang: 'ar' })` in Arabic. The same text is in
the `GraphError` message, in the `hint` of an API error and in the log line of a delivery that failed.

**Can I run several copies behind a load balancer?**
Not with the built-in state: `WA_STATE_FILE` is for one process. Each copy would answer the same retry once and keep
its own sessions. A shared SQLite or Redis store is on the roadmap, not in this release.

## Troubleshooting

**`live mode needs 4 more variable(s)`**
`.env` is incomplete, or `WA_MODE=live` was set without the values. The error lists each missing variable and what it
is. `npm run mock` needs none of them.

**Meta's webhook form says "We couldn't verify the callback URL".**
The URL has to be public HTTPS and answer `GET /webhook` with the challenge. Check that the verify token in the form
is byte-for-byte the one in `WA_VERIFY_TOKEN`, and that nothing in front of the app strips query parameters.

**Every webhook is a `401`.**
The signature is checked against `WA_APP_SECRET`, which is the app secret, not the access token. If a proxy rewrites
the body, the signature will not match either.

**`Graph API 400: (#132001) Template name does not exist`**
The template is not approved on that WhatsApp Business Account, or the name or language code is wrong. The language
must match the approved one exactly, for example `en_US` rather than `en`.

**`recipient must be digits only`**
`to` is the number in international format without `+` or spaces: `15551234567`, not `+1 555 123 4567`.

**The inspector is blank.**
It only exists in mock mode, and it polls `/mock/state`. If the server is restarting, the next poll fills it in.

**A rule never matches.**
Rules are checked in order and the first match wins, so a broad rule above a narrow one hides it. `always` on the
catch-all rule should stay last.
