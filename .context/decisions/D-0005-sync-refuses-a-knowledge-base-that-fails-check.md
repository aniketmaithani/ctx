---
id: D-0005
title: Sync refuses a knowledge base that fails check
summary: ctx sync is the only operation that stamps docs as current, and it runs ctx check first; a citation that does not resolve stops it.
type: decision
status: accepted
confidence: 
origin: deliberate
kind: process
affects: ["src/sync.mjs", "src/check.mjs"]
decided: 2026-12-19
recorded: 2026-12-20
---
# D-0005: Sync refuses a knowledge base that fails check

## Decision

`ctx sync` is the only operation that stamps docs as describing the current code, and it runs the check first: any error stops it (`src/sync.mjs:154`). Errors include a cited line past the end of its file (`src/check.mjs:147`), a bare file name that has to be written from the repository root (`src/check.mjs:160`), a hash that is not a commit in this repository (`src/check.mjs:210`), a credential-shaped string, and a brief past its hard limit (`src/check.mjs:14`). `--force` overrides.

## Why

1. Agents invent citations, and a wrong `path:line` reads exactly like a right one. Checking mechanically what can be checked is the cheapest defence there is. Making the stamp depend on it gives "fresh" in `ctx status` a meaning: its citations resolve.
2. The gate sits at sync rather than at write time because the docs are written in pieces, by several agents, in any order. One point that everything passes before it counts keeps the rule simple.
3. Lines past the end of a file and unknown commits were warnings in the first version. They became errors on 2026-12-20 because a warning does not stop a sync, and an agent in a hurry does not read warnings.

Source: decided by the implementing agent (Claude) while building v0.1 on 2026-12-19 and 2026-12-20. The maintainer has not reviewed it.

## Evidence

- [code] `src/sync.mjs:150`: the order of operations, with both gates.
- [code] `src/check.mjs:43`: every rule.
- [code] `src/check.mjs:204`: the commit check stands down where it cannot be trusted.

## Alternatives

- Warn and continue: leaves the judgement to the party least likely to exercise it.
- Verify meaning as well as existence (does the cited line support the claim?): needs a model. It is left to the `finalize` playbook, which has the agent re-read a sample of its own claims, and to review.

## Consequences

- A doc cannot be stamped with a dangling citation. Agents cite paths from the repository root, with real line numbers.
- Docs that are history are exempt from file checks, since the code they cite is expected to change: the journal, and superseded or rejected decisions. Commit hashes are checked everywhere.
- The check proves that a citation points somewhere, never that the claim is true. D-0007 covers what happens to a citation after the code moves on.
