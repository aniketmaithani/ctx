---
title: Harness
summary: No agent harness is committed; describes the Mocha/supertest test harness, ESLint tooling and what an agent can verify here.
type: topic
covers: ["package.json", ".eslintrc.yml", ".eslintignore", ".editorconfig", "test/support/**", "test/fixtures/**", ".github/workflows/ci.yml"]
---
# Harness

## Agent harness

None committed. The scan found no `CLAUDE.md`, `AGENTS.md`, rules, skills, hooks or MCP configuration. (`ctx sync` may add a managed block to `AGENTS.md`/`CLAUDE.md`; that is the tool's output, not the project's.)

## Test harness

- **Runner**: Mocha, with `supertest` for HTTP and `after` for callback counting (`package.json:65`, `:75`, `:79`). Command: `npm test` (`package.json:94`). Flags: `--require test/support/env` (sets `NODE_ENV=test`, `NO_DEPRECATION=body-parser,express`; `test/support/env.js:2-3`), `--check-leaks`, spec reporter.
- **Layout**: `test/*.js` is one file per API method (app, req, res, Route, Router, express.* middleware, utils, view); `test/acceptance/*.js` has 18 files that load `examples/*` apps; `test/support/` has `env.js`, `tmpl.js` (a `$name.path` template engine), `utils.js` (assertion helpers, `shouldSkipQuery`); `test/fixtures/` holds files and templates read by name from many specs.
- **No HTTP port is bound**: `request(app)` drives the app directly; examples avoid `listen` under `if (!module.parent)`.
- **Coverage**: `nyc` via `test-ci`/`test-cov`, excluding `examples`, `test`, `benchmarks` (`package.json:95-96`); CI merges per-job lcov and sends it to Coveralls (`.github/workflows/ci.yml:89-117`).
- **Needs**: Node >= 18; no services for the main suite. Run from repo root.
- **Shared state to know**: tests run in one mocha process. `test/exports.js:52-81` mutates shared prototypes without restoring; `examples/mvc` and `examples/resource` keep in-memory state that acceptance specs depend on (`test/acceptance/mvc.js:35-44`, `test/acceptance/resource.js:45-65`). Order matters in those files.
- **Version gates**: QUERY method specs skip below Node 22 (`test/support/utils.js:79-85`).
- **Timing- and platform-sensitive specs**: sendFile socket-error specs (`test/res.sendFile.js:256-259`), over-long path in `test/express.static.js:279`, `:363`.

## Developer tooling

- **ESLint** (`.eslintrc.yml`, `.eslintignore`): `eslint .`; rules listed in [conventions](conventions.md). `eslint` is an exact-pinned devDependency (`package.json:70`).
- **EditorConfig** (`.editorconfig:4-11`): UTF-8, final newline, 2-space indent for js/json/yml.
- **No** type checker, formatter (Prettier), pre-commit hooks, task runner or dev container in the files listed.
- **Dependabot** and **CodeQL** are described in [operations](operations.md).

## What an agent can verify by itself

- `npm run lint`: static style check of the whole repo.
- `npm test`: the full behavioural net (library, response/request helpers, 18 example apps). Local, no network or services. Duration not measured here.
- `npx mocha --require test/support/env <file>`: a single spec, for tight loops.
- `npm run test-cov`: coverage report locally.

Cannot be verified locally: the Windows leg and Node 16/17/19–26 legs of CI (`.github/workflows/ci.yml:44-49`, `.github/workflows/legacy.yml:33`); publish workflow behaviour (`npm stage publish`, branch protection, which checks are required); the seven examples with no acceptance tests (online, route-middleware, search, session, static-files, view-constructor, view-locals), which also need Redis or the network in some cases. Behaviour implemented in `router`, `body-parser`, `send`, `serve-static` is tested here only through Express, and exact error strings can change on a dependency bump.
