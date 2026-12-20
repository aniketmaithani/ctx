---
title: Overview
summary: ctx is a dependency-free Node CLI that gives a repository a maintained memory in .context/ (docs, decision records, a brief that agents load) and keeps it honest against the code
type: topic
---
# Overview

## What this is

`ctx` gives a code repository a written memory. Pointed at a repository, it takes stock of the files, the stack, the test and agent setup and the git history, and prepares a folder, `.context/`, for documentation that mostly does not exist yet: what the project does, how it is built, how each area works, and why it was built that way. A coding agent (Claude Code, Codex or another) does the reading and the writing, following instructions that `ctx` prints. From then on every agent session starts from that memory instead of rediscovering the codebase, and `ctx` reports when the code has moved on and the memory has not.

For engineers: a command-line tool in plain Node, ES modules, no dependencies (`package.json:12`, D-0001). Everything it does is deterministic file and git work; it calls no model itself (D-0002). The one place it starts an agent is `ctx analyze`, which runs the Claude Code or Codex CLI as a child process and pipes a rendered playbook into it (`src/analyze.mjs:77`).

## Who uses it and how

| Who | Journey | Entry point |
|---|---|---|
| A developer setting it up | `node bin/ctx.mjs setup` installs a launcher and the `/ctx` skill | `src/setup.mjs:35` |
| A developer in a repository | `ctx init` scans, scaffolds `.context/` and prints what to do next | `src/cli.mjs:114` |
| A coding agent in a session | `/ctx init` or `ctx playbook <name>`: follow the printed playbook, write docs and decision records | `src/playbooks.mjs:133` |
| A developer who wants it unattended | `ctx analyze` plans the phases, asks once, then runs one agent session per step | `src/analyze.mjs:230` |
| Any agent, in every session | reads the brief from the block that `ctx sync` keeps in `AGENTS.md` / `CLAUDE.md` | `src/bridge.mjs:93` |
| Anyone, after the code changed | `ctx status`, `ctx relocate`, `ctx check`, `ctx sync` | `src/status.mjs:46`, `src/cli.mjs:245`, `src/check.mjs:43`, `src/sync.mjs:150` |
| An agent about to edit a file | `ctx about <path>`: the docs and decisions that govern it | `src/decisions.mjs:82` |

## Core concepts

- **Knowledge base**: the `.context/` folder of a target repository (`src/files.mjs:7`). Markdown with frontmatter, committed with the code (D-0003).
- **Brief**: `BRIEF.md`, the one page loaded into every agent session.
- **Topical docs**: the ten fixed docs listed in `TOPICS` (`src/kb.mjs:11`).
- **Unit** and **module doc**: the scan partitions the readable files into units by directory under a token budget; each unit gets one doc under `modules/` (D-0010).
- **Decision record**: one file per decision, `decisions/D-<number>-<slug>.md`. It says what was decided, the ranked hypotheses for why, the evidence, and how it is known: `status`, `confidence`, `origin` (D-0004).
- **Stub**: a scaffolded doc that still carries the stub marker; it counts as not written (`src/kb.mjs:43`).
- **Playbook**: instructions for an agent, rendered with this repository's facts (`src/playbooks.mjs:12`).
- **Signals**: decision evidence mined without a model: decision-flavoured commits, dependency changes, rationale comments, structural anomalies (`src/signals.mjs:308`).
- **Citation**: a backticked `path:line` in a doc. `ctx check` verifies that it resolves; `ctx sync` fingerprints the cited line (D-0005, D-0007).
- **Freshness**: a doc is fresh while the content digest of the files it covers equals the one stamped at the last sync (D-0006).
- **Bridge**: the managed block in `AGENTS.md` / `CLAUDE.md` that carries the brief to agents (D-0009).

Definitions are in `glossary.md`.

## System context

`ctx` talks to three things, all of them local:

- **The file system** of the target repository: read through one indexing pass (`src/files.mjs:296`), written only under `.context/` and inside the managed block of the bridge files. Files that look like secrets are listed and never opened (D-0008).
- **git**, optional and read-only, through one wrapper (`src/util.mjs:51`). Without it there is no history to mine and a directory walk replaces `ls-files`.
- **An agent CLI**, for `ctx analyze` only: `claude`, `codex`, or any command given with `--agent-cmd` (`src/analyze.mjs:47`, D-0011).

There is no network access, no database and no service.

## Current state

Version 0.1.0 (`package.json:3`), not released, MIT-licensed. The test suite passes on Node 18.12, 20.12, 22.23, 24.21 and 26.1 on macOS, and CI runs it on Ubuntu and macOS with Node 18 to 24. `ctx analyze` has been run end to end with a real agent twice: on a small test repository, and on Express, whose unedited result and measured cost are published in `examples/express/`. This knowledge base is the tool's third real use, on itself. Every record in `decisions/` was decided by the agent that built the tool and is waiting for the maintainer's review.

## History in brief

The git history adds the tool one module or doc at a time; its messages say what each commit adds, not why. The reasons are in `decisions/`, and what happened to this knowledge base is in `journal.md`.
