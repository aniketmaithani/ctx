---
title: Risks
summary: Fragile areas, debt, security observations and test gaps in express, with evidence and severity.
type: topic
---
# Risks

Severity is a judgement from the evidence in the module docs; nothing was run. Items marked *question* depend on maintainer intent.

## Security

| # | Observation | Evidence | Severity |
|---|---|---|---|
| S1 | **Extended query parser allows prototype keys.** `qs.parse` is called with `allowPrototypes: true`. The CVE-2024-51999 patch was reverted (`697547cde6`, body is only the revert line) and the prototype test cases were removed from `test/req.query.js`. The default parser is `simple`, so only apps setting `query parser` to `extended` are exposed. | `lib/utils.js:267-271`, `lib/application.js:97` | Medium; *question* whether intended |
| S2 | **Example login logs plaintext passwords** when run directly. | `examples/auth/index.js:61` | Low (example only) |
| S3 | **Hard-coded session/cookie secrets in examples**; copy-paste hazard. | `examples/auth/index.js:25`, `examples/cookies/index.js:19`, `examples/mvc/index.js:43`, `examples/cookie-sessions/index.js:13`, `examples/session/redis.js:23` | Low |
| S4 | **Example downloads rely only on `root`** for traversal confinement; the route has no own check, and the only coverage is the 403 spec that depends on the client not normalising `..`. | `examples/downloads/index.js:27`, `test/acceptance/downloads.js:40-46` | Low-Medium |
| S5 | **Unescaped template output** in the auth example's login view. Safe only while messages are constants. | `examples/auth/views/login.ejs:5` | Low |
| S6 | **Supply chain**: `package-lock.json` is git-ignored and CI uses `npm install`, so each CI run and each contributor resolves a fresh transitive tree. Eight devDependencies are exact-pinned, the rest float. | `.gitignore:3-4`, `.github/workflows/ci.yml:71`, `package.json:65-80` | Medium |
| S7 | **Publish workflow installs unpinned `npm@latest`** and runs `npm stage publish`; auth method and promotion step are not visible. | `.github/workflows/npm-publish.yml:33-35`, `:21` | Medium; *question* |
| S8 | **Redirect and Location handling is deprecate-not-reject**: missing URL, non-string URL, non-number status only warn. | `lib/response.js:826-836` | Low |
| S9 | Positive control: JSONP callback sanitising, redirect HTML escaping, `sendFile` absolute-path rule. Keep their specs. | `lib/response.js:290`, `:848`, `:396-398`; `test/res.redirect.js:97-129` | n/a |

## Fragile areas

- **Prototype swapping.** `req`/`res` get methods only via `Object.setPrototypeOf` in `app.handle` and sub-app wrapper (`lib/application.js:169-170`, `:233-234`). Any code path that skips `handle` loses them.
- **`lib/response.js` is 1,050 lines** and holds the highest density of subtle rules (charset rewriting, `Content-Type` passing through `mime.contentType`, status/body stripping): `lib/response.js:138-141`, `:199-211`, `:678-683`.
- **Settings compiled at `set()` time**: forgetting to recompile after adding a setting that has a derived function breaks request getters (`lib/application.js:363-377`).
- **Lazy router** reads `case sensitive routing`/`strict routing` at first use only (`lib/application.js:68-82`).
- **Trust-proxy inheritance** relies on a hidden symbol (`lib/application.js:47`, `:102-105`, `:374-377`).
- **Exact error strings** from `lib/` and `body-parser` are asserted by many specs; a dependency bump that rewords a message fails tests without behaviour change (`test/express.text.js:298`, `test/res.status.js`).

## Debt and drift

- **Docs disagree with code/manifest**: `Readme.md:93` says the generator major matches Express's, `Readme.md:96` installs `express-generator@4` while the package is 5.3.0 (`package.json:4`).
- **`res.clearCookie` deprecation missing**: commit `f42b160bbc` says it adds a deprecation notice; `lib/response.js:715-721` has none (only `:827`, `:831`, `:835` call `deprecate`).
- **Examples use undeclared packages**: `redis` and `online` (`examples/search/index.js:16`, `examples/online/index.js:15-16`) are not in `package.json`.
- **Possibly stale example code**: `require('connect-redis')(session)` against `connect-redis ^8.0.1` (`examples/session/redis.js:13`, `package.json:66`); a comment points to a missing `./examples/pages` (`examples/route-middleware/index.js:45`); `<% user.age %>` never prints (`examples/view-locals/views/index.ejs:17`); `examples/auth/index.js:50-55` hashes asynchronously with no wait.
- **Unguarded listeners** start servers on `require` (`examples/session/redis.js:38`, `examples/static-files/index.js:38`).
- **Legacy CI** tests Node 16/17 though `engines` is `>= 18` (`.github/workflows/legacy.yml:33`, `package.json:83`); `ci.yml` and `legacy.yml` must be edited in step.
- **`module.parent`** is the run-as-script guard in examples; it is deprecated in current Node (`test/acceptance/` relies on it, `examples/auth/index.js:131`).
- **supertest held at 6.x** after the 7.x bump was reverted (`a419aa73`, reason unrecorded), with workarounds in tests (`test/res.location.js:143-146`).
- **Major npm bumps ignored by Dependabot**, so majors need manual PRs (`.github/dependabot.yml:19-21`).

## Testing gaps and test defects

- **7 of 25 examples have no acceptance test**: online, route-middleware, search, session, static-files, view-constructor, view-locals.
- **`test/req.fresh.js:102`** passes `toUTCString` without calling it, so the If-Modified-Since precedence is not truly tested.
- **`test/req.ip.js:51`** passes a stray second argument to supertest `.set`.
- **`test/res.location.js:133-136`** continues after the 400 branch (no `return`).
- **`test/exports.js:52-81`** mutates shared prototypes without restoring; `--check-leaks` does not catch this.
- **Order-dependent acceptance suites**: `test/acceptance/mvc.js:35-44`, `test/acceptance/resource.js:45-65`. Titles disagree with requests (`test/acceptance/mvc.js:32`, `test/acceptance/cookie-sessions.js:7`).
- **Timing/platform-sensitive specs**: `test/res.sendFile.js:256-259`, `test/express.static.js:279`, `:363`.
- **`NO_DEPRECATION`** hides new deprecations from `body-parser` and `express` in test output (`test/support/env.js:3`).
- **Nothing tests the manifest** (`files` whitelist, engines).
- **Thin cases**: `req.acceptsCharsets` and `req.acceptsLanguages` have few specs (`test/req.acceptsCharsets.js:9-60`, `test/req.acceptsLanguages.js:8-54`).
- **Charset asymmetry**: `express.text` accepts `koi8-r`, `express.urlencoded` returns 415 (`test/express.text.js:465-470`, `test/express.urlencoded.js:726-731`).
