---
title: Repository root
summary: Root package manifest, entry point, lint/format config and docs for the express npm package; the framework code itself is in lib/.
type: module
unit: _root
covers: ["*"]
coverage: full
---
# Repository root

This unit is the packaging shell of the `express` npm package (version 5.3.0, `package.json:4`). It declares what is published, the entry point that `require('express')` resolves to, the test and lint scripts, and the user-facing docs. The framework implementation is in `lib/`, which belongs to another unit.

## Responsibilities and boundaries

- **Owns:** `package.json` (dependencies, scripts, engines, publish whitelist), `index.js`, `.eslintrc.yml`, `.eslintignore`, `.editorconfig`, `.gitignore`, `Readme.md`, `History.md`, `LICENSE`.
- **Does not own:** the implementation in `lib/` (`lib/express.js`, `lib/application.js`, and so on) or the tests under `test/`. Those are other units; this unit only names them.
- **Called by:** npm consumers, through the package name. Inside the repo, the test files load the package by relative path, e.g. `test/app.js:4` (`require('..')`) and `test/Route.js:5` (`require('../')`), so they go through `index.js`, not `lib/` directly.
- **Calls out to:** only `./lib/express.js` (`index.js:11`) at runtime, plus the npm dependencies in `package.json:35-62`.

## Key files

| File | Role |
|---|---|
| `package.json` | Version (`:4`), runtime deps (`:35-62`), dev deps (`:65-80`), engines (`:82-84`), publish whitelist (`:85-90`), scripts (`:91-98`) |
| `index.js` | Entry point. Strict mode (`index.js:9`), then one line re-exporting `./lib/express.js` (`index.js:11`) |
| `Readme.md` | npm and GitHub landing page: install, quick start, contributing, team list |
| `History.md` | Changelog, newest first (`History.md:1` is 5.3.0), back to 0.0.1. Not published |
| `LICENSE` | MIT (`LICENSE:1`) |
| `.eslintrc.yml` | Lint rules. `root: true` (`.eslintrc.yml:1`), env es2022 and node (`:2-4`) |
| `.eslintignore` | Ignores `coverage` and `node_modules` only (`.eslintignore:1-2`) |
| `.editorconfig` | UTF-8, final newline, trailing whitespace trimmed (`.editorconfig:4-7`); 2-space indent for js, json, yml (`:9-11`) |
| `.gitignore` | Ignores `node_modules` (`.gitignore:2`), `package-lock.json` (`:3`), `npm-shrinkwrap.json` (`:4`), `yarn.lock` (`:10`), `coverage` and `.nyc_output` (`:13-14`) |

## Public surface

- **Package entry:** `require('express')` resolves to `index.js` (`index.js:11`). The package.json has no `main`, `exports` or `types` field, so Node uses its default entry, `index.js`. The exported API is defined in `lib/express.js`, which this unit does not read.
- **npm scripts** (`package.json:91-98`):
  - `lint` and `lint:fix` run `eslint .` (`package.json:92-93`).
  - `test` runs mocha with `--require test/support/env.js --reporter spec --check-leaks test/ test/acceptance/` (`package.json:94`).
  - `test-ci` and `test-cov` wrap `npm test` in nyc (`package.json:95-96`). `test-tap` is the TAP-reporter variant (`package.json:97`).
- **Publish surface:** only `LICENSE`, `Readme.md`, `index.js` and `lib/` are shipped (`package.json:85-90`).

## How it works

1. **Load.** A consumer's `require('express')` gets the published package. Node resolves it to `index.js`, which delegates to `lib/express.js` (`index.js:11`). This unit holds no runtime state and does no request handling.
2. **Publish.** The `files` array (`package.json:85-90`) is the only thing that decides what goes into the npm tarball. `History.md` is excluded on purpose (commit `9a7afb28`, see Decision clues).
3. **Test.** `npm test` (`package.json:94`) loads `test/support/env.js` first, then runs everything under `test/` and `test/acceptance/`. `--check-leaks` makes mocha fail on accidental globals. Test files require the package as `'..'` or `'../'` (`test/app.js:4`, `test/Route.js:5`).
4. **Lint.** `eslint .` (`package.json:92`) uses `.eslintrc.yml`. The rules that matter: `eqeqeq` with `allow-null` (`.eslintrc.yml:7`), 2-space indent with `SwitchCase: 1` (`:8`), and no unused vars except rest siblings (`:10`). `Buffer` is a restricted global, and the message says to import it from `node:buffer` (`:11-14`).

## Dependencies

- **Runtime:** 28 packages, all caret ranges (`package.json:35-62`). Examples: `body-parser ^2.4.0` (`:36`), `qs ^6.16.0` (`:55`), `router ^2.2.0` (`:57`), `send ^1.1.0` (`:58`), `finalhandler ^2.1.0` (`:46`). These are the core request, body and static-file pieces of the framework.
- **Dev:** 16 packages (`package.json:65-80`). Eight are pinned to exact versions (`after` `:65`, `cookie-parser` `:67`, `cookie-session` `:68`, `eslint` `:70`, `hbs` `:72`, `method-override` `:74`, `morgan` `:76`, `pbkdf2-password` `:78`). The rest use caret ranges, for example `connect-redis ^8.0.1` (`:66`) and `ejs ^3.1.10` (`:69`).
- **Node:** `>= 18` (`package.json:82-84`), matching `Readme.md:56`.
- **Environment variables:** none are read by files in this unit.
- **Lockfile:** `package-lock.json` and `npm-shrinkwrap.json` are git-ignored (`.gitignore:3-4`), so the transitive tree is not committed. Only the eight exact pins above are fixed in the repo.

## Invariants and gotchas

- **Publish whitelist.** A new top-level runtime file will not ship unless it is added to `files` (`package.json:85-90`). The `lib/` entry covers the whole implementation folder.
- **No `main` field.** Changing the entry file name means adding `main` (or `exports`) to `package.json`. Otherwise Node will not find it (standard Node resolution, not checked by a test in this unit).
- **Global `Buffer` is banned in lint.** Source files must `import { Buffer } from "node:buffer"` (`.eslintrc.yml:11-14`).
- **`--check-leaks` is enforced.** A test that leaks a global fails the whole `npm test` run (`package.json:94`).
- **Docs disagree with the version.** `Readme.md:93` says the generator's major version matches Express's, but `Readme.md:96` installs `express-generator@4` while the package is 5.3.0 (`package.json:4`). One of them is stale; this unit does not say which.
- **History is large and out of the package.** `History.md` runs to 3,928 lines. Its newest entries record security dependency bumps, for example `History.md:11-13` (qs and proxy-addr CVEs) and `History.md:52` (body-parser, invalid `limit` now throws).

## Tests

- This unit has no tests of its own. Tests for the package live under `test/` (unit-style, e.g. `test/app.js`, `test/Route.js`) and `test/acceptance/` (e.g. `test/acceptance/hello-world.js`), with helpers in `test/support/env.js`. These files were seen by name only; their contents were not read.
- Run them all with `npm test` (`package.json:94`). Linting is `npm run lint` (`package.json:92`).
- Nothing tests the manifest itself. The `files` whitelist, the engines field and the pins are checked by nothing in this unit.

## Decision clues

- **Eight exact devDependency pins, the rest caret.** Observation: `package.json:65,67,68,70,72,74,76,78` are exact, while `:66,69` and the rest are `^`. Possible reason: dependabot writes exact versions on some bumps. Evidence: commit `7ef98448` ("build(deps-dev): bump morgan from 1.12.0 to 1.12.1 (#7493)") is a dependabot bump that landed on an exact version. Confidence: low. This is one example; the message does not say why the pin style is used.
- **No `main` or `exports` field.** Observation: `package.json` has no entry field (search for `"main"`, `"exports"`, `"types"` returned nothing). Evidence: the history of `index.js` (`c96adf16` "Added ./index.js", `e71014f5` "perf: enable strict mode") does not mention the manifest. Confidence: unknown.
- **History.md kept out of the tarball.** Observation: `History.md` is not in the `files` list (`package.json:85-90`). Evidence: commit `9a7afb28`, message "chore: remove history.md from being packaged on publish (#6780)". Confidence: high, the intent is stated.
- **Node 18 minimum.** Observation: `package.json:83` and `Readme.md:56`. Evidence: commit `160b91cbf7`, "feat: adopt Node@18 as the minimum supported version (#5803)", whose message is marked "This is a BREAKING CHANGE". Confidence: high.
- **A devDependency bump was reverted.** Observation: `package.json:79` keeps `supertest ^6.3.0`. Evidence: commit `a419aa73` reverts `6d2df035` (supertest 6.3.0 to 7.3.0, #7494). The commit title gives no reason. Confidence: no reason on record.

## Open questions

1. Are the eight exact devDependency pins (`package.json:65,67,68,70,72,74,76,78`) deliberate, and should they match the caret style of the rest?
2. Is leaving `main` out of `package.json` intentional, or should it be declared explicitly (`main` or `exports`)?
3. Why was the supertest 7.x bump reverted in `a419aa73`? Was there a known incompatibility?
4. Is `Readme.md:96` (`express-generator@4`) intentionally kept at major 4, despite `Readme.md:93` saying the generator's major should match Express's?

## Coverage

Read all 9 files listed: `.editorconfig`, `.eslintignore`, `.eslintrc.yml`, `.gitignore`, `History.md` (all 3,928 lines, in five chunks), `LICENSE`, `Readme.md`, `index.js`, `package.json`. Commit history checked with `git log` for `package.json` and `index.js`, and full messages read for `9a7afb28`, `160b91cbf7` and `7ef98448`.

Not opened: `.npmrc`, which the scan lists as secret, and which I did not open by any route. Outside this unit I used `Glob` and `Grep` only to see who imports `index.js` and to list file names under `lib/` and `test/`; I did not read the contents of `lib/` or `test/`.
