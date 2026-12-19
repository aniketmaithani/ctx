---
title: test/_rest-01
summary: Mocha tests for the express app object API (use, route, VERB, param, render, set, listen) plus the express.json and express.raw body-parser wiring
type: module
unit: test/_rest-01
covers: ["test/app.all.js", "test/app.engine.js", "test/app.head.js", "test/app.js", "test/app.listen.js", "test/app.locals.js", "test/app.options.js", "test/app.param.js", "test/app.render.js", "test/app.request.js", "test/app.response.js", "test/app.route.js", "test/app.router.js", "test/app.routes.error.js", "test/app.use.js", "test/config.js", "test/exports.js", "test/express.json.js", "test/express.raw.js"]
coverage: full
---
# test/_rest-01

This unit is the first slice of Express's own test suite, the part that pins the behaviour of the application object returned by `express()`. Each `test/app.*.js` file covers one method group of that object (`app.use`, `app.route`, `app.param`, `app.render`, `app.set`, and so on), `test/config.js` covers settings, `test/exports.js` covers the public exports, and `test/express.json.js` and `test/express.raw.js` cover the two body-parser middlewares that Express re-exports. The tests drive the library through `require('..')` and supertest, so they test the public surface rather than internals.

## Responsibilities and boundaries

- Owns: the behavioural contract of the application object as seen by callers. The contract is defined by `lib/application.js` and `lib/express.js`, which this unit reads but does not own in the sense of editing.
- Does not own: the source of `body-parser`, `router` or `serve-static`. `lib/express.js:15`, `lib/express.js:19` and `lib/express.js:79` pull those in; this unit only checks how Express wires them. The router's own behaviour is exercised here only through `app.*` calls.
- Does not own: the request and response prototypes (`lib/request.js`, `lib/response.js`) beyond the per-app extension hooks tested in `test/app.request.js` and `test/app.response.js`. Their own tests are in other units.
- Nothing calls into this unit. It is invoked only by mocha: `package.json:94` runs `mocha --require test/support/env ... test/ test/acceptance/`, so these files run in the same process as every other top-level test file.

## Key files

| File | Role |
|---|---|
| `test/app.js` | Inheritance from EventEmitter, `app.parent`, `app.mountpath`, `app.path()`, and NODE_ENV-driven defaults |
| `test/app.router.js` | Largest file (1,217 lines). Path matching, `req.params`, `mergeParams`, strict and case-sensitive routing, `next()` variants, promise handling for handlers |
| `test/app.use.js` | `app.use()` with apps, middleware arrays, path strings, arrays of paths and regexps; `mount` event |
| `test/app.render.js` | `app.render()` view lookup, engine registration, view cache, `view` constructor override, locals precedence |
| `test/app.param.js` | `app.param()` call-once-per-request semantics and `next('route')` interaction |
| `test/express.json.js` | `express.json()` options (limit, inflate, strict, type, verify), charset, encoding, async-local-storage |
| `test/express.raw.js` | `express.raw()` with the same option families as json, minus strict and charset parsing |
| `test/config.js` | `app.set/get/enable/disable/enabled/disabled` and inheritance of settings into mounted apps |
| `test/exports.js` | Shape of `require('..')`: `Router`, middleware exports, `application`, `request`, `response` prototypes |
| `test/support/env.js` | Global setup: sets `NODE_ENV=test` and `NO_DEPRECATION` (lines 2-3) |
| `test/support/tmpl.js` | Minimal template engine used by `test/app.render.js` (`$var` substitution, lines 3-23) |
| `test/support/utils.js` | supertest assertion helpers and `shouldSkipQuery` (lines 79-85) |

## Public surface

This unit exports nothing. What it pins, in the form a reader is most likely to break:

- `app.use(path?, ...fns)` throws `TypeError` when no function is given (`test/app.use.js:259-262`; implementation `lib/application.js:212-214`).
- `app.engine(ext, fn)` throws `callback function required` (`test/app.engine.js:32-36`; `lib/application.js:295-297`).
- `app.render(name, [options], fn)` error text `Failed to lookup view "<name>" in views directory|directories ...` (`test/app.render.js:113-115`, `:268-270`; `lib/application.js:558-562`). Several tests assert this exact string.
- `app.set('etag', ...)` throws `unknown value` on bad input (`test/config.js:42-45`).
- `app.listen()` wraps `http.createServer` and passes an optional callback through `once` (`test/app.listen.js:45-60`; `lib/application.js:598-606`).
- `express.json` and `express.raw` take exactly one argument (`test/exports.js:13-14`, `:18-19`).

## How it works

Test flow is uniform: build an app with `express()` (`test/app.js:9`), register routes or middleware, then call `request(app).get(...).expect(...)`. Mounted-app tests use `app.use('/blog', blog)` and check `blog.parent`, `blog.mountpath` and `blog.path()` (`test/app.js:26-72`). Render tests use a fixtures directory set through `app.set('views', ...)` (`test/app.render.js:16`).

The behaviours that cross files and are worth knowing before changing the library:

- Request dispatch: `app.handle` tags req and res with prototypes from the app (`lib/application.js:169-170`), then hands off to the router (`lib/application.js:177`). The `X-Powered-By` header is set when the setting is enabled (`lib/application.js:160-162`).
- Mounting: `app.use(subApp)` sets `fn.mountpath` and `fn.parent` (`lib/application.js:226-227`) and emits `mount` (`lib/application.js:240`). The `mount` listener installed in `defaultConfiguration` re-parents the sub-app's prototypes and settings (`lib/application.js:118-121`). `test/config.js:82-140` checks that settings and `trust proxy` are inherited and that the child can override them.
- Method routing: `app[verb](path, ...)` creates a route and delegates (`lib/application.js:471-482`). `app.all` adds the handlers to every method (`lib/application.js:494-503`). `app.get(name)` with one argument reads a setting instead (`lib/application.js:473-476`).
- Render: options are merged as `{...this.locals, ...opts._locals, ...opts}` (`lib/application.js:536`), so per-call options beat app locals (`test/app.render.js:508-520`). The `cache` option defaults to the `view cache` setting (`lib/application.js:539-541`), and a primed cache entry is reused (`lib/application.js:544-546`). A synchronous throw from an engine is converted to a callback error (`lib/application.js:625-631`); `test/app.render.js:134-147` checks that.
- Settings storage: `settings`, `engines` and `cache` are `Object.create(null)` (`lib/application.js:62-64`), which is why the `hasOwnProperty` cases in `test/config.js:14-18` and `:36-39` matter.
- Body parsing: `test/express.json.js` and `test/express.raw.js` exercise `body-parser` through `express.json(options)` and `express.raw(options)`. Each file builds its own app with an error handler that writes `[type] message` (`test/express.json.js:722-740`, `test/express.raw.js:492-513`), so assertions check the error type string.

## Dependencies

Internal:
- `lib/application.js` (behaviour under test), `lib/express.js` (factory and exports), `lib/utils.js:29` (the `methods` list that `test/app.router.js:7` iterates).
- `index.js` is reached as `require('..')` from `test/app.js:4` and most other files.

External (libraries):
- `body-parser` (`lib/express.js:15`), `router` (`lib/express.js:19`, `lib/application.js:26`), `finalhandler` (`lib/application.js:16`), `serve-static` (`lib/express.js:79`).
- Test-only: `after` (`package.json:65`), `ejs` (`package.json:69`, `test/app.render.js:4`), `mocha` (`package.json:75`), `supertest` (`package.json:79`).
- Node built-ins used directly by tests: `node:async_hooks` `AsyncLocalStorage` (`test/express.json.js:4`, `test/express.raw.js:4`), `node:buffer`, `node:assert`.

Environment variables (names only):
- `NODE_ENV` is set to `test` by `test/support/env.js:2`. `lib/application.js:91` reads it to pick defaults; `test/app.js:74-120` overrides it per `describe` block.
- `NO_DEPRECATION` is set to `body-parser,express` by `test/support/env.js:3`.

## Invariants and gotchas

- Middleware runs in registration order, across methods and `use` calls. `test/app.router.js:1115-1152` pins this.
- `app.param` callbacks run at most once per request per parameter value (`test/app.param.js:60-86`), and again when the value differs (`test/app.param.js:88-114`). A thrown error inside a param callback becomes a 500 (`test/app.param.js:179-194`).
- `req.params` is restored after leaving a router (`test/app.router.js:12-37`, `:402-420`). Without `mergeParams`, the router's params overwrite the parent's (`test/app.router.js:288-301`).
- The `mount` event fires once per mount (`test/app.use.js:9-19`) and the callback passed to `app.listen` fires at most once even if the server emits `error` after listening (`test/app.listen.js:45-60`).
- `test/exports.js:52-81` mutates the shared `express.application`, `express.request` and `express.response` prototypes (`:53`, `:58`, `:71`) and never restores them. Any test file that runs later in the same mocha process sees those extra methods. The `--check-leaks` flag at `package.json:94` checks globals, not prototypes, so it does not catch this.
- `test/app.js:116-119` sets `NODE_ENV` to an empty string and expects `development`. This works because `lib/application.js:91` uses `||`, so an empty value falls back.
- `test/express.json.js:742-748` builds the expected parse-error text at test time by calling `JSON.parse` itself, so these tests follow the runtime's wording rather than a fixed string.
- Several tests force an invalid `Content-Length` by writing `req.headers['content-length'] = '20'` inside a middleware (`test/express.json.js:56`, `test/express.raw.js:27`). They depend on body-parser reading headers at parse time, not earlier.
- `test/support/utils.js:79-85` skips the HTTP `QUERY` method on Node below 22, with a comment pointing to nodejs/node#51562 and express#5615. Used at `test/app.router.js:44`.
- The named-capture regexp test (`test/app.router.js:196-211`) is guarded by `supportsRegexp` (`test/app.router.js:1210-1217`), so it is skipped on runtimes without named groups.
- Looks wrong but harmless: the engine stub in `test/app.engine.js:9-14` uses `String.replace` with a string pattern, so only the first `{{user.name}}` is replaced. The fixtures contain only one occurrence.

## Tests

- Location: this unit is the 19 files listed in `coverage`. Other test files sit in sibling units (`test/_rest-02`, `test/_rest-03`, `test/acceptance`, per the ctx map).
- Run only these: the full suite command is at `package.json:94`. A narrower invocation of the form `mocha --require test/support/env test/app.router.js` should be enough, since `test/support/env.js` is the setup and some files also import `test/support/utils.js` or `test/support/tmpl.js`. This was not executed during mapping; treat it as unverified.
- Coverage: the tests cover the app object methods well. They do not cover `app.listen` with HTTPS (not in the lib either), body-parser's `urlencoded` and `text` parsers (not re-exported under test here beyond the arity check at `test/exports.js:27-34`), or the `serve-static` contract beyond its arity (`test/exports.js:22-25`).

## Decision clues

- Observation: `test/app.router.js:1159-1207` is a regression test for middleware that is discarded from a router after being used once. The comment at `test/app.router.js:1160` points to express issue 5743. Evidence: the test was added by commit `082d6d12` ("test: add discarded middleware test (#5819)"), found through `git log -S'disposed'`. Possible reasons: a bug in how the router is re-entered across requests. Sure about the test's purpose; not sure what the underlying bug was, because the fix itself is not in this unit.
- Observation: a test file named `app.router.js` actually tests the application's delegation to the external `router` package, with no router source in the unit. Evidence: commit `f41d09a3cf` ("remove app.router and refactor middleware processing") removed the app router getter and moved dispatch into `app.handle`. The commit body explains the new layering. Sure.
- Observation: two reverts touch the same VERB area. `140efb574c` reverts "Added + support to the router" and removed lines from `test/app.router.js`. `7f049164b7` reverts "fix behavior of multiple app.VERB for the same path" (commit body: "fixes #2133") and removed 23 lines from `test/app.head.js`. Possible reasons: the change broke existing behaviour. Evidence: the commit subjects and stat. Medium confidence on the cause, because the commit bodies are short.
- Observation: `test/app.options.js:34-50` says `app.all` must not change the `Allow` header of an OPTIONS response, and the test is named accordingly. Possible reason: `app.all` is treated as middleware, not as a method route. Evidence: only the test name and body; no commit read. Not settled.
- Observation: settings and caches use `Object.create(null)` (`lib/application.js:62-64`), with dedicated tests for `hasOwnProperty` keys (`test/config.js:14-18`). Possible reason: setting names come from user code, so prototype keys must not collide. Evidence: the code and tests agree; no commit read. Fairly sure.
- Observation: `test/support/utils.js:79-85` carries a version gate with a tracking link. Reason: Node support for the QUERY method. Evidence: the comment itself. Sure.
- Observation: `c9ecf7b6` ("feat: Allow passing null or undefined as the value for options in app.render (#6903)") is the most recent change to render options. `test/app.render.js:522-538` covers it. Evidence: git log for `test/app.render.js`. Sure of the commit, not of its design.
- Nothing else puzzled me.

## Open questions

- Is `express.static.length === 2` (`test/exports.js:22-25`) meant to pin the `serve-static` signature as a contract, or is it incidental?
- Should `app.all` routes be excluded from the OPTIONS `Allow` header, as `test/app.options.js:34-50` implies? Is that intentional and documented?
- When will the HTTP `QUERY` skip at `test/support/utils.js:79-85` be removed: once Node 22 is the minimum in `package.json`, or earlier?
- Is the `disposed` regression test at `test/app.router.js:1159-1207` meant to stay in this repository after the fix lands upstream in `router`, or should it move?
- Are the `express.application`, `express.request` and `express.response` mutations in `test/exports.js:52-81` tolerated because the suite is order-tolerant, or should these tests restore the prototypes?

## Coverage

Read all 19 files listed in `covers`, in full: `test/app.js`, `test/app.all.js`, `test/app.engine.js`, `test/app.head.js`, `test/app.listen.js`, `test/app.locals.js`, `test/app.options.js`, `test/app.param.js`, `test/app.render.js`, `test/app.request.js`, `test/app.response.js`, `test/app.route.js`, `test/app.router.js` (1,217 lines, read in two chunks), `test/app.routes.error.js`, `test/app.use.js`, `test/config.js`, `test/exports.js`, `test/express.json.js` (755 lines, two chunks), `test/express.raw.js` (513 lines, two chunks).

Also read for boundaries: `lib/application.js` (all of it), `lib/express.js`, `test/support/env.js`, `test/support/tmpl.js`, `test/support/utils.js`. Read partially: `lib/utils.js`, only line 29 via search output, and `package.json`, only the lines matching the scripts and dependencies named above.

Not read: `lib/request.js`, `lib/response.js`, `lib/view.js`, the `router`, `body-parser` and `serve-static` packages (external, outside this repository's `lib/`), and `test/fixtures`. Behaviour attributed to those packages in this doc comes from the tests' assertions, not from their source.
