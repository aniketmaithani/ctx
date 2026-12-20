---
title: Harness
summary: What an agent or developer works with in this repository besides the code: the managed block in AGENTS.md, the /ctx skill that the tool installs, a node:test suite with a fixture repository and a stub agent, and no linter, type checker or CI
type: topic
covers: ["skill/**", "test/helpers.mjs", "test/stub-agent.mjs", "package.json", ".github/**"]
---
# Harness

## Agent harness

The repository configures almost nothing for agents, and what there is comes from the tool itself.

- **`AGENTS.md`** at the root holds one thing: the block that `ctx sync` maintains, with the brief and a short protocol (`src/bridge.mjs:16`). Codex and other agents read it. Claude Code reads it too when the repository has no `CLAUDE.md`, which is the case here. The block is generated; edit `.context/BRIEF.md` and sync instead.
- **`skill/ctx/SKILL.md`** is not a skill of this repository. It is the template of the skill that `ctx setup` installs into a user's `~/.claude/skills/ctx` and `~/.codex/skills/ctx`, with two placeholders filled in (`src/setup.mjs:11`). Once installed, `/ctx <something>` works in any repository, this one included. Editing the template changes nothing until `setup` runs again.
- **No** `CLAUDE.md`, `.claude/` directory, hooks, subagent definitions, permission settings or MCP configuration. `ctx status --hook` exists for a session-start hook in repositories that want one (`src/status.mjs:247`); this repository does not configure it.
- **Permissions for headless agents** are not configuration files either: `ctx analyze` passes them on the command line of each session (`src/analyze.mjs:47`).

## Test harness

- **Runner**: `node:test` with `node:assert/strict`, started by `npm test` (`package.json:20`). No configuration file, no coverage tooling, no snapshot files.
- **Layout**: seven files, one per area of `src/`: `test/util.test.mjs`, `test/files.test.mjs`, `test/scan.test.mjs`, `test/signals.test.mjs`, `test/kb.test.mjs`, `test/citations.test.mjs`, `test/cli.test.mjs`.
- **Fixture**: `makeFixture()` returns a copy of a small Express-style repository, built once per process with real git commits at fixed dates (`test/helpers.mjs:95`). It has a fake `.env`, an ADR, a lock file and a dependency that was swapped, so that secrets handling, signals and classification all have something to find. `fillKb()` turns its stubs into written docs with real citations (`test/helpers.mjs:210`).
- **The CLI as a child process**: `ctx(cwd, args)` runs the entry script with a `PATH` that holds Node and the system tools and nothing else, so an installed `ctx`, `claude` or `codex` cannot leak in (`test/helpers.mjs:67`).
- **Stub agent**: `test/stub-agent.mjs` reads a playbook on stdin, recognises which one it is and does the least that playbook asks for, using the real `ctx` command (`test/stub-agent.mjs:14`). It lets `ctx analyze` run end to end in a test. It does not follow the instructions, so it proves the driver, not the playbooks.
- **Needs**: git, a temp directory, `/usr/bin` and `/bin`. No network, no services, no environment variables.

## Developer tooling

Nothing beyond Node and one CI workflow, which runs `npm test` on Ubuntu and macOS with Node 18 to 24 (`.github/workflows/test.yml`). No linter, formatter, type checker, pre-commit hook or task runner. `.gitignore` lists `node_modules/`, `.DS_Store` and `*.log`.

## What an agent can verify by itself

- **`npm test`**: about 20 seconds, 110 tests. `node test/<area>.test.mjs` runs one file and lists each test; `node --test-name-pattern="<words>" test/<area>.test.mjs` runs the tests whose name matches.
- **A real run on scratch data**: `node bin/ctx.mjs --root <copy of some repository> init`, then `status`, `check`, `playbook map <unit>`. Nothing outside that copy is written. On a clone of Express (216 files, 6,186 commits) `init` takes about a second.
- **Another Node version**: prefix `PATH` with that version's `bin` directory.
- **The knowledge base itself**: `ctx check`, `ctx status`.
- **What cannot be verified without a person or a budget**: a real `ctx analyze` (it starts paid agent sessions); whether an agent that is not Claude Code loads the block in `AGENTS.md`; anything on Windows; the quality of what the playbooks make an agent write, which only reading the result shows.
