<!-- ctx:begin -->
<!-- Managed by `ctx sync`. Edit .context/BRIEF.md, not this block. -->
## Project memory

This repository keeps a maintained knowledge base in `.context/` — what the project does, how it is built, and why. Use it instead of re-exploring the codebase.

- **Orient**: the brief below is the always-loaded summary. `.context/INDEX.md` maps every other doc; open only what the task needs.
- **Before changing code**: read the module doc for that area and the decisions that govern it — `ctx about <path>` lists both.
- **Decisions** (`.context/decisions/`): `confirmed` and `accepted` records are binding — do not contradict them without the user's agreement. `inferred` records are evidence-based hypotheses about choices nobody documented: weigh their stated confidence, treat them as cautions, and say so when a change conflicts with one.
- **Trust but verify**: memory can trail the code. `ctx status` shows what is stale. When a doc and the code disagree, the code wins and the doc gets fixed.
- **Keep it current**: when you change behavior or structure, or make a design choice, run `ctx relocate` (it re-points the citations your edits moved), update the affected docs, record the decision (`ctx playbook record`), then run `ctx sync`.

If the `ctx` command is unavailable, the knowledge base is plain markdown: read and edit it directly.

Express 5.x (`package.json:4`), the Node.js web framework, published to npm. It is a library: no server, datastore or deploy target. Consumers pass `app` to `http.createServer`. This repo is the framework source, its test suite and 25 example apps.

### Stack
- Node `>= 18` (`package.json:82-84`); CommonJS, no build step, no `main` field (`index.js:11` re-exports `lib/express.js`).
- Six source files in `lib/`; routing, static, body parsing, `send`, `finalhandler` come from npm packages (`router`, `serve-static`, `body-parser`, ...).
- Tests: Mocha + supertest 6 (`package.json:75,79`). Lint: ESLint 8 (`.eslintrc.yml`).
- CI: GitHub Actions in `.github/` (Node 18–26, Ubuntu + Windows; legacy Node 16/17 separately).

### Commands
- Install: `npm install` (lockfiles are git-ignored, `.gitignore:3-4`).
- Test all: `npm test` (`package.json:94`). Coverage: `npm run test-ci` / `test-cov`.
- One spec (unverified, derived from the script): `npx mocha --require test/support/env test/res.send.js`, from repo root.
- Lint: `npm run lint` / `npm run lint:fix`.
- Example: `node examples/<name>` (port 3000). Build: none.
- Details: `.context/operations.md`.

### Map
| Path | What lives there | Doc |
|---|---|---|
| `lib/` | app, request, response, view, utils | `.context/modules/lib.md` |
| `index.js`, `package.json`, root configs | packaging shell, scripts, lint config | `.context/modules/_root.md` |
| `examples/` | 25 sample apps, 18 reused as acceptance fixtures | `.context/modules/examples.md` |
| `test/` (`test/acceptance/`) | one spec per API method; example acceptance | `.context/modules/test/_rest-01.md`, `_rest-02.md`, `_rest-03.md`, `acceptance.md` |
| `.github/` | CI, publish, CodeQL, Scorecard, Dependabot | `.context/modules/.github.md` |

### How it fits together
- `createApplication()` returns `app`, a function that calls `app.handle` (`lib/express.js:37-39`).
- `app.handle` re-parents `req`/`res` onto per-app `app.request`/`app.response` with `Object.setPrototypeOf`, then calls `this.router.handle` (`lib/application.js:169-177`). That is the only way `req.get`, `res.send` etc. exist on native objects.
- The router is built lazily on first use (`lib/application.js:68-82`). Unhandled or errored requests go to `finalhandler` (`lib/application.js:154-157`).
- `res.render` → `app.render` → `View` → engine `__express` (`lib/response.js:897-921`, `lib/application.js:536-565`, `lib/view.js:56-88`).
- `app.set` compiles `etag`, `query parser`, `trust proxy` into functions that request code reads (`lib/application.js:363-377`).
- Mounted sub-apps inherit parent prototypes/settings on `mount` (`lib/application.js:109-122`).
- Full flows: `.context/architecture.md`.

### Rules
- Add `req`/`res` helpers to `lib/request.js` / `lib/response.js`; they propagate via the prototype swap. Do not wrap or copy the objects (D-0003, inferred).
- New setting with a derived function: default it in `defaultConfiguration()` and compile it in `app.set` (`lib/application.js:90-141`, `:363-377`; D-0007, inferred).
- Do not add routing or middleware logic inline; delegate to a small npm package (D-0001, D-0002, inferred; `lib/application.js:25-26`).
- Use `require('node:...')` for built-ins and import `Buffer` explicitly; `no-restricted-globals` enforces the latter (`.eslintrc.yml:11-14`).
- Add one spec per API method, named `test/<req|res|app>.<method>.js`, going through supertest (`test/res.send.js:14-23`).
- Run tests with `--check-leaks`; no global leaks (`package.json:94`).
- Keep exact error wording in `lib/`; many specs assert it (`test/app.render.js:113-115`).
- New runtime top-level file must be added to `files` or it will not publish (`package.json:85-90`).
- Support Node 18+; use built-ins over polyfill packages (D-0005, inferred).
- Do not re-apply the CVE-2024-51999 change without reading D-0004 and `test/req.query.js`.
- Release: a published GitHub release triggers `npm-publish.yml`; dist-tag comes from `package.json` version (D-0008, high confidence; `.github/workflows/npm-publish.yml:46-78`). Bump `version` and `History.md` by hand.

### Watch out
- `query parser: extended` calls `qs.parse` with `allowPrototypes: true` (`lib/utils.js:267-271`). The hardening patch was reverted the same day (`697547cde6`); reason unknown (D-0004).
- `lib/response.js` (~1,050 lines) holds the subtle rules: charset rewriting, 204/205/304 stripping (`lib/response.js:138-141`, `:199-211`).
- `res.redirect` misuse only deprecates (`lib/response.js:826-836`); invalid status codes throw (`:65-72`).
- Tests silence deprecations from `body-parser` and `express` via `NO_DEPRECATION` (`test/support/env.js:3`).
- supertest is held at 6.x after a reverted bump (`a419aa73`); tests contain workarounds (`test/res.location.js:143-146`).
- Dependabot ignores all semver-major bumps (`.github/dependabot.yml:19-21`); majors need manual PRs.
- `legacy.yml` tests Node 16/17 though `engines` says `>= 18`; keep it in step with `ci.yml`.
- Examples use undeclared packages (`redis`, `online`) and contain intentional insecure demo code (hard-coded secrets, plaintext logging). Do not copy it. See `.context/risks.md`.
- `.npmrc` exists and is treated as secret; do not read it.
- Unknowns (publish promotion step, reasons for several decisions): `.context/open-questions.md`.

### Go deeper
- Map of every doc: `.context/INDEX.md`
- Why things are the way they are: `.context/decisions/README.md`
- For a specific file or directory: `ctx about <path>`
<!-- ctx:end -->
