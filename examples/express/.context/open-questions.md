---
title: Open questions
summary: Unresolved questions about Express design and process that only a maintainer can answer.
type: topic
---
# Open questions

## Unanswered

- [ ] **Q-001** (security) Why was the CVE-2024-51999 patch reverted in `697547cde6`, and is `allowPrototypes: true` at `lib/utils.js:267-271` the intended state? — _Why it matters:_ apps using `query parser: extended` are exposed to prototype keys. _Likely knows:_ author of `697547cde6`.
- [ ] **Q-002** (release) How does `npm stage publish` authenticate (OIDC via `id-token: write`, or a token), and who promotes a staged package? — _Why it matters:_ the release process is not reproducible from the repo. _Likely knows:_ author of `3ce6d0eb`.
- [ ] **Q-003** (deps) Why was the supertest 7.3.0 bump reverted in `a419aa73`, and is 6.x pinned for good? — _Why it matters:_ test helpers work around 6.x encoding and `..` handling (`test/res.location.js:143-146`). _Likely knows:_ author of `a419aa73`.
- [ ] **Q-004** (api) Was the `res.clearCookie` deprecation notice from `f42b160bbc` meant to appear in `lib/response.js:715-721`, and was it removed? — _Why it matters:_ the documented behaviour and the code disagree.
- [ ] **Q-005** (api) Why was charset removal from JSON responses (`138d74ae`) reverted in `6cf6c8b918`, and is `charset=utf-8` on JSON the intended contract? — _Why it matters:_ `test/res.json.js:45` pins it.
- [ ] **Q-006** (ci) Is `legacy.yml` (Node 16/17) meant to stay, and until when? — _Why it matters:_ `engines` excludes those versions (`package.json:83`). _Related:_ `088856c3`.
- [ ] **Q-007** (ci) Which jobs (`Lint`, the Node matrix, `coverage`) are required checks in branch protection, and why does `ci.yml` use `npm install` rather than `npm ci` (`.github/workflows/ci.yml:71`)?
- [ ] **Q-008** (packaging) Is omitting `main`/`exports` from `package.json` intentional? Are the eight exact devDependency pins (`package.json:65,67,68,70,72,74,76,78`) deliberate?
- [ ] **Q-009** (docs) Is `express-generator@4` at `Readme.md:96` intentionally kept despite `Readme.md:93`?
- [ ] **Q-010** (examples) Are `redis` and `online` deliberately absent from `package.json`? Does `require('connect-redis')(session)` (`examples/session/redis.js:13`) work with `^8.0.1`? Should the 7 untested examples get acceptance tests?
- [ ] **Q-011** (examples) Should `examples/route-map` and `examples/route-middleware` import the package root instead of `lib/express`; is `./examples/pages` (`examples/route-middleware/index.js:45`) a removed directory? Should `module.parent` move to `require.main === module`?
- [ ] **Q-012** (routing) Is the lazy router creation (`lib/application.js:68-82`) intentional, i.e. must `case sensitive routing` and `strict routing` be final before first use? Should `app.all` be excluded from the OPTIONS `Allow` header (`test/app.options.js:34-50`)?
- [ ] **Q-013** (tests) Are the test defects intended or bugs: `test/req.fresh.js:102` (uncalled `toUTCString`), `test/req.ip.js:51` (stray argument), `test/res.location.js:133-136` (no return after 400), `test/exports.js:52-81` (prototypes not restored)?
- [ ] **Q-014** (tests) Which bug do the 6000-handler specs (`test/Route.js:16`, `test/Router.js:91`) guard, and is `express.static.length === 2` (`test/exports.js:22-25`) meant as a contract?
- [ ] **Q-015** (parsers) Is the `koi8-r` difference between `express.text` and `express.urlencoded` intended (`test/express.text.js:465-470`, `test/express.urlencoded.js:726-731`)?
- [ ] **Q-016** (architecture) Why was routing extracted into the `router` package in `cec5780d` (#2411)? — _Why it matters:_ settles whether routing semantics are meant to evolve outside this repo. _Likely knows:_ Douglas Christopher Wilson. _Related:_ D-0001
- [ ] **Q-017** (architecture) Why did Express leave Connect in early 2014 (`f41d09a3cf`, `1396e0855d`)? — _Why it matters:_ tells whether bundling middleware again is ruled out. _Likely knows:_ Roman Shtylman. _Related:_ D-0002
- [ ] **Q-018** (architecture) Was swapping `req`/`res` prototypes (`lib/application.js:169-170`) chosen over wrapping for identity, performance or sub-app isolation? — _Why it matters:_ constrains any redesign of `app.handle`. _Likely knows:_ Douglas Christopher Wilson. _Related:_ D-0003
- [ ] **Q-019** (api) Is compile-on-`set()` for `etag`, `query parser` and `trust proxy` (`lib/application.js:363-377`) a deliberate pattern for new settings? _Likely knows:_ Douglas Christopher Wilson. _Related:_ D-0007
- [ ] **Q-020** (deps) Is "prefer Node built-ins over micro-dependencies" a stated policy behind the 2024-25 removals (`160b91cb` onward)? _Likely knows:_ Wes Todd, Jon Church. _Related:_ D-0005

## Answered
