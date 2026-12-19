---
id: D-0006
title: Test with Mocha and supertest 6 against the public API and examples
summary: Tests are Mocha specs driving the app over HTTP with supertest, requiring the package root, with examples reused as acceptance fixtures; supertest stays on 6.x.
type: decision
status: inferred
confidence: medium
origin: deliberate
kind: testing
affects: ["test/**", "package.json", "examples/**"]
decided: 2011-11
recorded: 2026-12-20
---
# D-0006: Test with Mocha and supertest 6 against the public API and examples

## Decision

`npm test` runs `mocha --require test/support/env --reporter spec --check-leaks test/ test/acceptance/` (`package.json:94`). Devdependencies include `mocha ^11.7.5` and `supertest ^6.3.0` (`package.json:75`, `:79`). Tests require the package root (`require('..')`) and call the app over HTTP; `test/acceptance/` runs against `examples/` apps (see the examples and acceptance modules). `test/support/env.js:3` silences deprecations via `NO_DEPRECATION`.

## Why

1. **Black-box testing of a library whose contract is HTTP behaviour (likely).** `0f5560eebd` (2012-06-26, 44 files, "updated tests to use supertest") moved to supertest, and `becf6d9413` (2011-11-08) added Mocha replacing expresso; `9efc4b23dc` ("Remove old tests") cleared the earlier suite. The messages are terse and give no reasons, so this is inferred from what the tests do.
2. **Examples as living documentation.** Reusing examples as fixtures keeps documentation from rotting; no source states this.
3. **supertest pinned to 6.x for compatibility, not by design.** The 7.3.0 bump (`#7494`) was reverted by `a419aa73` ("Revert 'build(deps-dev): bump supertest from 6.3.0 to 7.3.0'") with no reason. A test comment says old supertest does not encode URIs and is required (`test/res.location.js:143`), which suggests tests depend on 6.x behaviour; the reason for the revert itself is unknown (Q-003).

## Evidence

- [code] `package.json:75`, `package.json:79`, `package.json:94`, `test/support/env.js:3`, `test/res.location.js:143`
- [history] `becf6d9413`, `0f5560eebd`, `a419aa73`
- [absence] No testing policy document; no reason for the supertest revert.

## Consequences

- New behaviour needs a `test/<area>.js` spec using supertest; error message text is asserted exactly, so wording changes break tests.
- Do not bump supertest to 7 without checking `test/res.location.js` and path-handling tests.
- `--check-leaks` means specs must not leak globals.

## To confirm

Why was supertest 7.3.0 reverted in `a419aa73`? Ask the author of that commit (Q-003).
