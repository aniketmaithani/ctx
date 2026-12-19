---
title: Architecture
summary: How Express composes one callable app from lib/ plus delegated npm packages, and how a request, a render and a release travel through it.
type: topic
---
# Architecture

## Shape

Express is an in-process library with no runtime topology of its own: no server, datastore or queue. The consumer's Node process creates an HTTP server and hands it the `app` function (`lib/application.js:598`, `lib/express.js:37-39`). All framework code is six files in `lib/` (see [lib module](modules/lib.md)); the packaging shell is `package.json` + `index.js` ([root module](modules/_root.md)).

```mermaid
flowchart LR
  consumer["Consumer code / Node http server"] -->|"app(req,res)"| app["app (lib/express.js, lib/application.js)"]
  app -->|"handle: re-parent req/res"| proto["app.request / app.response (lib/request.js, lib/response.js)"]
  app -->|"this.router.handle"| router["router package (Router, Route)"]
  router --> mw["User middleware and routes"]
  mw --> bp["body-parser: json raw text urlencoded"]
  mw --> st["serve-static"]
  mw -->|"res.render"| view["lib/view.js View"]
  view --> eng["Template engine (__express)"]
  mw -->|"res.sendFile / download"| send["send package"]
  app -->|"no route matched / error"| fh["finalhandler"]
  utils["lib/utils.js: etag, query parser, trust proxy"] --> app
  utils --> proto
  tests["test/ + test/acceptance/"] -.->|"require('..')"| app
  examples["examples/"] -.->|"require('../..')"| app
```

## Components

| Component | Responsibility | Where |
|---|---|---|
| Entry | Re-export the factory | `index.js:11` |
| Factory | `createApplication()`: build `app`, per-app `request`/`response` prototypes, re-export middleware and constructors | `lib/express.js:36-81` |
| Application | Settings, `use`, `route`, verbs, `engine`, `render`, `listen`, `handle` | `lib/application.js` |
| Request prototype | Header access, negotiation, `query`, `protocol`, `ip`, `host`, `fresh` | `lib/request.js` |
| Response prototype | `send`, `json`, `jsonp`, `sendFile`, `download`, `redirect`, `cookie`, `format`, `render` | `lib/response.js` |
| View | Resolve template file, load engine, force async callback | `lib/view.js` |
| Utils | ETag, query-parser and trust-proxy compilers, charset helpers | `lib/utils.js` |
| Delegated packages | Routing (`router`), error finishing (`finalhandler`), static (`serve-static`), parsing (`body-parser`), file streaming (`send`) | `lib/application.js:25-26`, `lib/express.js:15`, `:79`, `lib/response.js:31` |
| Examples | 25 sample apps; 18 reused as acceptance fixtures | [examples module](modules/examples.md) |
| Tests | Mocha + supertest against the public surface | `test/`, `test/acceptance/` |
| Automation | CI, publish, CodeQL, Scorecard, Dependabot | `.github/` ([module](modules/.github.md)) |

## Key flows

### 1. Boot

1. `createApplication()` makes `app` as a function that calls `app.handle` (`lib/express.js:37-39`).
2. It mixes in `EventEmitter` and the application prototype (`:41-42`) and sets `app.request` / `app.response` to `Object.create` of the shared `req`/`res` prototypes, each carrying a back-reference to `app` (`:45-52`).
3. `init()` creates `cache`, `engines`, `settings` and calls `defaultConfiguration()` (`lib/application.js:59-66`), which sets `etag=weak`, `query parser=simple`, `subdomain offset=2`, `trust proxy=false`, the `view` class, `views`, JSONP callback name, and `view cache` when `NODE_ENV` is `production` (`:91-99`, `:134-140`).

### 2. A request

1. Node calls `app(req, res)` → `app.handle` (`lib/express.js:37-38`).
2. `handle` picks the callback or a `finalhandler` whose errors go to `logerror` (silent when `env` is `test`) (`lib/application.js:154-157`, `:615-618`).
3. Sets `X-Powered-By` if enabled (`:160-162`), cross-links `req.res`/`res.req` (`:165-166`).
4. `Object.setPrototypeOf` re-parents `req` and `res` onto `app.request`/`app.response` (`:169-170`). This is the only reason `req.get` or `res.send` exist on native objects.
5. Creates `res.locals` (`:173-175`) and delegates to `this.router.handle` (`:177`); the router is built lazily on first access (`:68-82`).
6. User middleware runs. A body parser (`express.json` etc.) fills `req.body`; a handler calls `res.send`/`res.json`/…
7. If nothing responds, or `next(err)` is called, `finalhandler` writes the 404 or error response.

### 3. Sending a body (`res.send`)

`res.send` (`lib/response.js:126-222`): strings get a `utf-8` charset and default `text/html` (`:136-145`); objects go to `res.json` (`:156`); computes length and ETag (`:162-193`); sets `Content-Length` only if no `Transfer-Encoding` (`:182-184`); a fresh request becomes 304 (`:196`, using `req.fresh` at `lib/request.js:469-486`); 204/205/304 strip body and entity headers (`:199-211`); HEAD sends no body (`:213-219`).

### 4. Rendering

`res.render` → `app.render` → `View` → engine:
1. `res.render` puts `res.locals` in `opts._locals` and calls `app.render` with a default send callback (`lib/response.js:897-921`).
2. `app.render` merges `app.locals`, `_locals`, options in that order (`lib/application.js:536`), reuses a cached `View` when `view cache` is on (`:539-546`), else builds `new View` (`:550-556`) and fails with `Failed to lookup view` if no path resolves (`:558-565`).
3. `View` takes the extension from the name or `view engine`, `require`s the engine's `__express` if unregistered (`lib/view.js:56-88`), resolves `<name><ext>` then `<name>/index<ext>` (`:104-123`, `:169-187`).
4. `View#render` defers the callback with `process.nextTick` (`:153`); engine exceptions are caught in `tryRender` (`lib/application.js:625-631`).

### 5. Mounting a sub-app

`app.use(path, subApp)` detects an app by `fn.handle` and `fn.set` (`lib/application.js:221`), sets `mountpath`/`parent` (`:226-227`), wraps it so the parent's prototypes are restored on `next` (`:230-237`), emits `mount` (`:240`). The `mount` listener chains the child's `request`, `response`, `engines`, `settings` to the parent's and drops an inherited `trust proxy` function unless the child set its own (`:109-122`).

### 6. Release

A GitHub release `published` event runs `.github/workflows/npm-publish.yml`: install npm latest, an inline script derives the dist-tag from `package.json` version versus registry `latest` (prerelease → `next`; major ≥ latest → `latest`; lower major → `latest-<major>`), then `npm stage publish --tag` (`.github/workflows/npm-publish.yml:33-78`). Promotion of a staged package is not visible in the repo ([open questions](open-questions.md)).

## Data and state

Express itself persists nothing. State lives in: the per-app `settings`, `engines`, `cache` objects created with `Object.create(null)` (`lib/application.js:62-64`); the view cache (`app.cache`); `app.locals`; and per-request `res.locals`. Examples keep fake data in module-level arrays or Redis ([examples](modules/examples.md)).

## Cross-cutting concerns

- **Settings compile at `set()`**: `etag`, `query parser`, `trust proxy` store a derived function that request code reads (`lib/application.js:363-377`, `lib/request.js:231`, `:301`).
- **Security hardening in `lib/`**: JSONP callback sanitising and `/**/` prefix (`lib/response.js:290`, `:302-304`), `json escape` setting (`:1033-1047`), HTML-escaped redirect body (`:848`), `sendFile` requires absolute path or `root` (`:396-398`).
- **Deprecation**: `depd` is used for `res.redirect` argument misuse (`lib/response.js:826-836`); tests silence it via `NO_DEPRECATION=body-parser,express` (`test/support/env.js:3`).
- **Error handling**: delegated to `finalhandler`; `logerror` skips logging in test env.
- **No logging, auth or config layer** beyond `NODE_ENV`.

## Boundaries and constraints

- Public surface is exactly what `lib/express.js` exports plus prototype methods; there is no `main`/`exports` field (`package.json`, see [root](modules/_root.md)), and the publish whitelist is `LICENSE`, `Readme.md`, `index.js`, `lib/` (`package.json:85-90`).
- Tests and examples consume the package only through `require('..')` / `require('../..')` (two examples import `lib/express` directly: `examples/route-map/index.js:8`, `examples/route-middleware/index.js:7`).
- Pinned strings: tests assert exact error messages from `lib/` and from `body-parser`, so wording changes break tests ([test modules](modules/test/_rest-02.md)).

## How to extend

- **New `req`/`res` helper**: add it to `lib/request.js` or `lib/response.js`; it appears automatically through the prototype swap. Add a `test/req.*.js` or `test/res.*.js` spec.
- **New setting**: default it in `defaultConfiguration()` (`lib/application.js:90-141`); if a derived function is needed, compile it in `app.set` (`:363-377`) and add the compiler to `lib/utils.js`.
- **New template engine**: no framework change; register with `app.engine(ext, fn)` or export `__express`.
- **New runtime dependency**: add to `package.json` dependencies; `files` already ships all of `lib/`.
- **New top-level runtime file**: must be added to `files` (`package.json:85-90`) or it will not publish.
