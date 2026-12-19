---
title: Operations
summary: How to set up, test, lint, run examples, and release express; CI workflows and environment variables.
type: topic
covers: ["package.json", ".github/**", ".editorconfig", ".eslintrc.yml", ".gitignore"]
---
# Operations

Express is a library: there is nothing to deploy or operate. "Operations" here means developing, testing and releasing the package. No command below was run while writing this doc.

## Setup

- Requires Node `>= 18` (`package.json:82-84`).
- `npm install` (dev dependencies included). `package-lock.json`, `npm-shrinkwrap.json` and `yarn.lock` are git-ignored (`.gitignore:3-4`, `:10`), so installs are not reproducible beyond the eight exact devDependency pins (`package.json:65,67,68,70,72,74,76,78`).
- `.npmrc` exists but is listed as secret; its contents are not documented here.

## Commands

All defined in `package.json:91-98`:

| Command | Does |
|---|---|
| `npm test` | `mocha --require test/support/env --reporter spec --check-leaks test/ test/acceptance/` |
| `npm run test-ci` | `nyc` (excludes `examples`, `test`, `benchmarks`) around `npm test`, lcov + text reporters |
| `npm run test-cov` | same, HTML + text reporters |
| `npm run test-tap` | `npm test` with the TAP reporter |
| `npm run lint` / `lint:fix` | `eslint .` / with `--fix` |

Run one spec: `npx mocha --require test/support/env test/res.send.js` (derived from `package.json:94`; unverified). Run from the repository root, since specs use cwd-relative fixtures (`test/res.download.js:21`).

Run an example: `node examples/<name>` listens on port 3000 (`examples/auth/index.js:131-134`). Examples needing Redis (`search`, `online`, and the Redis session variant `examples/session/redis.js`) need a local Redis; `redis` and `online` are not in `package.json` (`.context/modules/examples.md`).

## Build

None. `index.js` re-exports `lib/express.js` (`index.js:11`); no compile step, no `main` field. The published tarball contains only `LICENSE`, `Readme.md`, `index.js`, `lib/` (`package.json:85-90`).

## Environment variables (names only)

| Name | Read by | Effect |
|---|---|---|
| `NODE_ENV` | `lib/application.js:91` | `production` enables `view cache`; `test` silences `logerror` (`lib/application.js:615-618`); empty falls back to `development` (`test/app.js:116-119`). Also read by examples (`examples/cookies/index.js:13`, `examples/error-pages/index.js:11`, `examples/route-map/index.js:10`). |
| `NO_DEPRECATION` | set in `test/support/env.js:3` to `body-parser,express` | Suppresses deprecation output in tests. |
| `GITHUB_OUTPUT` | `.github/workflows/npm-publish.yml:72` | Receives the computed dist-tag. |
| `NPM_DIST_TAG` | `.github/workflows/npm-publish.yml:77` | Passed to `npm stage publish --tag`. |
| `SCORECARD_TOKEN` | commented out at `.github/workflows/scorecard.yml:48` | Not active. |

No secrets are referenced by active workflow lines (`.context/modules/.github.md`).

## CI (`.github/workflows/`)

- **`ci.yml`**: on pushes to master, develop, 4.x, 5.x, 5.0 (markdown-only changes ignored), all PRs, and manual dispatch; concurrency cancels superseded runs (`.github/workflows/ci.yml:5-23`). Jobs: `Lint` (Ubuntu, `lts/*`), `test` matrix Ubuntu + Windows × Node 18–26 running `npm run test-ci` (`:44-80`), then `coverage` merges lcov artifacts and uploads to Coveralls (`:89-117`).
- **`legacy.yml`**: same shape for Node 16 and 17, no lint job, PRs only on non-Markdown changes (`.github/workflows/legacy.yml:13-33`).
- **`codeql.yml`**: `javascript` and `actions`, on master pushes, PRs, Mondays 00:00 UTC; `test` excluded (`.github/workflows/codeql.yml:20-21`, `:38`, `:51-53`).
- **`scorecard.yml`**: OpenSSF Scorecard on master pushes, Mondays, and branch-protection changes; publishes results (`.github/workflows/scorecard.yml:12-13`, `:57`).
- **`dependabot.yml`**: monthly; Actions grouped into one PR; npm updates with all semver-major bumps ignored (`.github/dependabot.yml:3-21`).

## Release

1. Bump `version` in `package.json` and update `History.md` (manual; the files show no automation).
2. Publish a GitHub release. `npm-publish.yml` runs on `release: published` (`:4-6`), installs `npm@latest` (`:33-35`), computes the dist-tag from `package.json` versus `npm view` (`:46-73`: prerelease → `next`; major ≥ registry `latest` → `latest`; lower major → `latest-<major>`), and runs `npm stage publish --tag "$NPM_DIST_TAG"` (`:75-78`).
3. A staged publish presumably needs promotion; where that happens, and how the workflow authenticates (`id-token: write`, `:21`, no token), is not in the repo. See [open questions](open-questions.md).
