---
id: D-0008
title: Files that look like secrets are never read
summary: A file whose name looks like a secret is listed by path and never opened by ctx; agents are told to stay away, Claude Code is denied the paths by rule in headless runs, and check scans the docs for credentials.
type: decision
status: accepted
confidence: 
origin: deliberate
kind: security
affects: ["src/files.mjs", "src/analyze.mjs", "src/check.mjs", "playbooks/_rules.md"]
decided: 2026-12-19
recorded: 2026-12-20
---
# D-0008: Files that look like secrets are never read

## Decision

A file whose name looks like a secret (`.env` and its variants, keys, keystores, `tfvars`, credentials files) is classified `secret` from the name alone (`src/files.mjs:73`), and that kind is not among the ones `ctx` opens (`src/files.mjs:71`): the scan lists the path and nothing else. Example files such as `.env.example` are read, for variable names. The ground rules tell every agent never to open a listed file by any route (`playbooks/_rules.md:9`). In a headless run with Claude Code each listed path becomes a deny rule for the Read tool (`src/analyze.mjs:63`), which Claude Code applies to its Grep and Glob tools as well, up to 500 of them (`src/analyze.mjs:29`), and the shell is limited to commands that cannot print a file (`src/analyze.mjs:25`). `ctx check` fails on a credential-shaped string anywhere in a doc (`src/check.mjs:17`).

## Why

1. The output is committed, and loaded into every agent session. A secret copied into a doc is a secret published. The tool reads every readable file in a repository by design, so the exclusion has to be built into the reading, not left to care.
2. There are several layers because none is complete. Detection by name misses unusual names. Instructions can be ignored. Deny rules exist only for Claude Code. The scan of the output catches what gets through the rest.
3. The shell allow-list lost `head`, `tail`, `grep`, `sort` and `cut` on 2026-12-20: each could print a denied file, which made the Read rule decorative.

Source: decided by the implementing agent (Claude) while building v0.1 on 2026-12-19 and 2026-12-20. The maintainer has not reviewed it.

## Evidence

- [code] `src/files.mjs:97`: secrecy is decided first, before any other classification.
- [code] `src/analyze.mjs:61`: a path containing a parenthesis cannot be written as a rule; the plan reports how many files are covered by instruction only.
- [code] `src/analyze.mjs:24`: the stated gap.
- [history] Checked with Claude Code 2.1.353 on 2026-12-20, in a throwaway repository with one tracked, unignored `credentials.json` of fake values: the same four tool calls, with and without `--disallowedTools "Read(./credentials.json)"`. Without the rule, Grep on the file printed the matching line, a repository-wide Grep listed the file, Glob listed it and Read printed it. With the rule, Grep on the file was refused ("Permission to read … has been denied"), the repository-wide Grep listed only the other file, Glob found nothing and Read was refused.
- [history] A full headless run on 2026-12-20 against a test repository holding a `.env` left none of its values in the generated docs.

## Alternatives

- Detect secrets by content in every file: slower and noisy. Content scanning is kept for the output only.
- A real sandbox around the agent: beyond what a wrapper around someone else's CLI can offer. Codex's own sandbox is used as it comes.

## Consequences

- This is a guardrail and not a sandbox. A secret that was committed is still reachable through `git show`. Codex and custom agent commands are held by instruction alone.
- Docs list environment variable names and never values.
- Code that reads repository files goes through `indexFiles`, which applies the classification; nothing should open paths from a raw listing.
