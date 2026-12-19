---
title: Features
summary: Catalog of Express's observable features, each tied to its entry point, code path, pinning tests and status.
type: topic
---
# Features

Status key: **complete** = implemented and pinned by tests; **delegated** = behaviour lives in an npm dependency, Express only wires it. Nothing in `lib/` is dead as far as the module docs show; they did not run the code.

| Feature | Entry point | Code path | Tests | Status |
|---|---|---|---|---|
| App creation and settings | `express()`, `app.set/get/enable/disable` | `lib/express.js:36`, `lib/application.js:351`, `:420-465` | `test/config.js`, `test/app.js` | complete |
| Settings compiled to functions (`etag`, `query parser`, `trust proxy`) | `app.set` | `lib/application.js:363-377`, `lib/utils.js:130-214` | `test/config.js:42-45`, `test/utils.js` | complete |
| Middleware and path mounting | `app.use` | `lib/application.js:190-244` | `test/app.use.js` | complete |
| Sub-app mounting, `mount` event, setting inheritance | `app.use(path, app)` | `lib/application.js:109-122`, `:221-240` | `test/app.js:26-72`, `test/config.js:82-140` | complete |
| Verb routing and `app.all` | `app.get/post/…`, `app.all`, `app.route` | `lib/application.js:471-503`, `:256` | `test/app.router.js`, `test/app.all.js`, `test/app.route.js` | complete; routing engine is the external `router` package |
| Route parameters | `app.param`, `req.params` | `lib/application.js:322` | `test/app.param.js` | complete (call-once-per-value semantics) |
| Body parsing | `express.json/raw/text/urlencoded` | `lib/express.js:70-81` | `test/express.json.js`, `.raw.js`, `.text.js`, `.urlencoded.js` | delegated to `body-parser` |
| Static files | `express.static` | `lib/express.js:79` | `test/express.static.js` | delegated to `serve-static` |
| Request helpers | `req.get`, `accepts*`, `range`, `is`, `query`, `ip`, `host`, `hostname`, `protocol`, `secure`, `subdomains`, `xhr`, `fresh/stale` | `lib/request.js:63-511` | `test/req.*.js` (22 files) | complete |
| Trust proxy | `trust proxy` setting | `lib/application.js:370-377`, `lib/request.js:298-422` | `test/req.ip.js`, `req.host.js`, `req.protocol.js`, … | complete |
| Response bodies | `res.send`, `res.json`, `res.jsonp`, `res.sendStatus` | `lib/response.js:126-222`, `:1026-1050`, `:290-304` | `test/res.send.js`, `res.json.js`, `res.jsonp.js`, `res.sendStatus.js` | complete |
| Status and headers | `res.status`, `set`, `get`, `append`, `type`, `vary`, `links`, `location` | `lib/response.js:65` and following | `test/res.status.js`, `res.set.js`, … | complete; `res.status` throws on invalid codes (`lib/response.js:65-72`) |
| Cookies | `res.cookie`, `res.clearCookie` | `lib/response.js:715-748` | `test/res.cookie.js`, `res.clearCookie.js` | complete; `clearCookie` ignores caller `expires`/`maxAge` (`:717-719`) |
| Redirects | `res.redirect` | `lib/response.js:821-848` | `test/res.redirect.js` | complete; bad arguments are deprecated, not rejected (`:826-836`) |
| File sending and downloads | `res.sendFile`, `res.download`, `res.attachment` | `lib/response.js:375-486`, `:609` | `test/res.sendFile.js`, `res.download.js`, `res.attachment.js` | complete (streaming by `send`) |
| Content negotiation | `res.format`, `req.accepts*` | `lib/response.js:574` | `test/res.format.js`, `test/req.accepts*.js` | complete |
| Conditional GET (304) | automatic in `res.send` | `lib/response.js:196`, `lib/request.js:469-486` | `test/req.fresh.js`, `test/res.send.js` | complete |
| Template rendering | `app.engine`, `app.render`, `res.render`, `app.locals`, `res.locals` | `lib/application.js:294`, `:522-575`, `lib/response.js:897-921`, `lib/view.js` | `test/app.render.js`, `test/res.render.js`, `test/view.js` | complete; custom `view` constructor supported |
| View caching | `view cache` setting | `lib/application.js:138-140`, `:539-546` | `test/app.render.js` | complete; on by default only when `NODE_ENV=production` |
| Server start | `app.listen` | `lib/application.js:598-606` | `test/app.listen.js` | complete; HTTP only |
| Exports and prototypes | `Router`, `Route`, `application`, `request`, `response` | `lib/express.js:62-81` | `test/exports.js` | complete |
| Sample apps | `node examples/<name>` | `examples/` | `test/acceptance/*.js` | 18 of 25 tested; 7 untested (online, route-middleware, search, session, static-files, view-constructor, view-locals) |
| CI, publish, scans | GitHub events | `.github/workflows/*` | n/a | complete; see [operations](operations.md) |

## Notes on behaviour that surprises

- `app.get(name)` with one argument reads a setting; with more it registers a route (`lib/application.js:473-476`).
- `res.json` sets `application/json` only when no type is set (`lib/response.js:245-247`) and then calls `res.send(body)` (`:249`) with a string, so `res.send` appends `charset=utf-8` (`:141`). That is why specs assert `application/json; charset=utf-8` (`test/res.json.js:45`). Why the charset-removal change (`138d74ae`) was reverted (`6cf6c8b918`) is unrecorded; see [open questions](open-questions.md).
- Setting `query parser` to `false` gives an empty `req.query` (`lib/request.js:233-236`).
- `extended` query parsing allows prototype keys (`lib/utils.js:267-271`); see [risks](risks.md).
