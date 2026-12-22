# Changelog

Every version below is on `main`, with the tests that cover it. The README's version badge points at the tag.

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
