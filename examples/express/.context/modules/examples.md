---
title: examples
summary: Standalone runnable Express sample apps, one per feature, also loaded as fixtures by the acceptance tests
type: module
unit: examples
covers: ["examples/**"]
coverage: full
---
# examples

`examples/` holds 25 small, independent Express apps, one directory per feature (auth, cookies, sessions, error pages, MVC, vhost, Redis search and so on). `examples/README.md:3-29` is the index. They are for people to read and run: `Readme.md:131-146` tells readers to clone the repo and run `node examples/<name>`. The acceptance tests also `require` 18 of them as fixtures (`test/acceptance/auth.js:1`). Nothing in the library depends on them.

## Responsibilities and boundaries

- **Owns:** each sample app, its in-file fake database (for example `examples/mvc/db.js:5-16`), its views and its static assets.
- **Does not own:** Express. Examples import the package root with `require('../..')`; all files except `examples/route-map/index.js:8` and `examples/route-middleware/index.js:7` do this. Those two import `../../lib/express` directly.
- **Not shipped:** the published package lists only `index.js` and `lib/` (`package.json:85-90`).
- **Not measured:** `test-ci` and `test-cov` exclude `examples` from nyc (`package.json:95-96`).
- **Callers:** only `test/acceptance/*.js`. A grep of `lib/`, `index.js`, `Readme.md`, `.github` and `benchmarks` found no code reference into `examples/`; `Readme.md` only links to it.

## Key files

| File | Role |
|---|---|
| `examples/README.md` | Index of the examples, one line each |
| `examples/mvc/lib/boot.js` | Convention loader: turns controller directories into mounted sub-apps and routes (see How it works) |
| `examples/mvc/index.js` | MVC entry: session, flash-message middleware, boots controllers, 404 and 500 handlers |
| `examples/auth/index.js` | Login and logout with pbkdf2 hashing and session regeneration |
| `examples/error-pages/index.js` | Content-negotiated 404 and error pages, controlled by the `verbose errors` setting |
| `examples/web-service/index.js` | JSON API behind a query-string `api-key` check |
| `examples/search/index.js` | Redis-backed search; the server listens only after Redis is initialised |
| `examples/view-constructor/github-view.js` | Custom view "constructor" that fetches templates over HTTPS from GitHub |
| `examples/view-locals/user.js` | Fake async model used to contrast `req` properties with `res.locals` |
| `examples/route-separation/index.js` | Routes split across modules, with `app.all` on a path with an optional param |
| `examples/route-middleware/index.js` | Per-route middleware chains and passing errors to `next(err)` |

## Public surface

- **App export.** 19 entry files export the app as `module.exports = app` or `module.exports = express()`, for example `examples/auth/index.js:12` and `examples/route-separation/index.js:17`. Tests use this export. The other seven (`examples/online/index.js`, `examples/route-middleware/index.js`, `examples/search/index.js`, `examples/session/index.js`, `examples/session/redis.js`, `examples/static-files/index.js`, `examples/view-locals/index.js`) export nothing, so tests cannot load them.
- **Run-as-script guard.** Most files call `app.listen(3000)` only under `if (!module.parent)`, for example `examples/auth/index.js:131-134`. Two files do not guard the listen: `examples/session/redis.js:38` and `examples/static-files/index.js:38`. `examples/search/index.js:77-83` listens only after an async Redis init, and that listen is guarded by `if (!module.parent)` at `:79`.
- **MVC convention.** The only exported helper is `examples/mvc/lib/boot.js:11`. A controller file may export `name`, `prefix`, `engine` and `before`. Any other export must be one of `index`, `list`, `show`, `edit`, `create`, `update`, which map to fixed method and URL pairs (`examples/mvc/lib/boot.js:32-64`). Any other key throws (`examples/mvc/lib/boot.js:63`).
- No events, jobs or tables. The HTTP routes are the examples' own, defined in each file.

## How it works

1. **Shape of a typical example.** Create the app, set the view engine and views directory, mount middleware, define routes, export the app, then guard the listen. `examples/hello-world/index.js:5-15` is the smallest case.
2. **MVC boot** (`examples/mvc/index.js:76`). `examples/mvc/lib/boot.js:14` reads `controllers/` synchronously. For each subdirectory it requires the controller (`:18`), creates a sub-app (`:21`), sets its views to `controllers/<name>/views` (`:28`), registers one route per export (`:32-77`), wraps the handler with `obj.before` when present (`:71-73`), and mounts the sub-app (`:81`).
3. **Name and prefix quirk.** `name` comes from `obj.name` when set (`examples/mvc/lib/boot.js:19`). So `controllers/user-pet` declares `exports.name = 'pet'` (`examples/mvc/controllers/user-pet/index.js:9`) and mounts under `/user/:user_id` with views from `controllers/pet/views`.
4. **Flash messages.** `res.message()` is added to `app.response` (`examples/mvc/index.js:24-31`) and pushes into `req.session.messages`. A middleware copies them into `res.locals` (`:53-60`), calls `next()`, then sets the array to empty (`:69-72`).
5. **Missing entities fall through.** The `before` hooks call `next('route')` when a user or pet is not found (`examples/mvc/controllers/pet/index.js:13`, `examples/mvc/controllers/user-pet/index.js:16`, `examples/mvc/controllers/user/index.js:18`). Control reaches the 404 handler at `examples/mvc/index.js:87-89`.
6. **Auth.** `authenticate()` re-hashes the posted password with the stored salt via `pbkdf2-password` and compares (`examples/auth/index.js:60-73`). `restrict()` redirects to `/login` with a flash error (`:75-82`). A successful POST calls `req.session.regenerate` before storing `req.session.user` (`:111-115`).
7. **Error pages.** The catch-all 404 at `examples/error-pages/index.js:63-77` uses `res.format`. The error handler at `:91-97` renders `500` with `error`. `examples/error-pages/views/500.ejs:3` prints the stack only if `settings['verbose errors']` is set, which `examples/error-pages/index.js:20-24` sets unless `NODE_ENV` is production.
8. **Search.** `initializeRedis()` connects and seeds two sets (`examples/search/index.js:29-46`) and calls `process.exit(1)` on failure (`:44`). The `/search/{:query}` route runs `sMembers` (`:52-54`). The browser client re-queries on each `keyup` (`examples/search/public/client.js:6-14`).
9. **Content negotiation.** `res.format` picks html, text or json (`examples/content-negotiation/index.js:9-27`). `examples/content-negotiation/users.js` holds the same handlers as a plain object, which `format()` passes to `res.format` (`examples/content-negotiation/index.js:33-40`).
10. **Web service key check.** `app.use('/api', ...)` reads `req.query['api-key']`. A missing key gives 400 and an unknown key 401 (`examples/web-service/index.js:30-42`). The JSON error handler is at `:98-103` and the JSON 404 at `:108-111`.
11. **Custom view engine.** `GithubView.render()` makes an HTTPS GET to `raw.githubusercontent.com` and passes the body to the engine (`examples/view-constructor/github-view.js:36-52`). It is registered at `examples/view-constructor/index.js:27-30`.
12. **State.** `examples/session/index.js:16-20` passes no store, so sessions are in process memory. `examples/session/redis.js:20-25` passes a Redis store. Fake data is module-level arrays everywhere (for example `examples/params/index.js:13-19`).

## Dependencies

- **Express:** the package root, or `lib/express` in two files (see boundaries).
- **Declared devDependencies used here** (`package.json:66-80`): connect-redis, cookie-parser, cookie-session, ejs, express-session, hbs, marked, method-override, morgan, pbkdf2-password, vhost, and `supertest` for the tests.
- **Declared dependencies used here** (`package.json:44,48`): escape-html, http-errors.
- **Used but not declared:** `redis` (`examples/search/index.js:16`, `examples/online/index.js:16`) and `online` (`examples/online/index.js:15`). Neither name appears in `package.json`.
- **Node built-ins:** `node:path`, `node:fs`, `node:https`.
- **Environment variables:** `NODE_ENV` only, read at `examples/cookies/index.js:13`, `examples/error-pages/index.js:11` and `examples/route-map/index.js:10`. Some files also use `app.get('env')` (`examples/error/index.js:10`).
- **External services:** a Redis server on the default local port (`redis.createClient()` with no options, `examples/search/index.js:18`; `examples/online/index.js:17`; `examples/session/redis.js` via `RedisStore`). GitHub over HTTPS for view-constructor.

## Invariants and gotchas

- **Route order matters.** The range route `path + '/:a..:b{.:format}'` must be registered before `path + '/:id'` (`examples/resource/index.js:15` before `:21`). In route-separation, `app.all('/user/:id{/:op}', ...)` must stay above the GET routes for the same path (`examples/route-separation/index.js:41-42`).
- **`next('route')` versus `next()`.** `next('route')` skips the rest of the route (`examples/mvc/controllers/pet/index.js:13`). `next()` in the same position continues to the next matching route instead (`examples/mvc/controllers/user/index.js:13`).
- **Global patch.** `app.response.message` (`examples/mvc/index.js:24`) changes the response prototype. Any other Express app in the same process sees it too. Mocha runs every acceptance test in one process, so this can leak.
- **Flush timing.** The message array is cleared right after `next()` returns (`examples/mvc/index.js:69-72`). Messages therefore survive only if the downstream handler reads `res.locals` before that point. This is read from the code and has not been run.
- **Unescaped output.** `examples/auth/views/login.ejs:5` prints `message` raw. It is safe only because the messages are built from constants and the fake user name (`examples/auth/index.js:36-37`, `:116-124`).
- **Markdown engine differs.** `examples/view-constructor/index.js:17-19` interpolates options without escaping. `examples/markdown/index.js:20-22` escapes them.
- **Age never prints.** `examples/view-locals/views/index.ejs:17` uses `<% user.age %>` with no `=`, so the age is dropped from the output.
- **Plaintext log.** `examples/auth/index.js:61` logs the password to the console when the file is run directly.
- **Hard-coded example secrets.** Session and cookie secrets are literals in `examples/auth/index.js:25`, `examples/cookies/index.js:19`, `examples/mvc/index.js:43`, `examples/cookie-sessions/index.js:13` and `examples/session/redis.js:23`. Do not copy them.
- **API keys are not auth.** `examples/web-service/index.js:46-47` says so. The check at `:37` is an `indexOf` over a literal array.
- **Stale reference.** `examples/route-middleware/index.js:45` points to `./examples/pages`, which is not in this repository (`ls examples`).
- **Unguarded listen.** `examples/session/redis.js:38` and `examples/static-files/index.js:38` start a server on `require`. The tests do not load them.
- **Downloads bound by `root` only.** `examples/downloads/index.js:27` joins the splat segments and relies on `{ root: FILES_DIR }` to keep lookups inside the directory. The file has no check of its own, and no test covers traversal.
- **Login before hashing finishes.** The `tj` hash is computed asynchronously at load (`examples/auth/index.js:50-55`) and nothing waits for it. A login that arrives first would compare against `undefined`. Not observed.
- **Old connect-redis call.** `examples/session/redis.js:13` calls the export as a factory: `require('connect-redis')(session)`. The declared version is `^8.0.1` (`package.json:66`). Not checked against the installed package.
- **Listen guards are excluded from coverage.** See Decision clues.

## Tests

- **Where:** `test/acceptance/` (18 files). They `require` the example app and use request chains such as `.get('/')` (`test/acceptance/auth.js:12`). `package.json:94` runs them under `npm test`.
- **Tested examples (18):** auth, content-negotiation, cookie-sessions, cookies, downloads, ejs, error-pages, error, hello-world, markdown, multi-router, mvc, params, resource, route-map, route-separation, vhost, web-service.
- **Untested examples (7):** online, route-middleware, search, session, static-files, view-constructor, view-locals. No file under `test/` references them.
- **Run one file:** the `npm test` script (`package.json:94`) takes paths, so `npx mocha --require test/support/env test/acceptance/auth.js` should run just that file. I did not run it.
- **Lint** (`package.json:92`, `eslint .`) also covers these files. I did not run it.

## Decision clues

- **`/* istanbul ignore next */` on the run-as-script blocks.** `grep` finds 25 occurrences in 24 files, for example `examples/auth/index.js:130`. Commit `c18c2a8e` (2014, "tests: exclude untestable lines in examples from coverage") states the purpose: keep those lines out of coverage. Confidence in that purpose is high. Why the blocks exist at all is my inference: the `module.parent` guard lets tests `require` the app without binding port 3000. The anomaly list reports 27 such ignores; I count 25 with a plain text match. The difference may come from a different counting rule.
- **Two require styles.** `examples/route-map/index.js:8` and `examples/route-middleware/index.js:7` import `lib/express`; the rest import the package root. No reason is recorded in the files or in the commits I looked at.
- **Undeclared Redis and online packages.** Commit `d1277239` (2026, "fix: search example to support Redis v4+ and Express 4/5") rewrote the search example for the promise API and moved init into its own function, as its message says. That explains the Redis API shape. It does not explain why `redis` and `online` are missing from `package.json`.
- **Examples follow framework API changes.** `f41d09a3cf` (2014, "remove app.router and refactor middleware processing") says "The examples have been updated accordingly". `42fd29efe8` (2012, "deprecate .createServer() & remove old stale examples") removed old examples. The current route syntax (`/files/*file`, `/search/{:query}`) is Express 5 style, matching `package.json:4` (version 5.3.0).
- **Template engine swaps.** `3763d73a` ("replace jade with hbs in mvc example") and `245fa8942a` and `f44368f8be` (jade replaced in other examples) show the switch. No commit message gives a reason. Possibly Jade's rename to Pug, but that is unverified.
- **Comment wording.** `6c4249feec` (2026) changed "dummy" to "placeholder" in example comments, as its message says. This is cosmetic and does not explain any structure.

## Open questions

- Should `route-map` and `route-middleware` import the package root like the other examples, or is `lib/express` intentional?
- Does `require('connect-redis')(session)` (`examples/session/redis.js:13`) still work with the `^8.0.1` declared in `package.json:66`?
- Are `redis` and `online` left out of `package.json` on purpose (`examples/search/index.js:16`, `examples/online/index.js:15-16`)?
- Is `./examples/pages` in `examples/route-middleware/index.js:45` a removed directory, and should the comment be updated?
- Should the 7 untested examples get acceptance tests, or are they out of scope?
- Which set of ignores does the lint-type-suppressions anomaly count (27), given that a plain match finds 25?

## Coverage

Read all 80 files listed for this unit, each once, with the Read tool. That includes the two non-source files, the CJK-named `.txt` file and the view templates. Grep and Glob were used for cross-unit references, test imports and the `ls` of the examples directory. Read-only git (`log`, `show`) was used for the commits cited above.

Not done: no example, test, lint or install was run, per the playbook. I did not open `node_modules`, so the connect-redis API, and whether `redis` and `online` resolve at all, are unverified. I did not read the full history of every file, only the commits named here.

`coverage: full` applies to the files read. Nothing was skipped.
