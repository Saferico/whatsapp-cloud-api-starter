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
| `always` | Matches anything the `type` filter allows, for a catch-all |
| `case_sensitive` | Opt out of case-insensitive matching |

Conditions in one rule are ANDed. A rule needs at least one of `contains_any`, `equals_any`, `starts_with`, `regex`
or `always`; a file that breaks that, or a duplicate name, or a regex that does not compile, is refused at start-up with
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
Not as written. One process is wired to one `WA_PHONE_NUMBER_ID`, and a message sent to any other number on the same
business account is logged as ignored rather than answered from the wrong number. The phone number id is in the webhook
payload if you want to route several numbers through one process yourself.

**Where do the rules live?**
`config/rules.json`, or wherever `WA_RULES` points. The file is validated at start-up, so a mistake is a clear error
rather than a rule that silently never matches.

**What happens if the same message arrives twice?**
Meta retries. The app remembers message ids for `WA_DEDUPE_TTL` seconds (600 by default) and answers once.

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
