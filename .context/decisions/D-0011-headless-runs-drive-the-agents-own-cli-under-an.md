---
id: D-0011
title: Headless runs drive the agent's own CLI under an allow-list and check the outcome themselves
summary: ctx analyze runs each phase as a separate non-interactive session of claude, codex or any command that reads a prompt, limits what Claude Code may do, and counts a step as done only when its docs are written.
type: decision
status: accepted
confidence: 
origin: deliberate
kind: architecture
affects: ["src/analyze.mjs"]
decided: 2026-12-19
recorded: 2026-12-20
---
# D-0011: Headless runs drive the agent's own CLI under an allow-list and check the outcome themselves

## Decision

`ctx analyze` runs four phases, five in a repository large enough to have areas (`src/analyze.mjs:15`), as separate non-interactive sessions of an agent's command line: `claude -p`, `codex exec`, or any command that reads a prompt on standard input (`src/analyze.mjs:47`). It prints a plan and writes nothing until the run is confirmed (`src/analyze.mjs:304`). Claude Code is started in `acceptEdits` mode with an explicit list of allowed tools (`src/analyze.mjs:59`). A step counts as done only when the docs it was meant to write are no longer templates; the agent's exit code and its closing message are not proof (`src/analyze.mjs:330`). Every file outside `.context/` is hashed before and after, and any difference is reported (`src/analyze.mjs:371`).

## Why

1. Driving the command line the user already has means their login, their billing, their choice of model and their permission system. No API key enters the tool (D-0002).
2. One session per unit, then one per later phase, keeps each context small, lets mapping run in parallel, and makes a run resumable: finished work is skipped the next time.
3. Unattended agents report success they have not achieved. Checking the artefact instead of the claim was needed from the first test against a stub agent, and it is also what makes resuming correct.
4. An unattended agent with write access should be able to do the task and nothing else. Hence the allow-list, permission mode `acceptEdits` and not a bypass, and the report of anything touched outside `.context/`.

Source: decided by the implementing agent (Claude) while building v0.1 on 2026-12-19 and 2026-12-20. The maintainer has not reviewed it.

## Evidence

- [code] `src/analyze.mjs:222` and the line under it: what "done" means for the two middle phases.
- [code] `src/analyze.mjs:279`: `--map-model` gives the mapping sessions, which do most of the reading, a model of their own.
- [code] `src/analyze.mjs:102`: a session past its time limit is terminated, then killed.
- [history] Full runs with Claude Code on 2026-12-20 against a small test repository completed all four phases under this allow-list; the agent reported two denied calls (`git -C` and an absolute path to `ctx`) and worked around both.

## Alternatives

- Bypass permissions altogether: the simplest thing that works, and more power than an analysis run has any use for.
- One long session for everything: the context fills on any real repository.
- The agent SDK or the API: see D-0002.

## Consequences

- Each session is billed to the user's account. The plan states how many there will be before anything starts.
- "Done" is tied to the stub markers. A playbook that changes what "written" means has to stay in step with `decisionsDone` and `synthPending`.
- Codex and custom commands get no allow-list from `ctx`; Codex runs in its own `workspace-write` sandbox.
- The Claude adapter depends on flags of the `claude` command (`--allowedTools`, `--disallowedTools`, `--permission-mode`). If that interface changes, it breaks here and only here.
