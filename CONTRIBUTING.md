# Contributing

Thanks for looking. The rules are short and the test suite enforces most of them.

## Run it

```bash
npm test          # 50 tests, about half a second
npm run mock      # the app and the inspector on http://127.0.0.1:3000
npm run bench     # re-measure the numbers in the README
npm run architecture   # regenerate docs/ARCHITECTURE.md and the README diagram
```

No dependencies to install: Node's standard library is the whole stack.

## Adding a rule to the starter

A rule that ships in `config/rules.json` needs:

1. **A name** that says what it answers, and a one-line `description`.
2. **A match** that is specific enough not to steal a message from a rule below it.
3. **A reply** that is either text the business would really send, or a template with its parameters.
4. **A test** in `test/rules.test.js` that fails without the rule.

## What a good change looks like

- **One change per pull request.**
- **No new dependency.** The server, the signature check, the mock and the tests are standard library on purpose.
- **The signature check stays on the raw body.** Anything that parses first and re-serialises later is a bug, even if
  the tests pass locally.
- **The app keeps saying what it cannot do.** It is not a BSP, not a template manager and not a compliance tool, and
  the README says so. Do not soften that.
- **Re-measure what you change.** If you touch the send path or the rules engine, run `npm run bench` and update the
  numbers in the README in the same pull request.

## Language

Code, comments, commit messages, docs and issues: English. The README exists in seven languages; if you change a fact
in one, change it in all seven. The inspector is English only, and says so.

## Reporting a bug

Open an issue with the command, the payload (with real phone numbers and tokens replaced), what you got and what you
expected. Never paste a real access token, app secret or a customer's number.

## Security

Open an issue that describes the impact without a working exploit, and a private channel will be arranged.

## Licence

By contributing you agree your work is MIT licensed, the same as this repository.
