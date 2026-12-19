---
title: test/_rest-02
summary: Mocha and supertest specs for express.static, express.text, express.urlencoded and most req.* / res.* helpers; they pin lib/ behaviour and error strings.
type: module
unit: test/_rest-02
covers: ["test/express.static.js", "test/express.text.js", "test/express.urlencoded.js", "test/fixtures/.name", "test/fixtures/% of dogs.txt", "test/fixtures/blog/index.html", "test/fixtures/blog/post/index.tmpl", "test/fixtures/broken.send", "test/fixtures/default_layout/name.tmpl", "test/fixtures/default_layout/user.tmpl", "test/fixtures/email.tmpl", "test/fixtures/empty.txt", "test/fixtures/local_layout/user.tmpl", "test/fixtures/name.tmpl", "test/fixtures/name.txt", "test/fixtures/nums.txt", "test/fixtures/pets/names.txt", "test/fixtures/snow ☃/.gitkeep", "test/fixtures/todo.html", "test/fixtures/todo.txt", "test/fixtures/user.ejs", "test/fixtures/user.html", "test/fixtures/user.tmpl", "test/fixtures/users/index.html", "test/fixtures/users/tobi.txt", "test/middleware.basic.js", "test/regression.js", "test/req.accepts.js", "test/req.acceptsCharsets.js", "test/req.acceptsEncodings.js", "test/req.acceptsLanguages.js", "test/req.baseUrl.js", "test/req.fresh.js", "test/req.get.js", "test/req.host.js", "test/req.hostname.js", "test/req.ip.js", "test/req.ips.js", "test/req.is.js", "test/req.path.js", "test/req.protocol.js", "test/req.query.js", "test/req.range.js", "test/req.route.js", "test/req.secure.js", "test/req.signedCookies.js", "test/req.stale.js", "test/req.subdomains.js", "test/req.xhr.js", "test/res.append.js", "test/res.attachment.js", "test/res.clearCookie.js", "test/res.cookie.js", "test/res.download.js", "test/res.format.js", "test/res.get.js"]
coverage: full
---
# test/_rest-02

Executable specifications for the body-parsing and static-file middleware that `lib/express.js` re-exports, and for most of the `req.*` and `res.*` helper methods. Each spec mounts a small Express app, sends it a request with `supertest`, and asserts status, headers and body. Nothing here ships: the unit is the regression net that says what the library must keep doing, including exact error strings.

## Responsibilities and boundaries

- **Owns:** the behavioural specs for the units named in `covers`, and the fixture files they read under `test/fixtures/`.
- **Does not own:** the implementation. The exports under test are `exports.static = require('serve-static')` (`lib/express.js:79`) and `bodyParser.text` / `bodyParser.urlencoded` (`lib/express.js:80-81`), plus the `req.*` helpers in `lib/request.js` (for example `req.range` at `lib/request.js:214`, `req.is` at `lib/request.js:269`) and the `res.*` helpers in `lib/response.js` (`res.sendFile` :375, `res.download` :437, `res.format` :574, `res.attachment` :609, `res.append` :635, `res.get` :702, `res.clearCookie` :715, `res.cookie` :748). Parsing and static-file logic lives in those dependencies, not in this repository.
- **Called by:** nothing imports these files. They run through `npm test`, which is `mocha --require test/support/env --reporter spec --check-leaks test/ test/acceptance/` (`package.json:94`).
- **Shared fixtures:** several fixtures are read by specs outside this unit, for example `test/app.render.js:16`, `:156`, `:183-198` and `test/res.render.js:45` (`broken.send`) and `:128` (`blog/post`). Editing or renaming a fixture can break those.
- **Shared helpers:** `test/support/utils.js` exports `shouldHaveBody`, `shouldNotHaveBody`, `shouldNotHaveHeader` and `shouldSkipQuery` (lines 15-19). `test/support/` also holds `env`, which `npm test` requires; I did not read it.

## Key files

| File | Role |
|---|---|
| `test/express.static.js` | Largest static-file spec: index, redirects, fallthrough, Range, traversal, mount points. |
| `test/express.urlencoded.js` | Form-body parser spec: `extended`, `parameterLimit`, inflate, limit, charset, `verify`. |
| `test/express.text.js` | Text-body parser spec; same option matrix as urlencoded, with `defaultCharset` and `type`. |
| `test/req.host.js`, `test/req.hostname.js`, `test/req.ip.js`, `test/req.ips.js`, `test/req.protocol.js`, `test/req.secure.js`, `test/req.subdomains.js` | The `trust proxy` matrix: which X-Forwarded-* headers are believed, and for how many hops. |
| `test/req.is.js` | `req.is()` media-type matching: wildcards, extensions, arrays, charset stripping. Largest req spec. |
| `test/res.download.js` | `res.download()` argument forms, `root` confinement, headers override rules, failure callback. |
| `test/res.cookie.js`, `test/res.clearCookie.js` | Cookie serialisation, validation errors, signed cookies; clear-cookie expiry rules. |
| `test/res.format.js` | Content negotiation through `res.format()`, including `default` and the 406 path. |
| `test/fixtures/` | Static files and templates the specs read. Contents are one-line strings (for example `test/fixtures/todo.txt` is `- groceries`); the zero-line files are `broken.send`, `empty.txt` and `snow ☃/.gitkeep`. |

## Public surface

Nothing exported. The strings the specs assert are the contract that matters to other code:

- Option validation: `option verify must be function` (`test/express.text.js:298`, `test/express.urlencoded.js:527`), `option parameterLimit must be a positive number` (`test/express.urlencoded.js:320`), `option expires is invalid` (`test/res.cookie.js:80`), `option maxAge is invalid` (`test/res.cookie.js:184`), `option priority is invalid` (`test/res.cookie.js:241`), `setHeaders` must be a function (`test/express.static.js:550`).
- Parser error bodies: the local error handler renders `'[' + err.type + '] ' + err.message` (`test/express.text.js:554-559`, same shape in `test/express.urlencoded.js:810-815`). Specs assert types such as `[charset.unsupported]`, `[encoding.unsupported]`, `[entity.verify.failed]` and `[parameters.too.many]`.
- Request helper errors: `name argument is required to req.get` and `name must be a string to req.get` (`test/req.get.js:45`, `:57`).

## How it works

- **Spec harness.** Every parser spec builds an app with a local `createApp(options)` (`test/express.static.js:804-815`, `test/express.text.js:549-566`, `test/express.urlencoded.js:805-822`). The app mounts the middleware under test, then an error handler, then a POST route that echoes `req.body` as JSON (`test/express.urlencoded.js:817-819`). Tests build options per call and pass them through, so option mutation after construction is itself tested (`test/express.text.js:134-146`).
- **Static files.** `express.static(root, options)` is exercised through `createApp` and the fallthrough matrix. With `fallthrough: true` (default), OPTIONS, malformed URL, traversal and over-long paths call `next()` and reach 404 (`test/express.static.js:259-289`). With `fallthrough: false` the same inputs yield 405, 400, 403 and 404 respectively (`test/express.static.js:333-364`). Directory requests without a trailing slash get a 301 to the slash form only when `redirect` is not false (`test/express.static.js:291-325`, `:366-400`).
- **Body parsing.** Options flow into body-parser. Limit overflow is tested with both `Content-Length` and chunked bodies, and with gzip inflated past the limit (`test/express.text.js:96-123`). The charset check happens before `verify` runs: an unknown charset yields 415 without calling the verifier (`test/express.text.js:346-357`, `test/express.urlencoded.js:592-603`).
- **Trust proxy.** Each req spec sets `trust proxy` on the app and checks one helper. `req.ip` (`test/req.ip.js:40-53`) returns the client address after the configured number of hops; with `trust proxy` off it returns the socket address, which the test computes from the server's bound address (`test/req.ip.js:109-113`). `req.host` and `req.hostname` ignore `X-Forwarded-Host` unless trust is on (`test/req.host.js:90-104`, `:140-153`), and `req.hostname` takes the first of several forwarded values (`test/req.hostname.js:121-136`).
- **Response helpers.** `res.download` is tested through its four argument shapes and the `root` option (`test/res.download.js:16-57`, `:151-169`, `:286-355`). Headers passed in `options.headers` override defaults, except `Content-Disposition`, which is ignored (`test/res.download.js:247-283`). A failing download removes `Content-Disposition` before the callback runs (`test/res.download.js:471-485`).

## Invariants and gotchas

- **Raw `..` must reach the server.** Several static specs request `/users/../todo.txt` with plain `.get()` and expect 200 or 403 (`test/express.static.js:83-87`, `:271-275`, `:346-350`, `:580-590`). They pass only if the client does not normalise the dot segments. The supertest version that broke this is covered under Decision clues.
- **Tests depend on the working directory.** `res.download` specs use paths relative to the repo root, such as `test/fixtures/user.html` (`test/res.download.js:21`, `:35`, `:48`), while the `root` option specs use an absolute `FIXTURES_PATH` (`test/res.download.js:13`, `:291-292`). Run `npm test` from the repo root. The `express.static` "current dir" block is skipped unless the fixtures sit under the cwd (`test/express.static.js:14`, `:137`).
- **Exact error strings.** The specs match messages with `expect(status, body)`. Changing wording in lib or body-parser breaks them even when behaviour is unchanged.
- **Charset support differs between parsers.** `express.text` accepts `koi8-r` (`test/express.text.js:465-470`), but `express.urlencoded` returns 415 for `koi8-r` (`test/express.urlencoded.js:726-731`). Both are asserted, so neither is a silent default. Whether the difference is intended is an open question.
- **The `snow ☃` directory must exist.** The redirect spec rewrites `/snow` to `/snow ☃` in middleware (`test/express.static.js:471-475`) and expects a percent-encoded redirect (`test/express.static.js:507-513`). The directory exists only because of `test/fixtures/snow ☃/.gitkeep`, which is the only file in it. Removing `.gitkeep` would likely break that spec on a fresh checkout; I did not run it.
- **Over-long path test is platform-sensitive.** `root` is built from 10,000 repetitions of `/foobar` (`test/express.static.js:279`, `:354`), and the fallthrough-false case expects `ENAMETOOLONG` in the body (`test/express.static.js:363`). The result depends on the OS path limit.
- **Mounting a file as the root is not API.** The NOTE at `test/express.static.js:726-731` says users do this and the spec guards against regressions. Keep it working even though it is not documented.
- **Node version gate.** QUERY-method tests are skipped below Node 22 (`test/support/utils.js:79-85`, used at `test/req.fresh.js:52-54` and `:71-73`).
- **Fixture bytes matter.** `test/fixtures/user.ejs` lost its trailing newline in commit `1c6f1b0fe4` so that engine-cache assertions pass on Windows; the commit message says this (see Decision clues).
- **Test bug, not library bug.** `test/req.fresh.js:102` passes `new Date(now - 1000).toUTCString` without calling it, so the If-Modified-Since header is a function's source text. The spec still passes because If-None-Match decides the 304. The date precedence it names is therefore not exercised. This is my reading of the code; I did not run the test.
- **Likely stray argument.** `test/req.ip.js:51` passes two arguments to supertest's `.set(field, val)`; the second (`'10.0.0.4'`) looks unintended.

## Tests

This unit is the tests. Run all of them with `npm test` (`package.json:94`). To run one file, use mocha with the same `--require test/support/env` flag. I did not run any of them while writing this doc.

What they cover: static serving, redirects, fallthrough and Range (express.static); parser options, limits, charsets, encodings and verify (express.text and express.urlencoded); trust-proxy behaviour for the request network helpers; `req.is`, `req.accepts*`, `req.range`, `req.query`, `req.fresh` and `req.stale`; cookie, attachment, download, append, format and get on responses.

What they do not cover: `res.sendFile` and `res.render` are tested elsewhere (`test/res.sendFile.js` and `test/res.render.js`, both outside this unit). `req.acceptsCharsets` and `req.acceptsLanguages` have only a handful of cases (`test/req.acceptsCharsets.js:9-60`, `test/req.acceptsLanguages.js:8-54`).

## Decision clues

- **Clue: the query-parser prototype tests are gone.** `697547cde6` ("Revert "sec: security patch for CVE-2024-51999"") removed the `qs` require and every prototype-property case from `test/req.query.js` (see `git show 697547cde6 -- test/req.query.js`). The message gives no reason beyond naming the reverted commit `2f64f68c37`. Evidence of intent: the commit also changes `lib/utils.js`. Confidence: the fact is certain; the reason is unknown.
- **Clue: supertest is pinned at 6.x.** `package.json:79` pins `"supertest": "^6.3.0"`. The bump to 7 (`6d2df035a9`) added `getRawPath` to `test/support/utils.js` and used it in the `..` specs. Revert `a419aa7350` removed the helper and replaced those calls with plain `.get()`. The message gives no reason. My hypothesis is that supertest 7 normalises `..` on the client, which is why the raw-path helper existed. Confidence: low; I did not verify supertest's behaviour.
- **Clue: clearCookie ignores caller expiry.** `82fc12a40b` ("Ignore `expires` and `maxAge` in `res.clearCookie()`") is explained in its message: it stops users overwriting the expiry by accident when clearing a cookie, and leaves the relative-expiry behaviour of `res.cookie` alone. Spec: `test/res.clearCookie.js:36-60`. Confidence: high; the reason is stated in the commit.
- **Clue: user.ejs fixture bytes were changed for Windows.** `1c6f1b0fe4` ("test: expand coverage…") removed the trailing newline from `test/fixtures/user.ejs` "so checkout line-ending conversion does not affect the engine cache tests", per its message. Confidence: high.
- **Clue: the `snow ☃` fixture directory.** Its only purpose I can see is the redirect spec at `test/express.static.js:471-513`. The reason it exists as a directory with a `.gitkeep` is an inference, not stated anywhere I read.

## Open questions

- Was supertest 7 reverted (`a419aa7350`) because client-side normalisation broke the `..` traversal specs, and is 6.x now pinned for good?
- Should the prototype-property cases removed by `697547cde6` come back when the CVE fix is re-landed, and is `qs` still the intended query parser?
- Is `test/req.fresh.js:102` meant to call `toUTCString()`?
- Is the 415 for `koi8-r` in urlencoded (`test/express.urlencoded.js:726-731`) deliberately different from text (`test/express.text.js:465-470`)?
- Is `test/fixtures/snow ☃/.gitkeep` needed only for the redirect spec, and is that the only reason the directory is tracked?

## Coverage

Read all 56 files listed in `covers`.

- Read in full: the three large specs (`test/express.static.js`, `test/express.text.js`, `test/express.urlencoded.js`), `test/middleware.basic.js`, `test/regression.js`, all 22 `test/req.*.js` files, and all 7 `test/res.*.js` files.
- Fixtures (22 files) were read through a content search over `test/fixtures`. `test/fixtures/broken.send`, `test/fixtures/empty.txt` and `test/fixtures/snow ☃/.gitkeep` returned no content lines, which matches their zero line counts.
- Outside the unit, read only to establish callers and helpers: `test/support/utils.js` in full; `lib/express.js`, `lib/request.js` and `lib/response.js` by grep for the definitions cited above; `package.json` for scripts and versions; the git history for the commits named under Decision clues.
- Not read: `test/support/env`, and the other units' specs that use these fixtures (only grep hits in `test/app.render.js` and `test/res.render.js` were checked).
- Tests were not run.
