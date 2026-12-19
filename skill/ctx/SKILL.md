---
name: ctx
description: Project memory for a codebase — a maintained knowledge base in .context/ covering what the project does, its architecture, per-module docs, and decision records that explain why the code is the way it is (inferred with evidence and a confidence level, or confirmed by a person). Use when the user wants to understand, document, onboard to or "init" a repository; asks why something was built a certain way; wants to plan or build a feature in a repo that has a .context/ directory; or when that memory needs refreshing after code changes. Triggers include "ctx init", "document this repo", "why is this done this way", "refresh the project memory", "record this decision".
argument-hint: "[init | refresh | feature <task> | why <question> | record <decision> | status]"
---

# ctx — project memory

`ctx` keeps a knowledge base in `.context/` so that no session has to rediscover the codebase: a brief that is always loaded, topical docs (overview, architecture, features, conventions, operations, harness, glossary, risks), one module doc per area of the code, and decision records.

The CLI does the deterministic work: scanning, mining git history, tracking staleness, checking citations. You do the reading and the reasoning, by following playbooks that the CLI prints. **The printed playbook is the source of truth — follow it instead of improvising from this summary.**

## The command

Use `ctx`. If it is not on PATH, use `{{ctx_fallback}}` in its place, everywhere below.

## What to do

Read the request, including anything typed after `/ctx`, then:

| The user wants | Do this |
|---|---|
| To set up memory for a repo, understand it, or document it ("init") | If `.context/` does not exist, run `ctx init`. Then run `ctx playbook init` and follow it. |
| To bring the memory up to date after changes ("refresh") | Run `ctx playbook refresh` and follow it. |
| To build or change something ("feature …") | Run `ctx playbook feature "<the task>"` and follow it. |
| To know why something is the way it is ("why …") | Run `ctx playbook why "<the question>"` and follow it. |
| To record a decision just made ("record …") | Run `ctx playbook record "<the decision>"` and follow it. |
| To know the state of the memory ("status") | Run `ctx status` and summarize it. |
| To confirm or correct an inferred decision | `ctx decision confirm <id> --note "<what they said>"` — or `ctx decision set <id> rejected --note "…"` and record the correct one. |
| Nothing specific, and `.context/` exists | Run `ctx status`; say what is stale and offer a refresh. |
| Nothing specific, and there is no `.context/` | Say in two sentences what `ctx init` will do, then do it. |

## While working in any repo that has `.context/`

- `.context/BRIEF.md` is the orientation; `.context/INDEX.md` maps everything else. Open only what the task needs.
- Before editing code, run `ctx about <path>` on the files you will touch. It lists the module doc and the decisions that govern them.
- Decision status carries weight. `confirmed` and `accepted` are binding: do not contradict them without the user's agreement. `inferred` records are evidence-based hypotheses: weigh their confidence, and say so when a change conflicts with one.
- When a doc and the code disagree, the code wins — then fix the doc.
- After changing behavior or making a design choice: run `ctx relocate` (it re-points the citations your edits shifted and lists the ones whose code you changed), update the affected docs, record the decision, run `ctx sync`.

## Other commands

`ctx scan` (inventory only) · `ctx check` (validate citations and structure) · `ctx relocate` (re-point citations whose code moved) · `ctx sync` (stamp freshness, regenerate indexes, update AGENTS.md / CLAUDE.md) · `ctx decision list` · `ctx analyze` (headless end-to-end run from a terminal) · `ctx help`

<!-- ctx-skill {{version}} -->
