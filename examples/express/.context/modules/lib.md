---
title: lib
summary: Express core: app object and settings, request/response prototype extensions, view lookup, and shared helpers.
type: module
unit: lib
covers: ["lib/**"]
coverage: full
---
# lib

`lib/` is the whole of Express's runtime. `index.js:11` re-exports `lib/express.js`, which builds one callable application: a function that is also an event emitter and a router facade, with `app.request` and `app.response` prototypes layered over Node's `http.IncomingMessage` and `http.ServerResponse`. Everything a user calls on `app`, `req` or `res` is defined in these six files.

## Responsibilities and boundaries

- **Owns:** the application object and its settings store (`lib/application.js`), the `req` and `res` prototype extensions (`lib/request.js`, `lib/response.js`), view resolution and rendering (`lib/view.js`), and small helpers such as ETag, query-parser and trust-proxy compilation (`lib/utils.js`).
- **Delegates routing** to the external `router` package: `lib/application.js:25-26` requires it and the app's `router` is a lazy getter that creates a `Router` (`lib/application.js:68-82`).
- **Delegates** request handling to `finalhandler` (`lib/application.js:154`), HTTP caching to `fresh` and `etag`, file streaming to `send` (`lib/response.js:31`, `lib/response.js:405`), body parsing and static serving to `body-parser` and `serve-static` (`lib/express.js:15`, `lib/express.js:77-81`).
- **Callers:** `index.js:11` (the package entry) and the examples and tests. Inside the unit, `lib/express.js` wires `application`, `request` and `response` together (`lib/express.js:18-21`, `lib/express.js:41-52`).

## Key files

| File | Role |
|---|---|
| `lib/express.js` | Factory `createApplication()`; mixes in the app prototype and creates the per-app request and response prototypes; re-exports middleware and constructors. |
| `lib/application.js` | `app` prototype: `init`, settings (`set`/`enable`/…), `use`, `handle`, `engine`, `render`, `listen`, and the verb delegators. |
| `lib/request.js` | `req` prototype: header access, content negotiation, `query`, `protocol`, `ip`, `host`, `fresh`/`stale`. |
| `lib/response.js` | `res` prototype: `send`, `json`, `jsonp`, `sendFile`, `download`, `redirect`, `cookie`, `format`, `render`, and the `sendfile` pipe helper. |
| `lib/view.js` | `View` class: resolves a template name to a file (`<name>.<ext>` or `<name>/index.<ext>`) and calls the engine. |
| `lib/utils.js` | ETag generators, `compileETag`, `compileQueryParser`, `compileTrust`, `setCharset`, `normalizeType`. |

## Public surface

- `createApplication()` — `lib/express.js:36`, the default export of the package via `index.js:11`.
- Middleware and constructors exported from `lib/express.js:70-81`: `json`, `raw`, `text`, `urlencoded` (from `body-parser`), `static` (from `serve-static`), `Route`, `Router`, plus `application`, `request` and `response` prototypes (`lib/express.js:62-64`).
- App methods: `use` (`lib/application.js:190`), `route` (`:256`), `engine` (`:294`), `param` (`:322`), `set` (`:351`), `enabled`/`disabled`/`enable`/`disable` (`:420-465`), `all` (`:494`), `render` (`:522`), `listen` (`:598`), and one method per Node HTTP verb (`:471-482`). `app.get(name)` with one argument returns a setting (`:473-476`).
- `req`: `get`/`header` (`lib/request.js:63`), `accepts*` (`:127-187`), `range` (`:214`), `is` (`:269`), and getters `query`, `protocol`, `secure`, `ip`, `ips`, `subdomains`, `path`, `host`, `hostname`, `fresh`, `stale`, `xhr` (`:230-511`).
- `res`: `status` (`lib/response.js:65`), `links`, `send`, `json`, `jsonp`, `sendStatus`, `sendFile`, `download`, `type`, `format`, `attachment`, `append`, `set`/`header`, `get`, `clearCookie`, `cookie`, `location`, `redirect`, `vary`, `render`.
- Settings read by name: `etag`, `query parser`, `trust proxy`, `subdomain offset`, `view`, `views`, `view engine`, `view cache`, `json escape`, `json replacer`, `json spaces`, `jsonp callback name`, `case sensitive routing`, `strict routing`, `x-powered-by` (defaults at `lib/application.js:90-141`, reads at `lib/response.js:239-241`, `lib/response.js:271`, `lib/application.js:75-76`).

## How it works

**Boot.** `createApplication()` makes a function `app` (`lib/express.js:37-39`), copies `EventEmitter` and the `application` prototype onto it (`:41-42`), creates `app.request` and `app.response` as `Object.create` of the `req`/`res` prototypes with `app` set on each (`:45-52`), then calls `init()` (`:54`). `init()` creates empty `cache`, `engines`, `settings` maps and runs `defaultConfiguration()` (`lib/application.js:59-66`), which sets `x-powered-by`, `etag` = `weak`, `query parser` = `simple`, `subdomain offset` = 2, `trust proxy` = false (`lib/application.js:94-99`); the `view` class, `views` = `resolve('views')` and the JSONP callback name (`:134-136`); and enables `view cache` when `NODE_ENV` is `production` (`:91`, `:138-140`).

**Settings compile into functions.** `app.set()` stores the raw value and, for three keys, also stores a compiled function: `etag` → `etag fn` via `compileETag` (`lib/application.js:364-366`, `lib/utils.js:130-152`); `query parser` → `query parser fn` via `compileQueryParser` (`:367-369`, `lib/utils.js:162-184`); `trust proxy` → `trust proxy fn` via `compileTrust` (`:370-377`, `lib/utils.js:194-214`). Request getters read the compiled functions, not the raw values (`lib/request.js:231`, `:301`, `:341`, `:358`, `:419`).

**Per request.** The Node server calls `app(req, res)`, which calls `app.handle` (`lib/express.js:37-38`). `handle` (`lib/application.js:152-178`):
1. Uses the given callback or a `finalhandler` whose errors go to `logerror` (`:154-157`); `logerror` prints unless `env` is `test` (`:615-618`).
2. Sets `X-Powered-By: Express` when enabled (`:160-162`).
3. Cross-links `req.res` and `res.req` (`:165-166`).
4. Swaps both objects' prototypes to `app.request` / `app.response` with `Object.setPrototypeOf` (`:169-170`) — this is how `req.get`, `res.send` etc. become available on the native objects.
5. Creates `res.locals` if absent (`:173-175`) and hands off to `this.router.handle` (`:177`).

**Mounting a sub-app.** `app.use(path, subApp)` (`lib/application.js:190-244`) detects an app by duck typing (`fn.handle` and `fn.set`, `:221`), sets `mountpath` and `parent` (`:226-227`), wraps it in a router layer that restores the parent's prototypes when the sub-app calls `next` (`:230-237`), then emits `mount` (`:240`). The `mount` listener (`lib/application.js:109-122`) drops inherited `trust proxy` functions when the parent has one, and makes the child's `request`, `response`, `engines` and `settings` prototype-chain to the parent's.

**Rendering.** `res.render` (`lib/response.js:897-921`) puts `res.locals` in `opts._locals` (`:911`) and calls `app.render` with a default callback that sends the string (`:914-920`). `app.render` (`lib/application.js:522-575`) merges `app.locals`, `_locals` and the options in that order (`:536`), sets `cache` from `view cache` unless given (`:539-541`), reuses a cached `View` by name (`:544-546`, `:568-570`), otherwise constructs `new View(name, …)` (`:550-556`) and fails with "Failed to lookup view" if `view.path` is empty (`:558-565`). `View` (`lib/view.js:52-95`) takes the extension from the name or from `view engine` (`:56-73`), loads `require(ext).__express` when the engine is not registered (`:75-88`), then resolves the file (`lib/view.js:104-123`, `:169-187`: first `<name><ext>`, then `<name>/index<ext>`). `View#render` forces the callback to be async even when the engine calls back synchronously (`lib/view.js:133-159`, `process.nextTick` at `:153`). Exceptions thrown by the engine are caught in `tryRender` (`lib/application.js:625-631`).

**Sending.** `res.send` (`lib/response.js:126-222`) picks encoding from the body type (strings get `utf-8` charset on `Content-Type`, or `text/html` by default, `:136-145`; objects go to `res.json`, `:156`; `null` becomes empty, `:149-150`). It computes length and conditionally an ETag (`:162-193`), sets `Content-Length` only when no `Transfer-Encoding` header is present (`:182-184`), turns a fresh request into 304 (`:196`), strips body and entity headers for 204, 304 and 205 (`:199-211`), and skips the body for `HEAD` (`:213-219`). `res.json` serializes via `stringify` (`:1026-1050`, HTML-escaping `<>&` when `json escape` is set, `:1033-1047`), and `res.jsonp` sanitises the callback name to `[\]\w$.` (`:290`) and wraps the body with a `/**/` prefix (`:302-304`).

**Fresh and stale.** `req.fresh` (`lib/request.js:469-486`) only applies to `GET`, `HEAD` and `QUERY`, and only when the response status is 2xx or 304; it compares the request's `if-none-match`/`if-modified-since` headers with the response's `ETag` and `Last-Modified` via the `fresh` package. `res.send` relies on this to set 304 (`lib/response.js:196`).

**Files.** `res.sendFile` (`lib/response.js:375-417`) requires an absolute path unless `root` is given (`:396-398`), URI-encodes the path (`:401`), copies `etag` from the app setting (`:404`), builds a `send` stream (`:405`) and pipes it with the local `sendfile` helper (`:924-1012`). `res.download` (`:437-486`) sets `Content-Disposition` and delegates to `sendFile`.

## Dependencies

- **Internal:** `lib/application.js` needs `lib/view.js` and `lib/utils.js` (`lib/application.js:18-23`); `lib/express.js` needs `application`, `request` and `response` (`:18-21`).
- **External, declared in `package.json:34-63`:** `router`, `finalhandler`, `once` (`lib/application.js:25-26`); `body-parser`, `serve-static` (`lib/express.js:15`, `:79`); `send`, `http-errors`, `depd`, `on-finished`, `cookie`, `cookie-signature`, `content-disposition`, `statuses`, `encodeurl`, `escape-html`, `vary`, `mime-types` (`lib/response.js:15-35`); `accepts`, `type-is`, `fresh`, `range-parser`, `parseurl`, `proxy-addr` (`lib/request.js:16-23`); `etag`, `content-type`, `qs` (`lib/utils.js:16-20`).
- **Node built-ins:** `node:http`, `node:path`, `node:querystring`, `node:net`, `node:buffer` (e.g. `lib/utils.js:21-22`, `lib/request.js:17`). Engines require Node `>= 18` (`package.json:82-84`).
- **Environment variables:** `NODE_ENV` only, read in `lib/application.js:91`.
- **Peer expectations:** template engines must export `__express` or be registered with `app.engine` (`lib/view.js:81-87`).

## Invariants and gotchas

- **Prototype swapping is the mechanism.** `req` and `res` are not Express objects; they get Express methods only because `app.handle` re-parents them (`lib/application.js:169-170`) and mounted sub-apps restore them (`:233-234`). Code that calls `req.get` or `res.send` on objects that never went through `handle` will not have them.
- **Content-Length versus Transfer-Encoding.** The comment at `lib/response.js:180-181` says both cannot be present; the guard is at `:182-184`. The commit `18e5985b8a` ("add Content-Length header only if Transfer-Encoding is not present") is the change that introduced it.
- **Settings are compiled at `set()` time.** Changing `etag`, `query parser` or `trust proxy` after requests have been served changes behavior only through the recompiled `… fn` values (`lib/application.js:363-377`). Setting `query parser` to `false` makes `req.query` an empty object (`lib/request.js:233-236`).
- **Trust proxy inheritance.** A hidden symbol records whether `trust proxy` was defaulted (`lib/application.js:47`, `:102-105`, `:374-377`). A sub-app whose `trust proxy` was never set drops the parent's function on mount (`:111-115`). This is commented as back-compat (`:101`).
- **Ranges are inclusive.** `lib/request.js:204` warns that `Range: users=0-3` means four items; the parse itself is delegated to `range-parser` (`lib/request.js:217`).
- **JSONP hardening is intentional.** The `/**/` prefix and the `typeof` guard exist for "Rosetta Flash JSONP abuse" according to the comment at `lib/response.js:302-303`; callback names are stripped to a safe character set at `:290`.
- **`res.json` does not add a charset.** It sets `application/json` only when no type is set (`lib/response.js:245-247`), while `res.send` appends `charset=utf-8` to string bodies (`:141`). The revert `6cf6c8b918` ("Revert 'remove charset from json responses'") is in history; see Decision clues.
- **`res.clearCookie` silently overrides options.** It forces `expires` to the epoch and deletes `maxAge` (`lib/response.js:717-719`), with no deprecation call in `lib/` (the only `deprecate(` calls are at `lib/response.js:827`, `:831`, `:835`). See Decision clues.
- **Extended query parsing allows prototype keys.** `parseExtendedQueryString` passes `allowPrototypes: true` to `qs.parse` (`lib/utils.js:267-271`). `simple` (the default, `lib/application.js:97`) uses `querystring.parse` (`lib/utils.js:172`).
- **`res.redirect` argument shuffle.** With two arguments the first is status and the second URL (`lib/response.js:821-824`); with one argument the status stays 302. Missing URL, non-string URL and non-number status are only deprecated, not rejected (`:826-836`) — commit `c5b8d55a6a`.
- **`res.send` mutates the body type.** A string body with an existing `Content-Type` gets its charset rewritten via `setCharset` (`lib/response.js:138-141`) and `res.set('Content-Type', …)` runs the value through `mime.contentType` (`:678-683`), so the header you read back may differ from what you set.
- **Forced asynchrony in views.** `View#render` wraps synchronous engine callbacks in `process.nextTick` (`lib/view.js:139-156`), so a `res.render` callback never runs synchronously even for a synchronous engine.
- **`app.listen` callback.** The final callback argument is wrapped in `once` and also registered as the server's `error` listener (`lib/application.js:601-605`).

## Tests

Tests live in `test/` at the repository root, not in `lib/`. Files that exercise this unit include `test/app.js`, `test/app.render.js`, `test/app.use.js`, `test/view.js`, `test/utils.js`, `test/res.send.js`, `test/res.json.js`, `test/res.cookie.js`, `test/res.clearCookie.js`, `test/res.redirect.js`, `test/res.sendFile.js`, `test/req.fresh.js`, `test/req.range.js`, `test/req.protocol.js` and `test/req.ip.js` (names from a file listing; contents not opened). The full suite is `npm test` (`package.json:94`), which runs mocha over `test/` and `test/acceptance/`. A single file can be run with `npx mocha --require test/support/env test/res.send.js` (not executed here).

## Decision clues

- **Lazy router creation** — `lib/application.js:68-82` builds the `Router` on first access, reading `case sensitive routing` and `strict routing` at that moment. Possible reason: settings set after `init` are honoured. No comment or commit found in the files read; unresolved.
- **Trust-proxy inheritance symbol** — `lib/application.js:47-49`, `:102-105`, `:374-377`, explained as back-compat by the comment at `:101`. The comment is the only evidence read; the original change was not traced.
- **Revert of charset removal from JSON** — `6cf6c8b918` ("Revert 'remove charset from json responses. Closes #1631'"). Code: `res.json` sets `application/json` with no charset (`lib/response.js:245-247`). The revert message gives no reason; the reason for the original removal lives in the #1631 discussion, which was not read.
- **Revert of a CVE patch** — `697547cde6` ("Revert 'sec: security patch for CVE-2024-51999'"), with only the "This reverts commit" line as body. The extended query parser still uses `allowPrototypes: true` (`lib/utils.js:268-270`). Whether the revert was deliberate for compatibility is not stated in the commit; this is a clue to resolve, not a finding.
- **Deprecation notice for `clearCookie` not present in `lib/`** — commit `f42b160bbc` says it "add[s] deprecation notice for res.clearCookie maxAge/expires" and adds tests. `lib/response.js:715-721` contains no `deprecate` call, and `grep` for `deprecate(` in `lib/` only finds `:827`, `:831`, `:835`. Either the notice was removed later or lives elsewhere; not checked beyond `lib/`.
- **Deprecate-not-reject in `redirect`** — `c5b8d55a6a` ("feat: add deprecation warnings for redirect arguments undefined"), code at `lib/response.js:826-836`. Consistent with a staged migration; the reason is inferred from the commit title only.
- **`req.socket` over `req.connection`** — commit `89f198c6a5` ("lib: use req.socket over deprecated req.connection"); code uses `this.socket` at `lib/request.js:298`, `:422`. Explicit in the commit message.
- **Very large response file** — `lib/response.js` is 1,050 lines, the largest in the unit; no comment explains the size. Nothing further read into it.

## Open questions

- Was the `res.clearCookie` deprecation notice from `f42b160bbc` meant to be emitted from `lib/response.js`, and if so was it removed later? (Maintainer answer needed: the commit adds tests but `lib/response.js:715-721` has no notice.)
- Why was the CVE-2024-51999 patch reverted in `697547cde6`, and is `allowPrototypes: true` at `lib/utils.js:268-270` the intended state?
- Is the lazy creation of the router at `lib/application.js:68-82` intentional, i.e. must `case sensitive routing` and `strict routing` be final before first use?
- Why does `res.json` omit a charset while `res.send` adds one to string bodies (`lib/response.js:245-247`, `:141`)? Is it the outcome of #1631 as referenced by `6cf6c8b918`?

## Coverage

Read all six files in `lib/` in full: `lib/application.js` (631 lines), `lib/express.js` (81), `lib/request.js` (527), `lib/response.js` (1,050, in two chunks of 520 and 530 lines), `lib/utils.js` (271), `lib/view.js` (205). Also read `index.js` and `package.json` for the entry point and dependencies. Searched the repository for callers of `lib/` (Grep over `index.js`, `examples/`, `test/`) and listed `test/*.js` by name only; no test file was opened. Git: read the full messages of `697547cde6`, `18e5985b8a`, `6cf6c8b918`, `f42b160bbc`, `c5b8d55a6a`, `89f198c6a5`. The other history clues in the unit notes were not checked beyond their subject lines (not read at all), so none is relied on for a claim. Coverage: full.
