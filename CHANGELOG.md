# Changelog

Every version below is on `main`, with the tests that cover it. The README's version badge points at the tag.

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
