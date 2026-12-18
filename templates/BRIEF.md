---
title: {{title_fm}}
summary: Always-loaded orientation for agents and newcomers
type: brief
---
<!-- ctx:stub -->
# {{name}}

<!-- guide: Write this LAST, from the finished docs. It is loaded into every agent session, so every line must earn its place: aim for 60–100 lines. `ctx check` warns past 130 lines or 7,000 bytes and refuses past 200 lines or 12,000 bytes. No history, no philosophy — orientation and rules. Start with 2–3 sentences: what this is, who uses it, what state it is in (production, prototype, mid-migration). -->

## Stack
<!-- guide: 4–8 bullets: language/runtime and version, framework, datastore, key services, test runner, deploy target. -->

## Commands
<!-- guide: Exact commands for install, run, test (everything, and a single test), lint/typecheck, build. Mark any command you did not find defined in a manifest or CI file as unverified. -->

## Map
<!-- guide: The top-level areas: path · what lives there · module doc. One row per unit that matters; group trivial ones. -->
| Path | What lives there | Doc |
|---|---|---|

## How it fits together
<!-- guide: 5–10 lines: the main runtime pieces and the path of a typical request / job / command through them, naming files. -->

## Rules
<!-- guide: The 5–12 things an agent must do or must not do here, drawn from conventions.md and from binding or high-confidence decisions. Each rule: imperative, specific, with its source (a decision id or a path). Mark a rule that rests on an inferred decision as "(inferred)". -->

## Watch out
<!-- guide: The gotchas that cost hours: fragile areas, surprising coupling, things that look wrong but are intentional. 3–8 bullets with citations. -->

## Go deeper
- Map of every doc: `.context/INDEX.md`
- Why things are the way they are: `.context/decisions/README.md`
- For a specific file or directory: `ctx about <path>`
