---
id: D-0003
title: The knowledge base is markdown committed inside the repository
summary: Everything ctx knows about a project lives in .context/ as markdown with a small frontmatter header, versioned with the code; only .context/.cache/ stays out of git.
type: decision
status: accepted
confidence: 
origin: deliberate
kind: architecture
affects: ["src/kb.mjs", "src/init.mjs", "templates/**"]
decided: 2026-12-19
recorded: 2026-12-20
---
# D-0003: The knowledge base is markdown committed inside the repository

## Decision

The memory lives in `.context/` at the repository root (`src/files.mjs:7`): the brief, ten topical docs (`src/kb.mjs:11`), one doc per unit under `modules/`, one file per decision under `decisions/`. Each is markdown with a flat frontmatter header. What `ctx sync` records sits beside them as JSON (`state.json`, `anchors.json`), with `config.json`. Only `.context/.cache/` is ignored (`src/init.mjs:100`). `ctx init --local` is the exception for repositories where the folder cannot be committed: it lists `.context/` in `.git/info/exclude` (`src/init.mjs:126`).

## Why

1. The readers are agents and people. Both read markdown without help and can correct it with tools they already have. If `ctx` is not installed, the memory still works; the bridge block tells agents exactly that.
2. In the repository, the memory is versioned with the code it describes. It is reviewed in the same pull request, branches with the code, and arrives with a clone, so a new session or a new worktree has it with no service to reach.
3. Nothing to run: no database, no index to build, migrate or corrupt.

Source: decided by the implementing agent (Claude) while building v0.1 on 2026-12-19 and 2026-12-20, from the maintainer's brief. The maintainer has not reviewed it.

## Evidence

- [code] `src/kb.mjs:99`: the whole document model is "read every `.md` under `.context/` and parse its frontmatter".
- [code] `src/bridge.mjs:26`: the fallback every agent is given.
- [code] `src/init.mjs:100`: the one ignore rule the scaffold writes.

## Alternatives

- A database or an embedding index, as memory servers and graph tools build: good for retrieval at scale, opaque to review, and it needs a process or a rebuild. The docs here are found through `INDEX.md` and `ctx about <path>`.
- A location outside the repository, such as `~/.ctx/<project>`: keeps the repository clean, but the memory then belongs to one machine and cannot be reviewed with the change that made it stale. `--local` is as far as the tool goes in that direction.
- One large instruction file: it is always loaded, so it has to stay small, and cannot hold module-level depth.

## Consequences

- Docs must stay readable and editable by hand. Generated files (`INDEX.md`, `decisions/README.md`) say so in their first line and are rebuilt by `ctx sync`.
- Whatever is in `.context/` is published with the repository. Secrets must never reach it (D-0008), and `ctx check` scans the docs for them.
- State that has to agree between clones is committed (`state.json`, `anchors.json`), which means those two files change on every sync. Per-machine data goes in `.cache/`.
