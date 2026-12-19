---
id: D-0001
title: Delegate routing to the external router package
summary: Express keeps no routing code of its own; `app.router` is a lazily created `Router` from the separate `router` package.
type: decision
status: inferred
confidence: medium
origin: deliberate
kind: architecture
affects: ["lib/application.js", "lib/express.js", "package.json", "test/Router.js", "test/Route.js"]
decided: 2015-07-06
recorded: 2026-12-20
---
# D-0001: Delegate routing to the external router package

## Decision

`lib/application.js:25-26` requires `router`; the app's `router` is a lazy getter that creates a `Router` (`lib/application.js:68-82`). `lib/express.js` re-exports `Route` and `Router` from that package. `lib/` has no `router/` directory.

## Why

1. **Reuse and independent release of the routing core (most likely).** `cec5780d` (2015-07-06, Douglas Christopher Wilson, "Use router module for routing", closes #2411) deleted the in-tree router directory (`index`, `layer` and `route` files, about 1,000 lines) and added one dependency in `package.json`. The commit message gives no reason, so this is inferred. For: it moved the code out intact and swapped it for a dependency, which looks like extraction. Against: nothing found.
2. **Leftover of an earlier design.** The in-tree router was itself the 2014 rewrite that dropped Connect (`f41d09a3cf`, Roman Shtylman). Its message explains the middleware/route split but not the later extraction.

The reason behind #2411 was not read.

## Evidence

- [code] `lib/application.js:25-26`, `lib/application.js:68-82`
- [history] `cec5780d` 2015-07-06 removes `lib/router/*`.
- [history] `f41d09a3cf` 2014-01-25 "remove app.router and refactor middleware processing": introduced the in-tree Router/Route used until 2015 (message quoted: "Connect is no longer used to process the middleware stack").
- [absence] No design doc or comment in the repo states why routing was extracted.

## Alternatives

Keep routing in-tree (the state until `cec5780d`). Depend on Connect (removed by `1396e0855d`, see [D-0002](D-0002-no-connect-dependency-middleware-split-into-pack.md)).

## Consequences

- Routing behaviour (path matching, `Layer`, param handling, `app.all`/OPTIONS `Allow`) is fixed by the `router` package version; bugs there are fixed outside this repo. `test/Router.js` and `test/Route.js` test the dependency through Express.
- Changes to routing semantics are a dependency bump, not a `lib/` edit.
- The lazy getter reads `case sensitive routing` and `strict routing` on first access (`lib/application.js:68-82`); see Q-012.

## Changing it

Re-inlining would need the package source and keeping `Router`/`Route` exports (`lib/express.js`), which are public API.

## To confirm

Why was routing extracted in `cec5780d` (#2411)? Ask Douglas Christopher Wilson (author).
