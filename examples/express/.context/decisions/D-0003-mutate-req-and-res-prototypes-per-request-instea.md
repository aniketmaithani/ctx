---
id: D-0003
title: Mutate req and res prototypes per request instead of wrapping
summary: Express adds its methods to Node's native req/res by re-parenting them with `Object.setPrototypeOf` onto per-app prototypes in `app.handle`.
type: decision
status: inferred
confidence: low
origin: legacy
kind: architecture
affects: ["lib/application.js", "lib/express.js", "lib/request.js", "lib/response.js"]
decided: 2012-04
recorded: 2026-12-20
---
# D-0003: Mutate req and res prototypes per request instead of wrapping

## Decision

`createApplication()` makes `app.request` and `app.response` as `Object.create` of the shared prototypes (`lib/express.js:45-52`). `app.handle` then calls `Object.setPrototypeOf` on the incoming `req` and `res` (`lib/application.js:169-170`); a mounted sub-app restores the parent's prototypes when it calls `next` (`lib/application.js:230-237`). No wrapper objects exist.

## Why

1. **Historical design carried forward (most likely).** The same pattern existed with `__proto__` in 2012 (`441b3099`, 2012-04-26 "Fixed req/res proto inheritance") and moved into `app.handle` in `78e50547` (2014-07-14 "Refactor away init middleware"). Later commits only changed the *mechanism*: `6022567c` (2017-02-23) swapped `__proto__` for the `setprototypeof` module and `8cb53ea5c3` (2024-10-22, "Remove Object.setPrototypeOf polyfill") dropped the module. So the choice is older than anything recorded in the message bodies, none of which give a rationale.
2. **Per-app customisation and sub-app isolation.** Because each app has its own `request`/`response` prototype, a sub-app can extend them without leaking to the parent, and `420225f3` (2013-02-08) made settings inherit from the parent via `[[Prototype]]`. For this, but no commit states it as the goal.

Alternatives such as wrapper classes were not found in history.

## Evidence

- [code] `lib/express.js:45-52`, `lib/application.js:169-170`, `lib/application.js:230-237`
- [history] `441b3099`, `78e50547`, `6022567c`, `8cb53ea5c3`, `420225f3`
- [absence] No comment or commit body explains why prototypes are swapped rather than wrapped.

## Alternatives

Wrap `req`/`res` in new objects (would break libraries that expect the native object identity), or add methods once to `http.IncomingMessage.prototype` globally (would remove per-app isolation).

## Consequences

- `req` and `res` are the native Node objects; their identity is stable for middleware and `on-finished` style libraries.
- Code that calls `req.get` or `res.send` on objects that never passed through `app.handle` has no such methods.
- Changing prototype chains per request has a performance cost that was not measured here.

## To confirm

Was swapping prototypes chosen over wrapping for object identity, performance, or sub-app isolation? Ask Douglas Christopher Wilson or TJ Holowaychuk.
