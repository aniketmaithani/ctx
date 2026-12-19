---
title: test/acceptance
summary: End-to-end supertest suites that drive each `examples/` app and assert its HTTP responses; the regression net for the examples and for user-visible Express behaviour.
type: module
unit: test/acceptance
covers: ["test/acceptance/**"]
coverage: full
---

# test/acceptance

This unit holds one mocha file per example app under `examples/`. Each file `require`s an example's app object and drives it with supertest (`request(app).get(...).expect(...)`), asserting status codes, headers, bodies and redirects. Together they are the end-to-end check that the documented examples still work and that the request/response behaviour they demonstrate has not drifted. Unit-level tests of the library live elsewhere in `test/`.

## Responsibilities and boundaries

- **Owns:** the 18 acceptance files in `test/acceptance/`, and the assertions they make about example behaviour.
- **Does not own:** the example apps themselves (`examples/**`), the library (`lib/`), the unit tests (`test/*.js`), or shared helpers in `test/support/`. It borrows one helper: `test/acceptance/cookies.js:4` requires `test/support/utils.js`.
- **Called by:** the `test` and `test-tap` npm scripts pass `test/acceptance/` explicitly alongside `test/` (`package.json:94`, `package.json:97`). Nothing in the library imports this unit.
- **Calls out to:** `supertest` (`package.json:79`) and `mocha` (`package.json:75`); the example modules it requires.
- **Exports:** nothing. The surface is the test titles and the example apps they exercise.

## Key files

| File | Role |
|---|---|
| `test/acceptance/auth.js` | Login/logout/restricted flow with cookies; asserts relative `Location: /login` redirects (`test/acceptance/auth.js:13`). |
| `test/acceptance/downloads.js` | Regression for path traversal: `GET /files/../index.js` must be 403 (`test/acceptance/downloads.js:40-46`). |
| `test/acceptance/mvc.js` | Largest stateful suite; PUT/POST mutate the shared in-memory `db` (see gotchas). |
| `test/acceptance/resource.js` | Stateful: a `DELETE` changes what later `GET`s return. |
| `test/acceptance/error-pages.js` | Error responses under three `Accept` headers (HTML, JSON, text). |
| `test/acceptance/web-service.js` | API-key gating: 400 without key, 401 with a wrong key, JSON 404 for unknown routes. |
| `test/acceptance/vhost.js` | Host-based routing and redirects that hard-code port 3000. |

## Public surface

None; these files export nothing. What other code can rely on is the example apps' behaviour as asserted here. For example, `examples/web-service/index.js:34` and `:37` return 400 and 401 for a missing and an invalid key, and `test/acceptance/web-service.js:8-21` asserts exactly those codes.

## How it works

1. Mocha loads each file, which `require`s one example, e.g. `test/acceptance/auth.js:1` loads `examples/auth`.
2. Each example guards its listener with `if (!module.parent)` so that only direct execution calls `app.listen(3000)` (e.g. `examples/auth/index.js:131-132`, `examples/web-service/index.js:114`). When a test requires the file, no port is bound and the app object is used directly through `request(app)`.
3. Tests chain requests where state matters. Login tests POST credentials, expect a 302, then replay the first `set-cookie` value on a follow-up GET (`test/acceptance/auth.js:4-6`, `:31-36`). `test/acceptance/cookie-sessions.js:34-38` joins all cookies instead.
4. Behaviour the examples implement, as seen in the example code: login failure stores a message in the session (`examples/auth/index.js:122`); `res.download` with a `root` option, where a non-404 error goes to `next(err)` (`examples/downloads/index.js:27-31`); `res.status(err.status || 500)` in the error handler (`examples/error-pages/index.js:95`); `methodOverride('_method')` for PUT/DELETE via POST (`examples/mvc/index.js:50`, `examples/route-separation/index.js:29`).
5. Negotiation tests send an `Accept` header and assert three bodies from one route: HTML, plain text and JSON (`test/acceptance/content-negotiation.js:7-25`). The example file itself was not read (see Coverage).

## Dependencies

- Internal: `examples/<name>/` for each suite (one per file, same basename); `test/support/utils.js` (only `cookies.js` uses it, via `shouldNotHaveHeader` at `test/support/utils.js:69`).
- External: `supertest` (`package.json:79`, currently `^6.3.0`), `mocha` (`package.json:75`). The examples' own libraries (view engines, `method-override`) were not checked.
- Environment: none read by these test files. The examples hard-code port 3000 when run directly (`examples/vhost/index.js:51`).
- The `npm test` script also loads `test/support/env` and runs with `--check-leaks` (`package.json:94`).

## Invariants and gotchas

- **Example state is shared across tests in one process.** `examples/mvc/db.js:5-16` builds the pet and user arrays at require time. `test/acceptance/mvc.js:35-44` renames pet 3 to "Boots", `test/acceptance/mvc.js:105-112` renames user 1, and `test/acceptance/mvc.js:120-128` adds a pet to user 2; later reads depend on those writes. Reordering tests changes results.
- **`resource.js` depends on order too.** `DELETE /users/1` (`test/acceptance/resource.js:45-51`) runs before `GET /users/1..3.json`, which asserts a `null` at index 0 (`test/acceptance/resource.js:65`).
- **Test titles that disagree with their request.** `test/acceptance/mvc.js:32` says "PUT /pet/2" but sends to `/pet/3` (`test/acceptance/mvc.js:35`). `test/acceptance/cookie-sessions.js:7` is titled "should display no views" but asserts `viewed 1 times` (`test/acceptance/cookie-sessions.js:10`).
- **Hard-coded port in a redirect.** `examples/vhost/index.js:39` builds `http://example.com:3000/...`, and `test/acceptance/vhost.js:31` and `:42` assert that exact string. Changing the port in the example breaks the test.
- **Path traversal returns 403, not 404.** `test/acceptance/downloads.js:44` expects 403 for `/files/../index.js`. The test depends on the client sending the `..` through unnormalised; see Open questions.
- **The `module.parent` guard is load-bearing.** If an example stops using it, requiring it from a test would bind port 3000 (`examples/cookie-sessions/index.js:22`, `examples/error-pages/index.js:100`, `examples/markdown/index.js:41`).
- **Relative `Location` headers are asserted.** `test/acceptance/auth.js:13`, `:30`, `:45` and `:60` expect `/login` or `/`, not absolute URLs; see Decision clues.

## Tests

The files in this unit are the tests. To run only these: `npx mocha --require test/support/env --reporter spec --check-leaks test/acceptance/` (the arguments are taken from `package.json:94`, with the `test/` entry dropped). Run the whole suite with `npm test`. Coverage is one happy path plus the main error path per example; there are no tests for `examples/` apps that have no acceptance file (for example `examples/route-middleware`, `examples/static-files`, `examples/view-locals`, `examples/search`, `examples/session`; the absence is visible from the file list).

## Decision clues

- **Relative `Location` headers are asserted in the auth suite.** `test/acceptance/auth.js:13` expects `Location: /login`. Commit `aac1d52c4f` (2014-02-08, "res.location: remove resolving relative urls") says the library stopped resolving relative URLs and that "browsers handle relative locations". Evidence: the commit message and its 6-line change to `test/acceptance/auth.js`. Confidence: high that the commit is the reason for the relative expectation; the stated reason is the author's.
- **Downloads expectations changed for a header upgrade.** `59e205a57a` ("Upgrade `content-disposition`", 2026-06-15) changed `test/acceptance/downloads.js` (4 lines). The commit message says "Better backward compat". Evidence: `--stat` only; the exact assertion change was not read. Confidence: medium.
- **Supertest was bumped and reverted.** `6d2df035` bumped supertest to 7.3.0; `a419aa7350` (2026-10-09) reverted it and touched `test/acceptance/downloads.js`, `test/express.static.js` and `test/support/utils.js` (15 lines removed from utils). The revert's message gives no reason. The pin is now `^6.3.0` at `package.json:79`. Confidence: the revert is a fact; why it was reverted is unknown.
- **Path-traversal test came from a security fix.** `82de4de5` ("examples: fix path traversal in downloads example", closes #4120) added the test that asserts 403 (`test/acceptance/downloads.js:40-46`). Confidence: high, the commit message and the test match.
- **`module.parent` guard.** Each example uses it so that tests can require the app without listening. No comment in the example files says so. This is an inference from the pattern, not a documented intent. Confidence: medium.

## Open questions

- Why was supertest 7.3.0 reverted in `a419aa7350`? Was the cause a test failure, or a behavioural change in supertest, and is the upgrade still planned?
- Does the 403 assertion at `test/acceptance/downloads.js:44` depend on the HTTP client sending `/files/../index.js` without normalising the dot segments? If the client ever normalises, the test would start getting a different status.
- Is `module.parent` still the intended guard for examples, given it is deprecated in current Node? Or should examples move to `require.main === module`?
- Should the `test/acceptance/mvc.js:32` title be corrected to `/pet/3`, or was `/pet/2` the intended path?

## Coverage

Read all 18 files in the unit listing, in full: `auth.js`, `content-negotiation.js`, `cookie-sessions.js`, `cookies.js`, `downloads.js`, `ejs.js`, `error-pages.js`, `error.js`, `hello-world.js`, `markdown.js`, `multi-router.js`, `mvc.js`, `params.js`, `resource.js`, `route-map.js`, `route-separation.js`, `vhost.js`, `web-service.js`.

Outward reads were targeted: `package.json` (test scripts, supertest, mocha), `test/support/utils.js` (one helper, line 69), and the specific example lines cited above. The example apps were read only at the cited lines, not in full. The example files for `content-negotiation`, `multi-router`, `route-map`, `resource` (beyond the lines cited) and `route-separation` (beyond the lines cited) were not read, so statements about their handlers rest on the test assertions alone.
