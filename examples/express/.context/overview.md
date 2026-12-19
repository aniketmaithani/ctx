---
title: Overview
summary: Express 5.3.0, the minimal Node.js web framework: what it is, who uses it, its core concepts and its state.
type: topic
---
# Overview

## What this is

Express is the web framework that many Node.js server programs are built on. A developer writes a few functions saying "when a request for this address arrives, do this"; Express receives the HTTP request, picks the matching function, and gives it convenient helpers for reading the request and writing the reply. This repository is the framework itself, published to npm as `express` at version 5.3.0 (`package.json:4`), under the MIT licence (`LICENSE:1`).

For engineers: it is a library, not a service. `require('express')` resolves to `index.js`, which re-exports `lib/express.js` (`index.js:11`). That factory returns a callable `app` function that doubles as an event emitter and settings store, and can be passed straight to `http.createServer` (`lib/express.js:37-39`). The framework is six files in `lib/`; routing, body parsing, static files, error finishing and most header helpers are delegated to separate npm packages (`router`, `body-parser`, `serve-static`, `finalhandler`, `send` and others; `lib/application.js:25-26`, `lib/express.js:15`, `lib/express.js:79`). The repository also holds a large test suite (`test/`), 25 runnable sample apps (`examples/`) and the GitHub automation that tests and publishes the package (`.github/`).

## Who uses it and how

| Actor | Journey | Entry point |
|---|---|---|
| Application developer | Create an app, add middleware and routes, listen | `express()` (`lib/express.js:36`), `app.use`, `app.get`/`app.post`, `app.listen` (`lib/application.js:190`, `:471-482`, `:598`) |
| Application developer | Parse request bodies, serve static files | `express.json/raw/text/urlencoded`, `express.static` (`lib/express.js:70-81`) |
| Application developer | Render HTML through a template engine | `app.engine`, `app.set('view engine')`, `res.render` (`lib/application.js:294`, `lib/response.js:897-921`) |
| Application developer | Send JSON, files, redirects, cookies | `res.json`, `res.sendFile`, `res.redirect`, `res.cookie` (`lib/response.js`) |
| Framework contributor | Change `lib/`, prove it with the suite | `npm test` (`package.json:94`) |
| Maintainer | Cut a release by publishing a GitHub release | `.github/workflows/npm-publish.yml:4-6` |
| Learner | Read and run a sample app | `node examples/<name>` (`Readme.md:131-146`, per `.context/modules/examples.md`) |

## Core concepts

- **Application (`app`)**: the object returned by `express()`; a function, an `EventEmitter` and a settings store at once (`lib/express.js:37-42`).
- **Middleware**: a function `(req, res, next)` run in registration order. Four-argument functions are error handlers (arity is pinned by `test/Router.js` and `test/Route.js`).
- **Route / Router**: a path plus per-method handler stack. The implementation is the external `router` package; `app.router` is created lazily (`lib/application.js:68-82`).
- **`req` and `res`**: Node's own `IncomingMessage` and `ServerResponse`, re-parented per request onto `app.request` and `app.response` so the Express methods appear (`lib/application.js:169-170`).
- **Settings**: a flat name/value store (`app.set`/`app.get`); `etag`, `query parser` and `trust proxy` are also compiled into functions at `set()` time (`lib/application.js:363-377`).
- **Mounting**: `app.use('/path', subApp)` nests apps; settings, engines and prototypes chain to the parent (`lib/application.js:109-122`, `:190-244`).
- **View**: a template name resolved to a file and handed to a registered engine (`lib/view.js`).
- **Locals**: `app.locals` and `res.locals`, merged into every render (`lib/application.js:536`).

Definitions with code locations are in [glossary](glossary.md).

## System context

Express runs inside a consumer's Node process (Node `>= 18`, `package.json:82-84`) and talks to nothing on its own. Its integrations are all in-process libraries: the dependencies listed in `package.json:34-63` (28 runtime packages). Template engines are plugged in by the consumer and must export `__express` or be registered with `app.engine` (`lib/view.js:81-87`). The only environment variable read by the framework is `NODE_ENV` (`lib/application.js:91`).

Outside the package, the repository talks to: the npm registry and Coveralls (CI), and GitHub code scanning (`.github/workflows/`). The examples additionally use Redis and, for one example, GitHub over HTTPS (`.context/modules/examples.md`).

## Current state

Active and mature. Version 5.3.0 is current (`package.json:4`, `History.md:1`); the newest changelog entries are dependency security bumps (`History.md:11-13`, `:52`). Recent commits include `43fca52d` (body-parser ^2.4.0), `1c6f1b0f` (test coverage expansion, #7112) and dependabot bumps. Release automation is recent: staged npm publish with dist-tags landed in `3ce6d0eb` (#7464).

Loose ends visible in the modules: a security-patch revert still in force (`697547cde6`), a supertest 7 bump reverted (`a419aa73`), a still-present Node 16/17 CI workflow although Node 18 is the minimum, and examples that use packages not declared in `package.json`. See [risks](risks.md) and [open questions](open-questions.md).

## History in brief

- 2009-06-26: first commit; the repository has 6,186 commits to 2026-11-03 (scan).
- `ca3c863428` (2021): Travis CI replaced by GitHub Actions.
- `160b91cbf7`: Node 18 adopted as minimum (marked BREAKING CHANGE); `e9bcdd399b` mirrors it in CI.
- `f41d09a3cf` (2014): `app.router` removed; dispatch moved into `app.handle`.
- `088856c3` (2024): legacy CI for Node 16/17 added.
- `3ce6d0eb` (2026): npm staged publish with dist-tags.
- `History.md` (3,928 lines) goes back to 0.0.1 and is deliberately not published (`9a7afb28`).
