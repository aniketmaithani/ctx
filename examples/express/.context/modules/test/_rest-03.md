---
title: test/_rest-03
summary: Mocha and supertest specs pinning res.* response helpers, Route, Router and their small test support modules
type: module
unit: test/_rest-03
covers: ["test/res.json.js", "test/res.jsonp.js", "test/res.links.js", "test/res.locals.js", "test/res.location.js", "test/res.redirect.js", "test/res.render.js", "test/res.send.js", "test/res.sendFile.js", "test/res.sendStatus.js", "test/res.set.js", "test/res.status.js", "test/res.type.js", "test/res.vary.js", "test/Route.js", "test/Router.js", "test/support/env.js", "test/support/tmpl.js", "test/support/utils.js", "test/utils.js", "test/view.js"]
coverage: full
---
# test/_rest-03

This unit is the executable specification for Express's response helpers (`res.send`, `res.json`, `res.jsonp`, `res.sendFile`, `res.render`, `res.redirect`, `res.location`, `res.status`, `res.set`, `res.type`, `res.vary`, `res.links`, `res.locals`, `res.sendStatus`), for the `Route` and `Router` classes, and for the helpers those specs share. Most specs build a throwaway app with `express()`, drive it through supertest, and assert on status, headers and body. Changing the response layer means these are the first specs that should break. No product code imports from `test/`; a grep of non-test files for `require` paths under `test/` found nothing.

## Responsibilities and boundaries

- **Owns:** HTTP-visible behaviour of the 14 response methods listed above, `Route` dispatch and `Router` routing (`test/Route.js`, `test/Router.js`), the `View` constructor error (`test/view.js:7-11`), unit tests for `lib/utils` helpers (`test/utils.js:7-115`), and three helper modules under `test/support/`.
- **Does not own:** the implementation. Specs reach it only through `require('../')`, `require('../lib/utils')` and `require('../lib/view')` (`test/Route.js:5-7`, `test/Router.js:4-6`, `test/view.js:4`). The fixture files under `test/fixtures/` are used by name but belong to no unit I read. The acceptance tests in `test/acceptance/` are run by the same npm script (`package.json:94`) and are not part of this unit.
- **Called by:** the mocha run in `package.json:94`. Sibling test files import the helpers: `test/res.jsonp.js:6`, `test/res.redirect.js:5`, `test/res.vary.js:5` and `test/res.sendFile.js:13` import `test/support/utils.js`; `test/res.render.js:6` imports `test/support/tmpl.js`. A grep also found `support/` imports in `test/app.render.js`, `test/req.fresh.js`, `test/res.download.js`, `test/express.static.js`, `test/app.router.js` and `test/acceptance/cookies.js`. I did not open those files.

## Key files

| File | Role |
|---|---|
| `test/res.send.js` | Body typing, ETag, 204/205/304 stripping, HEAD, Transfer-Encoding. Largest assertion set for the core send path (635 lines). |
| `test/res.sendFile.js` | Options passed through to `send`, 404/403 mapping, abort and socket-error callbacks, async-local-storage. 1,019 lines, the largest file. |
| `test/res.render.js` | View resolution, `app.locals` and `res.locals` precedence, `.tmpl` engine. `createApp()` at `test/res.render.js:385-391`. |
| `test/res.location.js` | Location encoding. Lines 126-303 hold a helper that re-parses URLs and checks the host. |
| `test/res.redirect.js` | Redirect body negotiation: HTML, text, or empty body by `Accept` header. Includes escaping and `javascript:` link cases. |
| `test/res.jsonp.js` | Callback parameter rules, U+2028/U+2029 escaping, `toJSON` on callback values. |
| `test/res.json.js` | JSON body typing, `json escape`, `json replacer`, `json spaces` settings. |
| `test/Route.js`, `test/Router.js` | Dispatch ordering, error-handler arity, `param` handling, deep handler stacks. |
| `test/support/tmpl.js` | Minimal `$name.path` template engine used as the `.tmpl` view engine. |
| `test/support/utils.js` | Shared supertest assertions and the Node-version gate for the QUERY method. |
| `test/support/env.js` | Sets environment variables before mocha loads any spec. |

## Public surface

Nothing here is consumed by product code. The only exports are the helpers in `test/support/utils.js:19` (`shouldSkipQuery`) and `test/support/utils.js:15-18` (`shouldHaveBody`, `shouldHaveHeader`, `shouldNotHaveBody`, `shouldNotHaveHeader`), which sibling specs use.

## How it works

1. **Setup.** `package.json:94` runs `mocha --require test/support/env --reporter spec --check-leaks test/ test/acceptance/`. `test/support/env.js:2` sets `NODE_ENV=test` and `test/support/env.js:3` sets `NO_DEPRECATION=body-parser,express`. The second is intended to silence deprecation output from those two packages; I did not check the consumer that reads it.
2. **Standard spec shape.** Build `var app = express()`, mount one handler, then `request(app).get('/')...expect(...)`. Example: `test/res.send.js:14-23`. Assertions go through the HTTP response, not the response object, except the chainability check at `test/res.send.js:375-385`.
3. **Bad input becomes a 500.** Specs for invalid arguments throw inside the handler and expect a 500 with the message, so the error reaches Express's default handler: `test/res.status.js:119-202`, `test/res.set.js:78-89`, `test/res.vary.js:9-20`.
4. **Route and Router are tested without HTTP.** They call `dispatch` or `handle` with plain objects: `test/Route.js:9-14` and `test/Router.js:23-28` (a `{ url, method }` object and a fake `res` with `end`).
5. **Template rendering.** `test/res.render.js:385-391` registers `tmpl` for `.tmpl`. `test/support/tmpl.js:5-23` reads the file as utf8 and replaces each `$name.path` token by walking the locals object (`test/support/tmpl.js:25-35`). A failed lookup throws; the catch at `test/support/tmpl.js:12-17` sets the error name to `RenderError`, which `test/res.render.js:152` asserts on.
6. **sendFile.** `test/res.sendFile.js:1011-1019` wraps the call. Option specs go through `send`: `test/res.sendFile.js:446-450` checks that `start` and `end` are forwarded.
7. **jsonp.** The default callback name `callback` comes from `lib/application.js:136`, and the query is read at `lib/response.js:271`. The specs assert that the first callback parameter wins (`test/res.jsonp.js:23-34`) and that an object-valued parameter is ignored (`test/res.jsonp.js:36-47`).

## Dependencies

- **Internal (lib, through `require`):** the package root `require('../')` (`test/Route.js:5`, `test/res.json.js:3`, many others); `lib/utils` `methods` (`test/Route.js:7`, `test/Router.js:6`, `test/res.send.js:6`); `lib/view` (`test/view.js:4`).
- **Internal (lib, matched by message text, from grep):** `lib/response.js:68` and `:72` (status errors), `:387` and `:397` (sendFile path errors), `:680` (Content-Type array), `lib/view.js:61` and `:84` (view errors). If those messages change, the specs break even when behaviour is unchanged.
- **External (npm, `package.json`):** mocha `^11.7.5` (`package.json:75`), supertest `^6.3.0` (`:79`), `after` `0.8.2` (`:65`), `on-finished` `^2.4.1` (`:51`).
- **Node built-ins:** `node:assert`, `node:buffer`, `node:path`, `node:url`, and `node:async_hooks` for `AsyncLocalStorage` (`test/res.sendFile.js:5`).
- **Node version:** `package.json:82-83` requires `>= 18`; the QUERY specs are skipped below major 22 (`test/support/utils.js:79-85`).
- **Fixtures (not read):** `test/fixtures/` is referenced by path in many specs, for example `test/res.sendFile.js:12` and `test/res.render.js:16`. A directory listing showed `user.tmpl`, `name.tmpl`, `email.tmpl`, `name.txt`, `nums.txt`, `user.html`, `broken.send` and a `blog/` directory, among others.
- **Environment variables (names only):** `NODE_ENV`, `NO_DEPRECATION`.

## Invariants and gotchas

- **Deep stacks must not overflow.** Several specs register 6000 handlers and set `this.timeout(5000)`: `test/Route.js:16-45`, `test/Router.js:91-106`, `test/Router.js:108-133`, `test/Router.js:135-160`. They are the regression guard for handler dispatch that does not grow the stack. Nothing in the unit says which bug they guard.
- **`res.status` validation.** Strings, `null`, `undefined`, `NaN`, non-integers, 99 and 1000 are all rejected with `Invalid status code` (`test/res.status.js:119-202`; implementation `lib/response.js:65-72`). Status 100 is deliberately not tested because it has Expect: 100-continue semantics (`test/res.status.js:21`).
- **Transfer-Encoding suppresses Content-Length.** Specs assert that a present Transfer-Encoding removes Content-Length (`test/res.send.js:596-618`). The implementation checks `this.get('Transfer-Encoding')` at `lib/response.js:182`, and the comment at `lib/response.js:180-181` says the two headers cannot be sent together.
- **204, 205 and 304 strip bodies.** `test/res.send.js:265-313` checks that Transfer-Encoding and body are removed. 205 keeps a `Content-Length: 0`, as the spec at `test/res.send.js:282-296` asserts.
- **ETag is per method.** `test/res.send.js:404-422` checks ETag on every method except `connect` (skipped at `:405`) and `query` (skipped on old Node at `:408-410`).
- **Redirect escaping.** `javascript:` URLs and `<` are encoded in both the Location header and the HTML body (`test/res.redirect.js:97-129`). The body is built with `escapeHtml` at `lib/response.js:848`.
- **Location helper has no `return` after the 400 branch.** In `createRedirectServerForDomain`, a host mismatch calls `res.status(400).end(...)` at `test/res.location.js:133-135`, and execution then continues to `res.location(...).end()` at `:136`. I did not run this path to see what it does.
- **Location test helper encodes its input.** `test/res.location.js:143-146` says the helper encodes the query because the older supertest did not. Changing supertest may change which inputs are double-encoded.
- **sendFile socket-error specs accept either outcome.** The comment at `test/res.sendFile.js:257-258` says the client may get the full body before the socket error, so the spec at `:256-259` does not assert an error. These specs are timing-dependent.
- **Deprecations are hidden.** `test/support/env.js:3` suppresses deprecation output for `body-parser` and `express`, so a new deprecation warning from those packages will not appear in test output.

## Tests

This unit is the tests. To run only these files, use `npx mocha --require test/support/env --check-leaks test/res.send.js` with the file you want (not run here). The full suite is `npm test` (`package.json:94`).

- **Covered:** every method named in the Responsibilities section, `Route`, `Router`, `View`'s missing-engine error, and the `lib/utils` helpers (etag, wetag, normalizeType, setCharset, compileETag: `test/utils.js:7-115`).
- **Not covered here:** `res.download`, `res.append` and `res.get` have their own spec files in `test/` (found by grep as `test/res.download.js`, `test/res.append.js`, `test/res.get.js`), outside this unit.

## Decision clues

- **Invalid status codes throw instead of being coerced.** Observed: `test/res.status.js:119-202` expects 500 for every invalid form, including strings that the earlier code accepted. History: `4847d0ef` "Deprecate string and non-integer arguments to res.status", then `723b5451` "Throw on invalid status codes (#4212)" (subjects from `git log --follow -- test/res.status.js`). Likely intentional. Confidence high: two commits and the spec agree.
- **Content-Length dropped with Transfer-Encoding.** Observed: `test/res.send.js:596-634` and the comment at `lib/response.js:180-181`. History: `18e5985b8a` "fix(res.send): add Content-Length header only if Transfer-Encoding is not present (#4893)". The reason is stated in the code comment. Confidence high.
- **JSON responses still carry charset=utf-8.** Observed: `test/res.json.js:45`, `:58` and many more assert `application/json; charset=utf-8`. History: `6cf6c8b918` is a revert of `138d74ae` ("remove charset from json responses. Closes #1631"). The revert message gives no reason. Why the change was reverted is unknown.
- **supertest pinned to 6.x.** Observed: `package.json:79` is `^6.3.0`, and `test/res.location.js:143-146` works around encoding behaviour in the old version. History: `a419aa7350` reverts a bump from 6.3.0 to 7.3.0 (#7494). The revert message gives no reason. The encoding comment gives one reason for the workaround, not for the pin. Hypothesis, not confirmed: the pin is a hold because supertest 7 changed encoding.
- **QUERY method gated by Node version.** Observed: `test/support/utils.js:79-85` skips below Node 22 and cites upstream Node issue 51562 and express issue 5615. The reason is stated in the comments, not in a commit I read. Confidence high that it is deliberate.
- **Deep-stack specs.** Observed: 6000-handler tests in `test/Route.js:16` and `test/Router.js:91`, `:108`. Why they exist is not stated anywhere in the unit. I did not find the commit that added them.
- **Latest unit commit.** `1c6f1b0fe4` "test: expand coverage for request, response and view behavior (#7112)" touches this unit (subject from `git log --follow -- test/res.status.js`). I did not read its full message or diff.

## Open questions

- Is `charset=utf-8` on JSON responses intended after the revert `6cf6c8b918`? Which issue or change led to that revert?
- Was the supertest pin at `package.json:79` deliberately held at 6.x after `a419aa7350`? If so, what changed in supertest 7?
- Should `test/res.location.js` return after the 400 response at line 134, or is falling through intended?
- Which bug do the 6000-handler stack tests (`test/Route.js:16`, `test/Router.js:91`) guard, and which commit added them?
- Is the jsonp rule "first callback parameter wins" (`test/res.jsonp.js:23-34`) a contract or a side effect of query parsing?

## Coverage

Read all 21 files listed, so `coverage: full`. Read `package.json` scripts and dependencies. Grepped `lib/` for the lines and messages the specs assert against; the line numbers cited from `lib/` come from that grep, not from reading those files in full. Listed `test/fixtures/` but did not open its contents. Did not open `test/acceptance/` or the other sibling test files that import the helpers. Git: read full messages for `6cf6c8b918`, `18e5985b8a` and `a419aa7350`; subjects only for `723b5451`, `4847d0ef`, `1c6f1b0fe4`, `0a48e180`; log for `test/res.status.js` and `test/res.sendFile.js`. Did not run any tests.
