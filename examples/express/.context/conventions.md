---
title: Conventions
summary: How code, tests, examples and CI are actually written in this repository, with a citation and a consistency note for each.
type: topic
---
# Conventions

Consistency notes come from the module docs and the spot checks named; there is no repo-wide audit.

## Code (`lib/`)

- **CommonJS, strict mode, `var` plus `require`.** `index.js:9` enables strict mode; `lib/utils.js:15-21` uses `var x = require(...)`. A few newer lines use `const` (`lib/utils.js:22`). Mixed, `var` dominant. ESLint does not enforce either (`.eslintrc.yml`).
- **Buffer imported, never global.** `const { Buffer } = require('node:buffer')` (`lib/utils.js:22`), enforced by `no-restricted-globals` (`.eslintrc.yml:11-14`). Holds in `lib/` and tests (`test/res.send.js:4`). The lint message says `import`, but files use `require`.
- **`node:` prefix for built-ins.** `require('node:http')`, `node:querystring` (`lib/utils.js:15`, `:21`). Holds in the modules read; older files may differ.
- **Prototype methods on `app`, `req`, `res`.** Methods are assigned onto exported prototype objects (`res.json = function json(obj)`, `lib/response.js:236`) and reach native objects by `Object.setPrototypeOf` (`lib/application.js:169-170`). Universal in `lib/`.
- **Delegate to small npm packages** rather than inline logic (`lib/application.js:25-26`, `lib/express.js:15`, `:79`). Universal.
- **Settings read by name via `app.get`/`this.app.get`**, with derived functions compiled in `app.set` (`lib/application.js:363-377`).
- **Misuse: deprecate, don't reject** for `res.redirect` arguments (`lib/response.js:826-836`) but **throw** for invalid status codes (`lib/response.js:65-72`). Not uniform; each follows its own history (`c5b8d55a6a`, `723b5451`).
- **Null-prototype maps for user-keyed stores**: `settings`, `engines`, `cache` (`lib/application.js:62-64`).

## Formatting and lint

- 2-space indent, `eol-last`, `no-trailing-spaces`, `eqeqeq` with `allow-null`, `no-unused-vars` ignoring args (`.eslintrc.yml:6-10`); editor settings in `.editorconfig:4-11`. Semicolons are not enforced and are mixed even within a file (`test/res.send.js:3-5` has both).
- Lint runs on the whole repo including `test/` and `examples/` (`package.json:92`, `.eslintignore` ignores only `coverage` and `node_modules`).

## Tests

- **One spec file per API method**, named after it: `test/res.send.js`, `test/req.ip.js`, `test/app.use.js`. Strong.
- **Spec shape**: build `express()`, mount one handler, `request(app).get(...).expect(...)` (`test/res.send.js:14-23`). Assertions go through HTTP, not internals; exceptions are `Route`/`Router` specs calling `dispatch`/`handle` on plain objects (`test/Route.js:9-14`, `test/Router.js:23-28`).
- **Shared assertions** live in `test/support/utils.js` (`shouldHaveBody`, `shouldNotHaveHeader`, `shouldSkipQuery`). Used by many specs, not all.
- **Error strings are asserted exactly** (`test/app.render.js:113-115`, `test/express.text.js:298`); changing wording breaks specs.
- **Invalid input becomes a 500 in tests**: handler throws, spec expects 500 (`test/res.status.js:119-202`).
- **Version gates inline**: QUERY method skipped below Node 22 (`test/support/utils.js:79-85`).
- **Global leaks fail the run** via `--check-leaks` (`package.json:94`).

## Examples

- Each example is a directory with `index.js` exporting the app and listening only under `if (!module.parent)` (`examples/auth/index.js:131-134`) with `/* istanbul ignore next */` above. 19 of 26 entry files export; two do not guard `listen` (`examples/session/redis.js:38`, `examples/static-files/index.js:38`).
- Examples require the package root `require('../..')`, except two (`examples/route-map/index.js:8`, `examples/route-middleware/index.js:7`).
- Fake data as module-level arrays (`examples/mvc/db.js:5-16`).

## Commits, history and dependencies

- **Conventional-style prefixes** (`feat:`, `fix:`, `ci:`, `test:`, `build(deps):`, `docs:`, `deps:`) in recent history (e.g. `43fca52d`, `6389ae5e`, `1c6f1b0f`); older history is untyped (`c96adf16` "Added ./index.js"). Recent only.
- **Changelog** in `History.md`, newest first, not published (`9a7afb28`).
- **Dev dependencies**: eight exact pins, the rest caret (`package.json:65,67,68,70,72,74,76,78`). Runtime deps are all caret (`package.json:35-62`).
- **Actions pinned to commit SHAs** with version comment (`.github/workflows/ci.yml:30`); Dependabot moves them.
- **Tests, lint and `npm install`** in CI, not `npm ci` (`.github/workflows/ci.yml:71`).
