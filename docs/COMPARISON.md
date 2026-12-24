# How this starter compares

Three things people reach for before writing their own Cloud API glue: Meta's own documentation and quickstart, a
business solution provider such as Twilio, and an unofficial library that drives WhatsApp Web (Baileys or
whatsapp-web.js). This page says where each one fits and where this repository is the weaker choice.

Every claim about another product below comes from that product's own documentation, fetched on 22 December 2026 and
linked under **Sources**. Nothing here is a claim about their internals.

| | **whatsapp-cloud-api-starter** | Meta's Cloud API docs [1] | Twilio's WhatsApp API [2] | whatsapp-web.js [3] | Baileys [4] |
|---|---|---|---|---|---|
| What it is | A small self-hosted starter: webhook, signature check, send call, one template, rules in a JSON file | The official platform and its documentation | A BSP in front of the Cloud API | A Node library that drives WhatsApp Web through Puppeteer | A library for the WhatsApp Web protocol |
| Which WhatsApp API | Cloud API, official | Cloud API, official | Cloud API, through Twilio | WhatsApp Web, unofficial | WhatsApp Web, unofficial |
| Account you need | A Meta app with the WhatsApp product | A Meta app with the WhatsApp product | A Twilio account and a Meta Business Manager account | A phone that can link a WhatsApp Web session | A phone that can link a WhatsApp Web session |
| Runs with no account at all | **Yes**, `npm run mock` | No | No, but it has a sandbox | No | No |
| Webhook handshake and signature check, already written | **Yes**, with tests | You write it | You configure a callback URL | Not applicable | Not applicable |
| Send call and template example, already written | **Yes**, both | Examples in the docs | Yes, through the Messaging API | Free-form sends only, no templates | Free-form sends only, no templates |
| Rules engine in the repo | **Yes**, `config/rules.json` | No | No, you build it or use Studio | No | No |
| Tests in the repo | **147** | Not applicable | Not applicable | Their own suite covers their library, not your bot | Their own suite covers their library, not your bot |
| Who hosts it | You do | Meta | Twilio | You do | You do |
| Cost | Free, MIT | Per Meta's pricing | Per Twilio's pricing plus Meta's | Free library | Free library |

## Libraries you could install instead

The other way people start is a Cloud API client library from npm. These are the ones a search for WhatsApp Cloud API
on GitHub returns first, checked on 22 December 2026.

| | **whatsapp-cloud-api-starter** | whatsapp-api-js [5] | Meta's Node.js SDK [6] | fbsamples/whatsapp-api-examples [7] |
|---|---|---|---|---|
| What it is | A runnable bot: server, webhook, rules, mock, inspector | A TypeScript library you build a bot on | Meta's own client library | Meta's sample code |
| Status | Maintained, v1.6 | Maintained, pushed 22 December 2026 | **Archived on 7 June 2023, read-only** | Maintained, pushed July 2026 |
| Install step | **None**, clone and run | `npm install` | `npm install` | Per example |
| Runs end to end with no Meta app | **Yes**, local mock of the Graph API | No | No | No |
| Signature check on the raw body | **Yes**, constant time, tested | Yes, when you pass the header and the app secret | Not described in its npm page | Varies by example |
| Rules for replies, without code | **Yes**, `config/rules.json` | No, you write handlers | No | No |
| Send API locked by default in production | **Yes** | Not applicable, it is a library | Not applicable | Not applicable |
| Coverage of the Graph API | Text, templates with media headers and button values, media both ways, reply buttons, lists, CTA URL buttons, WhatsApp Flows, product and catalog messages, orders, contact cards, locations, reactions, quoted replies, read receipts and typing | Wide | Narrower, frozen at 2023 | Wide, as separate samples |
| WhatsApp Flows data endpoint (the encrypted part) | **Yes**: decrypt, answer, re-encrypt, signature, `421`/`427`/`432`, key generation and upload, a local stand-in for Meta | Not described in its README | No | A separate sample |
| Meta's limits checked before sending | **Yes**, every builder, and the rules file at start-up | Partly, through its types | Not described | No |
| Media download that checks the bytes | **Yes**: token only to Meta's hosts, size cap, sha256 checked | Not described in its README | Not described | Not described |
| Your own code next to declarative rules | **Yes**, `WA_HANDLER`, with a per-customer session | Code only | Code only | Code only |
| Delivery status per message (sent, delivered, read, failed) | **Yes**, stored and queryable at `GET /api/messages/:id` | Parsed from the webhook; storing it is yours | No | Not described |
| Meta's error codes explained | **Yes**, about 50 codes, English and Arabic | The raw error | The raw error | No |
| STOP / START opt-out | **Yes**, built in, templates refused after STOP | No | No | No |
| Business hours in the replies | **Yes**, per day, with days off and "we open today at 10:00" filled in | No | No | No |
| Hand a chat to a person and back | **Yes**: the bot goes quiet, the team reads and answers through the API or the inspector | No | No | No |
| Template broadcast to a list | **Yes**, from CSV or JSON, skipping STOP, repeats and bad numbers, with delivery totals | No | No | A separate sample |
| Events to your CRM or helpdesk | **Yes**, signed JSON to `WA_FORWARD_URL` | Your code | Your code | No |
| Prometheus metrics | **Yes**, `GET /metrics` | No | No | No |
| Several business numbers in one process | **Yes**, each customer answered from the number they wrote to, windows per number | Yes, you pass the number on each call | Yes, per call | Per example |
| Contacts with tags, CSV export, broadcast to a tag | **Yes** | No | No | No |
| A page for the team to answer handed-over chats | **Yes**, `/inbox` | No | No | No |
| HTTPS for the webhook in one command | **Yes**, `docker compose` with Caddy | No | No | No |
| State that survives a restart | **Yes**, one JSON file (`WA_STATE_FILE`) | Not applicable, it is a library | Not applicable | No |
| Embed in an existing server | **Yes**: `app.handle` for Express and `node:http`, `createFetchHandler` for Fetch-API routes | Yes, it is a library | Yes | No |
| TypeScript types | **Hand-written** `index.d.ts`, compiled in CI | **Yes, written in TypeScript** | Yes | No |

**Where it stands out:** it is the only one of these that runs the whole loop, webhook in to reply out, with no Meta
app, no token and no install step; the only one that ships the encrypted WhatsApp Flows endpoint with a local stand-in
for Meta, so a Flow's back end can be built and tested offline; and the only one that ships its own tests for your
bot's behaviour. **Where it is behind:** it is one process for one number, and its types are written by hand next to JavaScript
rather than generated from a TypeScript source, so whatsapp-api-js's types follow its code more closely. It now mounts
in Express or a Next.js route (`app.handle`, `createFetchHandler`), but it still brings its own rules engine and event
log; if all you want is a typed client for the Graph API, whatsapp-api-js is the smaller thing to add.

## Where this starter is worse

- **It is not a BSP.** No number provisioning, no template submission or approval, no opt-in records, no analytics, no
  support. Twilio gives you all of that and a sandbox; this gives you the code you would have written on top of the
  Cloud API and nothing else.
- **It is not the platform.** Meta's documentation is the source of truth for the Cloud API, including the parts this
  starter does not implement. When Meta changes a version or a policy, this repository is out of date until someone
  updates it.
- **It does not store media.** Inbound media can be downloaded and handed to your code, but nothing is kept or
  transcribed for you. The BSPs keep a media history; here that is your code's job.
- **It is single-process.** The numbers of one business account, one rules file, and state in one JSON file at most
  (`WA_STATE_FILE`); the event log stays in memory. There is no database, no queue and no way to share state between
  several instances, and the team inbox is a page for a small team, not a helpdesk with assignment and SLAs.
- **It is not for an unofficial number.** If what you want is to automate a personal WhatsApp account, this is the
  wrong tool: the Cloud API needs a WhatsApp Business account and a phone number registered to it.
- **No affiliation.** This project is not affiliated with, endorsed by or connected to Meta or WhatsApp, and it is not
  affiliated with Twilio, Baileys or whatsapp-web.js.
- **The unofficial libraries are more capable, and carry a risk this starter does not.** whatsapp-web.js says it in its
  own README: "WhatsApp does not allow bots or unofficial clients on their platform, so this shouldn't be considered
  totally safe." If your use case needs a normal WhatsApp account rather than a business number, none of the three
  official paths above apply and you are choosing that risk knowingly.

## Sources

1. Meta's WhatsApp Cloud API documentation: <https://developers.facebook.com/docs/whatsapp/cloud-api> — this page
   returned "Your Request Couldn't Be Processed" from the machine that built this table, so no claim in it rests on
   anything read there. The row describes the official platform, which is what this starter talks to.
2. Twilio, "Overview of the WhatsApp Business Platform with Twilio": <https://www.twilio.com/docs/whatsapp/api> —
   fetched 22 December 2026. It states that WhatsApp uses your Meta Business Manager account to identify your business
   and associate your WhatsApp Business Account with it, that business-initiated notifications must be templated and
   pre-registered except replies inside the customer service window, that the window lasts 24 hours from the most
   recent message, and that a sandbox exists for testing.
3. whatsapp-web.js README: <https://github.com/pedroslopez/whatsapp-web.js> — fetched 22 December 2026. It describes
   the library as using Puppeteer "to access WhatsApp Web's internal functions", and carries the disclaimer quoted
   above.
4. Baileys README: <https://github.com/WhiskeySockets/Baileys> — fetched 22 December 2026. It describes the package as
   "The TypeScript WhatsApp Web library", and its maintainer recommends a hosted service for production to keep up
   with protocol changes.
5. whatsapp-api-js: <https://github.com/Secreto31126/whatsapp-api-js>, described on GitHub as "A lightweight,
   dependency-less, efficient TS library for interacting with the official WhatsApp API"; README read from
   <https://app.unpkg.com/whatsapp-api-js@6.1.0/files/README.md> on 22 December 2026, whose example passes the
   `x-hub-signature-256` header and the app secret to `Whatsapp.post()`.
6. Meta's WhatsApp Cloud API Node.js SDK: <https://github.com/WhatsApp/WhatsApp-Nodejs-SDK> — "This repository was
   archived by the owner on Jun 7, 2023. It is now read-only." Its npm package is <https://www.npmjs.com/package/whatsapp>.
7. <https://github.com/fbsamples/whatsapp-api-examples>, "Examples of how to use WhatsApp Cloud API on the WhatsApp
   Business Platform", last pushed July 2026 according to GitHub's search API on 22 December 2026.
