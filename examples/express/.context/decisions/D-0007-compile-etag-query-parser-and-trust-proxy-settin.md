---
id: D-0007
title: Compile etag, query parser and trust proxy settings at set() time
summary: `app.set` stores the raw value and also a derived function (`etag fn`, `query parser fn`, `trust proxy fn`) that request code reads instead of the raw setting.
type: decision
status: inferred
confidence: low
origin: legacy
kind: api
affects: ["lib/application.js", "lib/utils.js", "lib/request.js", "lib/response.js"]
decided: 2014-05
recorded: 2026-12-20
---
# D-0007: Compile etag, query parser and trust proxy settings at set() time

## Decision

`app.set()` compiles three settings: `etag` via `compileETag`, `query parser` via `compileQueryParser`, `trust proxy` via `compileTrust` (`lib/application.js:363-377`, `lib/utils.js:130-214`). Request getters read the compiled functions (`lib/request.js:231`, `:301`). Defaults: `etag=weak`, `query parser=simple` (`lib/application.js:94-97`).

## Why

1. **Avoid re-interpreting a user-friendly setting (string, boolean, function, array) on every request (plausible).** The settings accept several forms, and compiling once turns them into one function. This is general engineering practice; no commit says it. Weak by default is traceable: `c21226aa` (2014-05-30, "improve etag control for res.send", closes #1435, #2129) introduced the `etag` setting and its `weak` default; its message gives no reason.
2. **Accretion.** Each compiler was added separately with its feature, not designed as a pattern; I did not trace the dates of the other two.

## Evidence

- [code] `lib/application.js:363-377`, `lib/utils.js:130-152`, `:162-184`, `:194-214`, `lib/request.js:231`
- [history] `c21226aa` 2014-05-30 for `etag`.
- [absence] No comment explains the compile-on-set approach.

## Consequences

- Never read `app.get('etag')`, `'query parser'` or `'trust proxy'` in new request code; read the `… fn` value.
- Mutating `app.settings` directly bypasses compilation.
- Mounted sub-apps drop an inherited `trust proxy fn` unless the child set its own (`lib/application.js:109-122`).

## To confirm

Was compile-on-set a deliberate performance choice? Ask Douglas Christopher Wilson (author of most of `lib/utils.js` history).
