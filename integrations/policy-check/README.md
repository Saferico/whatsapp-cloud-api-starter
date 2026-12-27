# Policy check: two conversations, one verdict

The starter can answer a customer. [wa-policy-check](https://github.com/Saferico/whatsapp-policy-checker) reads what a WhatsApp bot actually sent and names the policy clause a send breaks. This folder puts the two together, so the 24-hour window rule is checked against traffic that came out of the mock, not against a hand-written example.

## What runs

1. `run.mjs` starts the app in mock mode, in this process.
2. It replays a fixture conversation through `POST /mock/inbound`. Each message carries the timestamp Meta would stamp on it: `ts` takes epoch seconds or an ISO 8601 string, and without it the message is stamped now.
3. It reads back what the app sent from `GET /mock/state`, which holds the requests the mock Graph API received, and writes both directions as JSONL in the send-log shape the checker documents: `{"ts", "direction": "in", "from", "type", "text"}` inbound, `{"ts", "to", "type", "text"}` outbound.
4. It runs `python3 -m wapc scan <log> --json --fail-on critical` on that file, with the checker cloned at a pinned commit and never patched.
5. It compares the verdict with the fixture's `expect` block and exits non-zero when anything differs.

## The two fixtures

| Fixture | Conversation | What the checker has to say |
| --- | --- | --- |
| `fixtures/inside-window.json` | two messages, the newest 20 hours old, delivered late | no window violation, exit 0 |
| `fixtures/outside-window.json` | one message stamped 30 hours ago, answered free-form | `traffic_window_violation`, critical, exit 1 |

The window is measured from the timestamp on the customer's message, not from when the webhook landed, which is how Meta counts it. A message that arrives late is therefore exactly the case that trips the rule: the bot answers a customer whose window has already closed.

## Run it locally

```bash
git clone https://github.com/Saferico/whatsapp-policy-checker .wapc/whatsapp-policy-checker
git -C .wapc/whatsapp-policy-checker checkout 1048c39f41184c981e94e23937070673c607955b
node integrations/policy-check/run.mjs --fixture integrations/policy-check/fixtures/inside-window.json
node integrations/policy-check/run.mjs --fixture integrations/policy-check/fixtures/outside-window.json
```

`--checker <dir>` or `WAPC_DIR` points at a checkout somewhere else, and `--log <file>` keeps the generated log where you want it. Python 3.10 or newer is the only requirement; the checker has no dependencies of its own.

The second command exits 0 too. It passes because the checker rejected the send, which is the expected verdict. A verdict that changes in either direction fails the run, and the log stays on disk so you can look at it.

## What this does not do

- It is not a Meta verdict and not a review of the whole bot. Two of the checker's 54 rules are exercised here; `wapc check` and `wapc scan` cover the rest.
- Every number is fictional: `15550100001` and `15550100002` are in the range reserved for examples, and the log carries no token, no real number and no real traffic.
- Nothing here talks to Meta. The mock Graph API stands in for it, as it does for the rest of the repository.
