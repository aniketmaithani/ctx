---
id: D-0002
title: No Connect dependency; middleware split into packages
summary: Express no longer builds on Connect; body parsing and static serving come from standalone packages re-exported by `lib/express.js`.
type: decision
status: inferred
confidence: medium
origin: legacy
kind: dependency
affects: ["lib/express.js", "lib/application.js", "package.json"]
decided: 2014-02-15
recorded: 2026-12-20
---
# D-0002: No Connect dependency; middleware split into packages

## Decision

`lib/express.js` re-exports `json`, `raw`, `text`, `urlencoded` from `body-parser` (`lib/express.js:15`, `:70-81`) and `static` from `serve-static` (`lib/express.js:79`). Error and 404 responses come from `finalhandler` (`lib/application.js:154`). Session, cookie parsing, logging and similar middleware are not bundled; examples install them separately.

## Why

1. **Break the coupling to Connect's release cycle and stack (stated in part).** `f41d09a3cf` (2014-01-25, Roman Shtylman) says "Connect is no longer used to process the middleware stack" and moved dispatch into Express's own Router. `1396e0855d` (2014-02-15) "remove last pieces of connect dependency" copied `patch.js` and bundled `static`, and in `package.json` swapped `connect` for `body-parser`, `cookie-parser`, `static-favicon`, `express-session` and `morgan`. The messages state *what* but not *why*; the motive is inferred.
2. **Legacy of a 2011 setup.** `b3cab31cf7` (2011-10-05) had added `connect@2.x`; Express 3 was layered on it. The split is the undoing of that layering rather than a fresh design.

Of the packages added in `1396e0855d`, `static-favicon` was later removed (`3d6b4ba013`, "update example dependencies"); `morgan` and `cookie-parser` remain only as exact-pinned entries used by examples (see the pinned-dependencies anomaly).

## Evidence

- [code] `lib/express.js:15`, `lib/express.js:79`, `lib/application.js:154`
- [history] `b3cab31cf7` 2011-10-05 adds connect; `f41d09a3cf` 2014-01-25; `1396e0855d` 2014-02-15 removes it.
- [stated] "Connect is no longer used to process the middleware stack" (`f41d09a3cf`).
- [absence] No document explaining the motive for leaving Connect.

## Alternatives

Stay on Connect (the status quo until 2014). Bundle all middleware in-tree.

## Consequences

- Features like sessions or CSRF are never added to `lib/`; apps install them. Adding middleware to the core would reverse this.
- Body-parser behaviour (including error messages pinned by tests) is controlled by the dependency version; see the architecture note on pinned strings.
- Error handling goes through `finalhandler`, which `app.handle` wires up (`lib/application.js:154-157`).

## To confirm

Why did Express leave Connect in early 2014? Ask Roman Shtylman or TJ Holowaychuk (authors of the commits).
