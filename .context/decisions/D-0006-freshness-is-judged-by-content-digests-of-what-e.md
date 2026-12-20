---
id: D-0006
title: Freshness is judged by content digests of what each doc covers
summary: Each doc declares the paths it describes; sync stores a digest of their contents, and status compares. Whole-repository docs go up for review on any change.
type: decision
status: accepted
confidence: 
origin: deliberate
kind: architecture
affects: ["src/status.mjs", "src/kb.mjs", "src/sync.mjs"]
decided: 2026-12-19
recorded: 2026-12-20
---
# D-0006: Freshness is judged by content digests of what each doc covers

## Decision

A doc declares the code it describes: `covers` globs, or `affects` on a decision. At sync a digest of those files' contents is stored per doc in `.context/state.json` (`src/kb.mjs:151`, `src/sync.mjs:170`). `ctx status` recomputes it, and a different digest makes the doc `stale`. A doc that declares nothing but summarizes the whole repository (the brief, the overview, the architecture) goes to `review` on any change (`src/kb.mjs:144`). A doc whose own text changed since its stamp is `unsynced` (`src/status.mjs:77`).

## Why

1. Content, not time and not commits. Timestamps are reset by a checkout. A commit range says nothing about uncommitted work, which is where an agent usually stands when it asks. A digest of file contents is right in a dirty tree, a fresh clone and a new worktree, and it works without git.
2. A scope per doc keeps a refresh proportional to the change: one edited file marks the docs that cover it and no others.
3. Docs about the whole repository cannot be tied to paths, and trusting them forever would be worse. `review` asks for a look without claiming they are wrong.

Source: decided by the implementing agent (Claude) while building v0.1 on 2026-12-19 and 2026-12-20. The maintainer has not reviewed it.

## Evidence

- [code] `src/kb.mjs:140`: the three cases.
- [code] `src/status.mjs:13`: naming the files that changed, from the local baseline when there is one, otherwise from git.
- [code] `src/sync.mjs:173`: a sync normally runs before the commit that contains it, so the files that were uncommitted at that moment are recorded; without them a clone would misread the synced commit.
- [code] `src/files.mjs:323`: `AGENTS.md` and `CLAUDE.md` are hashed without the block that sync itself writes, so syncing does not make anything stale.

## Alternatives

- Diff against the synced commit: wrong whenever the sync came before the commit, which is the normal order. Kept only as the fallback for naming changed files.
- File modification times: reset by clone and checkout.
- Re-verify everything every session: the cost the tool exists to remove.

## Consequences

- A module doc must declare `covers`; the scaffold sets it from the unit. A decision without `affects` can never be flagged, and `ctx check` warns about it.
- After any edit to a doc, `ctx sync` has to run, or the doc shows as `unsynced`.
- Stamping a doc whose code changed while its text did not is an assertion that it still holds. Sync says so out loud (`src/sync.mjs:169`).
