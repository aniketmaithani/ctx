---
title: Architecture
summary: One short-lived Node process per command. A deterministic core (index, scan, check, citations, sync, status) around a markdown knowledge base; agents do the reading by following printed playbooks
type: topic
---
# Architecture

## Shape

One process per command, no daemon and no server. `bin/ctx.mjs` loads `src/cli.mjs`, which parses the arguments, finds the repository root and dispatches to a command (`src/cli.mjs:305`). Commands are thin: each calls a handful of modules that read the repository through a single indexing pass and read or write the knowledge base in `.context/`. The reasoning is not in this code. It happens in a coding agent that follows a playbook, printed by `ctx playbook` or handed over by `ctx analyze`. The agent writes markdown; the deterministic core checks, stamps and tracks what it wrote (D-0002).

```mermaid
flowchart TD
  user([developer or agent]) --> cli[bin/ctx.mjs, src/cli.mjs]
  cli --> init[init.mjs: scaffold]
  cli --> scan[scan.mjs, signals.mjs: inventory, units, clues]
  cli --> play[playbooks.mjs: render instructions]
  cli --> check[check.mjs]
  cli --> sync[sync.mjs]
  cli --> status[status.mjs]
  cli --> dec[decisions.mjs]
  cli --> analyze[analyze.mjs: headless driver]
  scan --> files[files.mjs: one read pass]
  status --> files
  check --> files
  sync --> files
  init --> kb[(.context: docs, state.json, anchors.json)]
  check --> cit[citations.mjs]
  sync --> cit
  status --> cit
  cit --> kb
  sync --> bridge[bridge.mjs]
  bridge --> agentsmd[(AGENTS.md, CLAUDE.md)]
  play --> texts[(playbooks/, templates/)]
  analyze --> play
  analyze -->|spawns, playbook on stdin| agent([claude or codex CLI])
  agent -->|runs ctx, writes docs| kb
```

## Components

| Component | Responsibility | Code | Doc |
|---|---|---|---|
| Entry and dispatch | Node version check, argument parsing, root resolution, one function per command, the help text | `bin/ctx.mjs`, `src/cli.mjs` | `modules/_root.md`, `modules/src.md` |
| File index | Enumerate (git or a walk), classify every path, read what is readable, hash it; never open secrets | `src/files.mjs` | `modules/src.md` |
| Scan | Stack, entry points, harness files, env names, the unit partition; cached | `src/scan.mjs` | `modules/src.md` |
| Signals | Decision evidence from git history, manifests, comments and structure | `src/signals.mjs` | `modules/src.md` |
| Knowledge-base model | Doc loading, frontmatter, the stub test, scopes and digests, config and state, locks | `src/kb.mjs` | `modules/src.md` |
| Scaffold | Create `.context/` from templates; never overwrite a doc | `src/init.mjs`, `templates/` | `modules/src.md`, `modules/templates.md` |
| Playbooks | Render the nine instruction texts with repository facts | `src/playbooks.mjs`, `playbooks/` | `modules/playbooks.md` |
| Check | Structure, citations, links, leaked credentials, the size of the brief | `src/check.mjs` | `modules/src.md` |
| Citations | Parse, resolve and fingerprint citations; re-point moved ones, flag changed ones | `src/citations.mjs` | `modules/src.md` |
| Sync | Gatekeeper and stamp: reconcile, check, bridges, state, baseline, indexes, anchors | `src/sync.mjs` | `modules/src.md` |
| Status | Freshness of every doc and decision against the working tree | `src/status.mjs` | `modules/src.md` |
| Decisions | Mint ids, create records, change status, answer `ctx about <path>` | `src/decisions.mjs` | `modules/src.md` |
| Bridge | The managed block in `AGENTS.md`, `CLAUDE.md`, `CLAUDE.local.md` | `src/bridge.mjs` | `modules/src.md` |
| Headless driver | Plan phases, start agent sessions under an allow-list, judge outcomes | `src/analyze.mjs` | `modules/src.md` |
| Setup | Install or remove the launcher and the skill | `src/setup.mjs`, `skill/ctx/SKILL.md` | `modules/src.md`, `modules/_root.md` |
| Helpers | git wrapper, globs, ignore patterns, frontmatter, templates, argument parser | `src/util.mjs` | `modules/src.md` |
| Tests | A fixture repository, a stub agent, seven test files | `test/` | `modules/test.md` |

## Runtime topology

- **`ctx <command>`** is a Node process that runs to completion and leaves through `process.exitCode` (`bin/ctx.mjs:13`). The launcher that `ctx setup` writes is a short `sh` script that runs this checkout's entry script with the Node binary that ran setup, falling back to `node` on `PATH` (`src/setup.mjs:79`).
- **`ctx analyze`** keeps that process up and starts agent CLIs as children, one per step, up to three at a time in the map phase (`src/analyze.mjs:116`). Each child gets the playbook on stdin, a private launcher first on its `PATH` (`src/analyze.mjs:144`) and a log file of its own in the cache folder.
- **Agents call back in.** A playbook tells the agent to run `ctx check`, `ctx decision new`, `ctx sync` and so on; each is another short-lived `ctx` process. They share files, not memory, which is why the two read-modify-write files are guarded by a lock directory (`src/kb.mjs:69`).
- Nothing is scheduled and nothing listens.

## Key flows

**1. `ctx init`** (`src/cli.mjs:114`, `src/init.mjs:139`)

1. Refuse a home directory or the filesystem root (`src/init.mjs:21`).
2. Write `config.json` if there is none, with the project's name fixed from its root manifest or its folder (`src/kb.mjs:202`).
3. Scan: one indexing pass (`src/files.mjs:296`), stack and harness detection, the unit partition (`src/scan.mjs:589`).
4. Mine signals (`src/signals.mjs:308`).
5. Scaffold the brief, the topical docs, one module stub per unit and the indexes; files that exist are left alone (`src/init.mjs:92`).
6. Print the scan summary, the units and the next step.

**2. An agent documents a unit** (`ctx playbook map <unit>`, `src/playbooks.mjs:163`)

1. Resolve the unit and create its stub if it is missing. For a doc that is already written, re-point the citations whose code only moved (`src/playbooks.mjs:173`).
2. Render `playbooks/map.md` with the unit's files, its size, and its history and clues (`src/signals.mjs:415`).
3. The agent reads the files, writes `modules/<unit>.md` and runs `ctx check <doc>`.

**3. `ctx sync`** (`src/sync.mjs:150`)

1. Re-point moved citations in every doc (`src/sync.mjs:151`).
2. Run check; refuse on errors (`src/sync.mjs:154`).
3. Refuse while a citation points at edited code, unless `--verified` (`src/sync.mjs:155`).
4. Rewrite the bridge blocks, first, because those files are themselves covered by docs (`src/sync.mjs:156`).
5. Stamp each written doc with the digest of the files it covers and of its own text (`src/sync.mjs:170`), and record what was uncommitted at that moment (`src/sync.mjs:115`).
6. Write `state.json`, the local baseline, both indexes, and a fingerprint for every cited line (`src/sync.mjs:179`).

**4. `ctx status`** (`src/status.mjs:46`)

1. Index the working tree; load the docs and `state.json`.
2. For each doc, compare the digest of its scope now with the stamped one, and its text with the stamped text.
3. Name the files that changed: from the local baseline when there is one, otherwise from `git diff` against the synced commit, corrected by the `dirty` overlay (`src/status.mjs:13`).
4. Classify citations as moved or changed (`src/citations.mjs:251`), list code that no module doc covers, and print the next command.

**5. `ctx analyze`** (`src/analyze.mjs:230`)

1. Plan from a read-only scan which of `map`, `areas`, `synthesize`, `decisions` and `finalize` still have work (`src/analyze.mjs:15`); `areas` exists only in a repository with more than 30 units. Print the plan, the agent's permissions, the secret files and an estimate of the time and, for Claude models it knows, the cost (`src/analyze.mjs:193`), and ask once.
2. Run `init`, then each phase. A step is one agent session with a freshly rendered playbook.
3. A step counts only if the agent exits 0 and the docs it owed are no longer stubs; it is retried once.
4. Afterwards compare source hashes with a snapshot taken before the run, and warn if anything outside `.context/` changed (`src/analyze.mjs:153`).

## Data

All state is files in the target repository.

| File | Holds | Written by |
|---|---|---|
| `.context/*.md`, `modules/`, `areas/`, `decisions/` | The docs (`areas/` only in a repository with more than 30 units). Frontmatter carries `covers` (docs) or `affects` (decisions): the globs that say what the doc is about | agents; the scaffold creates stubs |
| `.context/config.json` | Name, unit budget, bridge settings, extra ignore patterns (`src/kb.mjs:31`) | `ctx init`, people |
| `.context/state.json` | Per doc: the digest of its covered files and of its text. Also the synced commit and the `dirty` overlay | `ctx sync` only |
| `.context/anchors.json` | Per doc, file and cited line: a fingerprint of the code and of the citing sentence | `ctx sync`, `ctx relocate`, `ctx playbook map` |
| `.context/INDEX.md`, `decisions/README.md` | Generated maps (`src/sync.mjs:133`) | `ctx sync`, `ctx init` |
| `.context/.cache/` | Scan, signals, baseline, analyze logs, locks. Ignored through its own `.gitignore`; safe to delete | several |
| `AGENTS.md`, `CLAUDE.md`, `CLAUDE.local.md` | Only the block between the two markers (`src/files.mjs:273`) | `ctx sync`, `ctx bridge` |

Decision ids are minted under a lock, so two agents recording at once do not collide (`src/decisions.mjs:15`).

## Cross-cutting concerns

- **Configuration**: `.context/config.json`, merged over defaults (`src/kb.mjs:187`). Three environment variables of its own: `CTX_CMD`, how playbooks spell the command (`src/playbooks.mjs:27`); `NO_COLOR` (`src/util.mjs:338`); `CTX_DEBUG` (`bin/ctx.mjs:15`). A `.contextignore` at the repository root and the `ignore` list in the config remove paths from analysis (`src/files.mjs:146`).
- **Errors**: anything a user can cause is thrown as `CtxError` (`src/util.mjs:383`), caught in `main` and printed as `ctx: <message>` with exit code 1 (`src/cli.mjs:366`). Anything else is a bug and reaches the entry script's handler.
- **Output**: text for people on stdout, errors on stderr, `--json` on the read commands. No logging, apart from one log per step of `ctx analyze`.
- **Validation**: of the knowledge base, in one place (`src/check.mjs:43`). Of arguments, in each command.
- **Concurrency**: several agents may work in one repository at once. Decision ids and `anchors.json` are serialized by a lock directory whose age decides whether it was abandoned (`src/kb.mjs:57`). Docs are not locked: the playbooks give each agent a file of its own.
- **Caching**: the scan and the signals are cached and re-validated against a digest of paths and sizes (`src/scan.mjs:664`, `src/signals.mjs:334`). The index is never cached: every command reads the tree again.
- **Secrets**: a file that looks like one by name is classified before anything else and never opened (`src/files.mjs:73`, D-0008).
- **Authentication, network, storage other than files**: none.

## Boundaries and rules

- Imports run one way, without cycles. `util` is at the bottom, then `files`, then `kb` and `scan`, then `signals` and `citations`; `check`, `bridge`, `status` and `decisions` sit on those; `sync` on them; `init` imports `sync`; `playbooks` imports `init`; `analyze` imports `playbooks`; `cli` imports everything. `setup` imports only `util`.
- Only `node:` built-ins and local modules are imported (D-0001).
- `src/` holds no instruction prose except the conditional sentences the template syntax cannot express, and `playbooks/` and `templates/` hold no logic (D-0002). `modules/playbooks.md` lists the exceptions.
- Everything `ctx` writes is under `.context/` or inside the managed block. `ctx analyze` checks afterwards that its agents kept to that.
- Paths are repository-relative with forward slashes, everywhere.

## Extension points

- **A command**: a `cmdX` function and a `case` in `main` (`src/cli.mjs:324`), a line in `HELP` (`src/cli.mjs:20`), a row in the README's command list and in the skill's table. `test/cli.test.mjs` asserts that the help text mentions a fixed list of options.
- **A playbook**: a file in `playbooks/`, an entry in `PLAYBOOKS`, and a branch in `renderPlaybook` that supplies every `{{variable}}` the file uses. A missing value fails when the playbook is printed.
- **A topical doc**: a template in `templates/`, an entry in `TOPICS` and, if the synthesize phase should write it, in `SYNTH_DOCS` (`src/analyze.mjs:16`) and in the stub agent's copy of that list.
- **Stack detection for another ecosystem**: `DEP_SIGNALS` and `FILE_SIGNALS` (`src/scan.mjs:16`), and a manifest reader (`src/scan.mjs:229`).
- **A check**: inside `runCheck`. Decide whether it is an error, which blocks sync, or a warning.
