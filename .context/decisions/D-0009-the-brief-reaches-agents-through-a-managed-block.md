---
id: D-0009
title: The brief reaches agents through a managed block in AGENTS.md and an import in CLAUDE.md
summary: ctx sync maintains a marked block holding a short protocol and the brief in AGENTS.md; a CLAUDE.md gets the protocol and a one-line import instead of a copy. Nothing outside the markers is touched.
type: decision
status: accepted
confidence: 
origin: constraint
kind: architecture
affects: ["src/bridge.mjs", "src/files.mjs"]
decided: 2026-12-19
recorded: 2026-12-20
---
# D-0009: The brief reaches agents through a managed block in AGENTS.md and an import in CLAUDE.md

## Decision

`ctx sync` writes a marked block into `AGENTS.md` holding a short protocol and the brief itself, inlined (`src/bridge.mjs:46`). A repository that has a `CLAUDE.md` gets a block there as well, with the protocol and an `@.context/BRIEF.md` import in place of the copy, unless that file already imports `AGENTS.md` (`src/bridge.mjs:117`). A personal `CLAUDE.local.md` with no `CLAUDE.md` gets the import too (`src/bridge.mjs:123`). Text outside the markers is never altered (`src/bridge.mjs:56`), and `ctx bridge --remove` takes the blocks out again. In local mode only `CLAUDE.local.md` is written (`src/bridge.mjs:106`).

## Why

1. The maintainer's brief: keep everything in memory "so that" no agent "has to reiterate every time". Memory that an agent must remember to open is not that. The instruction file an agent loads at the start of a session is the one place it always reads.
2. `AGENTS.md` is the file most agents read, and it has no import syntax, so the brief is inlined there. Claude Code has `@path` imports, so `CLAUDE.md` gets one line and cannot drift from the brief.
3. Claude Code reads `AGENTS.md` by itself only when the repository has neither a `CLAUDE.md` nor a `CLAUDE.local.md`. That behaviour was checked against Claude Code 2.1.353 on 2026-12-19, and it is why there are three cases.
4. A marked block lets the tool keep its part of a file a team already owns, and leave the rest alone.

Source: decided by the implementing agent (Claude) while building v0.1 on 2026-12-19 and 2026-12-20, from the maintainer's brief. The maintainer has not reviewed it.

## Evidence

- [code] `src/bridge.mjs:16`: what every agent is told, in six bullets.
- [code] `src/bridge.mjs:29`: the brief as inlined: no frontmatter, no title, headings one level down.
- [code] `src/bridge.mjs:102`: nothing is wired in while the brief is still a template.
- [code] `src/files.mjs:323`: the block is left out when these files are hashed.

## Alternatives

- Generate or replace the whole file: destroys what the team wrote.
- A pointer only ("read .context/BRIEF.md"): relies on the agent following it in every session, and costs a tool call each time.
- A session-start hook that injects the brief: Claude Code only, and it needs a user-level setting. It is offered for one line of freshness instead (`ctx status --hook`).

## Consequences

- The brief is paid for in every session, so it has a budget and a hard limit (`src/check.mjs:13`).
- `AGENTS.md` carries a copy of the brief and is rewritten on every sync. Edit `.context/BRIEF.md`, never the block.
- If Claude Code changes how it treats `AGENTS.md`, `writeBridges` is the one place to adapt.
- Local mode reaches Claude Code only: other agents have no personal, untracked instruction file to import from.
