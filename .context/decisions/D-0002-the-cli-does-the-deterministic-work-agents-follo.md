---
id: D-0002
title: The CLI does the deterministic work; agents follow playbooks it prints
summary: ctx never calls a model. It scans, validates and tracks, and prints instructions rendered with the repository's facts; the agent the user already runs does the reading and writing.
type: decision
status: accepted
confidence: 
origin: deliberate
kind: architecture
affects: ["src/playbooks.mjs", "playbooks/**", "skill/**", "src/analyze.mjs"]
decided: 2026-12-19
recorded: 2026-12-20
---
# D-0002: The CLI does the deterministic work; agents follow playbooks it prints

## Decision

`ctx` contains no model call. It inventories the repository, mines its history, tracks freshness, validates citations and renders instructions. An agent does the reading and the writing by running `ctx playbook <name>` and following the output (`src/playbooks.mjs:133`). The playbooks are files in the tool (`playbooks/*.md`, named in `src/playbooks.mjs:12`), rendered at call time with the facts of the repository in front of them; none of their text is copied into the target repository. The installed skill is a routing table that says so (`skill/ctx/SKILL.md:11`). The headless driver feeds the same playbooks to the agent's own command line (`src/analyze.mjs:323`).

## Why

1. The maintainer's brief asks for memory that Claude, Codex "or any of the agents" can reuse. Anything that can run a shell command and read its output can follow a playbook, so one set of instructions serves them all, with no API key and no vendor SDK.
2. Inventories, digests, citation checks and id allocation are exact and cheap in code, and slow and unreliable in a prompt. The agent's budget goes to reading and judging.
3. Instructions that live in the tool improve for every repository at once. Copied into each `.context/`, they would stay at the version that repository was initialised with.
4. Rendering at call time lets an instruction carry facts: the unit's file list, its history, the clues that concern it, the right spelling of the command.

Source: decided by the implementing agent (Claude) while building v0.1 on 2026-12-19 and 2026-12-20, from the maintainer's brief. The maintainer has not reviewed it.

## Evidence

- [code] `src/playbooks.mjs:39`: the shared ground rules are spliced into each playbook when it is rendered.
- [code] `src/util.mjs:289`: a placeholder with no value throws, so a playbook cannot silently lose a fact.
- [code] `src/analyze.mjs:47`: the only agent-specific code, three adapters that build a command line.
- [absence] Searched `src/` for `fetch(`, `http.request` and `api.anthropic`: none. The tool makes no network request.

## Alternatives

- Call a model API from the CLI: the tool would own the agent loop, need credentials and pick a vendor. Rejected at the outset; the brief names two agents.
- An MCP server over the knowledge base: more to install and keep running, for the same reach as a shell command and markdown files. Not built.
- Copy the playbooks into each repository as prompts or slash commands: rejected for reason 3.

## Consequences

- What agents do is changed by editing `playbooks/*.md`, or the facts `renderPlaybook` passes. The skill and the bridge block stay thin and point at the playbooks.
- Playbook wording is behaviour. Tests pin the rendered text where a phrase matters, and each round of running the tool on itself has ended in playbook edits.
- The ceiling on quality is the agent's diligence. What can be checked mechanically is checked (citations, structure, completion); the rest is the `finalize` review and the maintainer's.
