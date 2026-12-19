---
id: D-0005
title: Support Node 18+ and replace polyfill dependencies with built-ins
summary: `engines` requires Node >= 18, and small helper packages were removed in favour of core APIs after that floor was set.
type: decision
status: inferred
confidence: medium
origin: deliberate
kind: dependency
affects: ["package.json", "lib/**"]
decided: 2024-08
recorded: 2026-12-20
---
# D-0005: Support Node 18+ and replace polyfill dependencies with built-ins

## Decision

`package.json:83` declares `engines` `node >= 18`. `lib/` imports core modules with the `node:` prefix (e.g. `lib/utils.js:21-22`, `lib/request.js:17`) and uses `Array.flat`, spread syntax and `node:buffer` instead of helper packages.

## Why

1. **A higher floor lets the project drop shims (best supported).** `160b91cb` (2024-08-02, "adopt Node@18 as the minimum supported version", #5803) came first; removals followed: `array-flatten` (`d106bf5324`, 2024-08-01, "Use Array.flat"), `path-is-absolute` (`09831580ec`, 2024-08-17), `setprototypeof` (`8cb53ea5c3`, 2024-10-22), `safe-buffer` (`c70197ad33`, 2024-10-27, "use node:buffer"), `methods` (`b11122be85`, 2025-01-02), `utils-merge` (`246f6f5aee`, 2025-01-08). Each commit message only states the replacement. The goal of fewer dependencies is inferred from the pattern, not quoted.
2. **Supply-chain and maintenance hygiene.** Same evidence; no commit says this.

Note `d106bf5324` is dated one day before `160b91cb`; it may have been merged from a branch.

`depd` was removed (`256a3d1527`, 2024-12-02, "unused") and re-added for redirect deprecations (`c5b8d55a6a`, 2025-07-14), so this was not blanket removal.

## Evidence

- [code] `package.json:83`, `lib/utils.js:21-22`
- [history] `160b91cb` and the removal commits above.
- [stated] `160b91cb` subject: "adopt Node@18 as the minimum supported version".
- [absence] `.github/workflows/legacy.yml` still tests Node 16/17 though `engines` excludes them (Q-006).

## Consequences

- New code may use Node 18 features but not later-only ones without raising `engines`.
- Prefer core APIs to adding micro-dependencies; the dependency list is deliberately small.
- Raising `engines` is a semver-relevant change and would need CI matrix updates in `.github/workflows/ci.yml`.

## To confirm

Was the Node 18 floor tied to a major release (Express 5) and is "prefer built-ins" a stated policy? Ask Wes Todd or Jon Church.
