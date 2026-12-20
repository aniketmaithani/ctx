---
title: Features
summary: What ctx does as a user sees it, command by command: setup, init, playbooks, headless analysis, status, check, sync, citation tracking, decision records, and the bridge into agent instruction files
type: topic
---
# Features

Status is judged from the tests and from two real runs: `ctx analyze` with Claude Code against a small test repository, and the tool applied to this repository. "Complete" means implemented, tested and used at least once for real.

## Catalog

| Feature | What it does | Entry point | Status |
|---|---|---|---|
| Setup | Installs a `ctx` launcher and the `/ctx` skill for Claude Code and Codex; removes them again | `ctx setup` (`src/setup.mjs:35`) | complete |
| Init | Scans the repository and scaffolds `.context/` without overwriting anything | `ctx init` (`src/init.mjs:139`) | complete |
| Scan report | Prints the inventory: files, stack, entry points, harness, env names, units | `ctx scan` (`src/cli.mjs:164`) | complete |
| Playbooks | Prints instructions for an agent, filled in with this repository's facts | `ctx playbook <name>` (`src/playbooks.mjs:133`) | complete |
| Headless analysis | Runs the whole analysis unattended, one agent session per step, resumable | `ctx analyze` (`src/analyze.mjs:230`) | complete with Claude Code; the Codex and custom-command paths are covered by tests of the command line only |
| Areas | In a repository with more than 30 units, groups the module docs into areas of at most 25, so that the synthesis reads one summary per area | `ctx playbook area <area>`, the `areas` phase of `ctx analyze` (`src/scan.mjs:533`) | partial: tested with a stub agent only, never run on a real large repository |
| Run estimate | Prints the expected time of a headless run and, for Claude models it knows, a cost range | `ctx analyze --dry-run` (`src/analyze.mjs:193`) | partial: calibrated on two measured runs, Express and Django |
| Status | Says which docs are fresh, stale, unwritten or unsynced, and what code no doc covers | `ctx status` (`src/status.mjs:46`) | complete |
| Check | Validates structure, citations, links and commit references; looks for leaked credentials | `ctx check [doc...]` (`src/check.mjs:43`) | complete |
| Sync | Stamps the docs as current, after check passes; regenerates indexes and bridge blocks | `ctx sync` (`src/sync.mjs:150`) | complete |
| Citation tracking | Re-points citations whose code moved; flags those whose code changed until someone re-reads them | `ctx relocate` (`src/cli.mjs:245`) | complete |
| Decision records | Creates, lists, confirms, rejects and supersedes records of why the code is the way it is | `ctx decision ...` (`src/cli.mjs:283`) | complete |
| About | Lists the module docs and decisions that govern a file or directory | `ctx about <path>` (`src/decisions.mjs:82`) | complete |
| Bridge | Keeps the brief inside a marked block in `AGENTS.md` / `CLAUDE.md`, so agents load it | `ctx sync`, `ctx bridge` (`src/bridge.mjs:93`) | complete; whether an agent reads the file is up to the agent |
| Skill | Lets a user type `/ctx init`, `/ctx feature ...`, `/ctx why ...` in Claude Code, or ask Codex by name | `skill/ctx/SKILL.md` | complete |

## Details

### Setup

`node bin/ctx.mjs setup` writes two things outside the checkout and prints each: the skill into the skills folder of every agent whose home directory exists (`src/setup.mjs:42`), and a launcher named `ctx` into `~/.local/bin` when that directory exists and no other `ctx` is on `PATH` (`src/setup.mjs:69`). Both carry a marker; `--uninstall` removes only files that carry it, and the skill folder only if nothing else is in it. Files it did not write are never replaced. The launcher and the skill hold this checkout's absolute path, so moving the folder means running setup again. Tests: `test/cli.test.mjs`, the two `setup` tests.

### Init

`ctx init` is safe to repeat. The first run writes `config.json`; every run rescans, mines signals and adds stubs for code that has none (`src/init.mjs:92`). A doc that exists is never rewritten, written or not. `--local` adds `.context/` and `CLAUDE.local.md` to the clone's `.git/info/exclude` (`src/init.mjs:124`), on the first run only. `--no-bridge` turns the instruction-file block off. `--unit-tokens` sets the size of a unit; `--analyze` continues into the headless run. Small sibling directories share a `_pack-NN` unit (`src/scan.mjs:470`), and stubs nobody has started on follow the partition: removed when it no longer proposes them, written again when their unit changed (`src/init.mjs:111`). Past two million tokens of source it says so, and names the largest top-level directories as candidates for `.contextignore` (`src/cli.mjs:144`). It refuses to run in a home directory or at the filesystem root (`src/init.mjs:21`).

### Playbooks

Ten of them (`src/playbooks.mjs:12`):

| Playbook | Purpose |
|---|---|
| `init` | Orchestrate the whole analysis from one interactive session |
| `map <unit>` | Read one unit and write or revise its module doc |
| `area <area>` | Summarize one area of a large repository from its module docs (`src/playbooks.mjs:193`) |
| `synthesize` | Write the topical docs from the module docs, or from the area docs when there are areas |
| `decisions` | Reconstruct decisions from evidence, with status and confidence; consolidate open questions |
| `finalize` | Verify a sample of claims, write the brief, sync |
| `refresh` | Bring the memory back in line after the code changed |
| `feature <task>` | Build something using the memory, then update it |
| `why <question>` | Answer from the records, or investigate and record |
| `record <title>` | Capture a decision at the moment it is made |

All ten carry the same ground rules (`playbooks/_rules.md:5`). Printing a playbook is not always read-only: `init` and `refresh` rescan and scaffold, and `map` creates a missing stub and re-points moved citations in a doc that is being revised.

### Headless analysis

`ctx analyze` plans, shows the plan and asks before it starts anything (`--yes` skips the question, `--dry-run` stops after the plan and writes nothing). Phases: `map`, one session per unit, three at a time by default; in a repository with more than 30 units, `areas`, one session per area; then `synthesize`, `decisions` and `finalize`, one session each (`src/analyze.mjs:15`). The plan includes an estimate of the time, and of the cost for Claude models it knows, scaled from the measured Express run and given as a range of half to twice the figure. A step is done when the docs it owes are no longer stubs, not when the agent says so; it gets one more attempt otherwise (`src/analyze.mjs:330`). Running it again resumes: finished steps are skipped. `--map-model` gives the mapping sessions a cheaper model. With Claude Code the agent runs under an allow-list: file tools, the `ctx` command, read-only git, `ls` and `wc` (`src/analyze.mjs:25`), with a deny rule per secret file. With Codex it runs in Codex's own workspace-write sandbox; with `--agent-cmd` there is no restriction at all. After the run, files outside `.context/` are compared with a snapshot and a warning is printed if any changed. The exit code is not affected by that warning.

### Status

Each doc is in one state: `fresh`; `stale`, when files it covers changed since the last sync; `review`, for a doc about the whole repository when anything changed; `stub`; `unsynced`, written or edited since the last stamp; `untracked`, a synced decision with no `affects` (`src/status.mjs:46`). Status also counts citations that moved or changed, lists code that no module doc covers, and ends with the next command to run (`src/status.mjs:169`). `--hook` prints a few lines meant for a session-start hook and never fails (`src/status.mjs:247`). `--json` prints everything.

### Check

Errors, which block a sync: a cited file that does not exist, a line past the end of the file, an invalid range, a commit hash that is not in the repository, a broken link between docs, missing or malformed frontmatter, a module doc without `covers`, a decision with a bad id, an unknown status or (when inferred) no confidence, a credential-shaped string, a brief past its hard limit (`src/check.mjs:14`). Warnings: a missing path cited without a line, leftover guide comments, a brief past its budget (`src/check.mjs:13`). Commits are not checked in a shallow clone or without git. `ctx check <doc...>` validates everything and reports only what concerns the named docs or folders (`src/check.mjs:224`). It cannot tell whether a cited line says what the doc claims.

### Sync

The only command that stamps. It refuses when check has errors, and again while any citation points at code that was edited since the last sync; `--verified` is how a person or agent says they re-read those (`src/sync.mjs:150`). `--force` stamps regardless. A refused sync has still re-pointed moved citations. It reports docs whose covered code changed although their text did not, since stamping them asserts they are still right.

### Citation tracking

`ctx relocate` compares every cited line with the fingerprint taken at the last sync. Same text on another line: the number in the doc is rewritten. Different text: the citation is listed as CHANGED and keeps blocking sync until `ctx relocate --verified <doc>` (one doc, touching no other) or `ctx sync --verified` (all). A number is never rewritten inside a sentence that was edited after its fingerprint was taken (`src/citations.mjs:276`). `--dry-run` shows what would change; `--since <commit|dir>` treats docs that were never synced as written against an older state of the code (`src/citations.mjs:85`). Renamed files are not followed.

### Decision records and about

`ctx decision new "<title>"` mints the next id under a lock and creates a stub from the template (`src/decisions.mjs:15`). `confirm`, `reject` and `set <id> <status> [--by <id>]` change the status and append a dated note (`src/decisions.mjs:48`). Statuses: `inferred`, `confirmed`, `accepted`, `superseded`, `rejected`; the middle two are binding on agents (`src/kb.mjs:26`). `ctx about <path>...` matches paths against each doc's `covers` and each decision's `affects`, so an agent can ask what governs a file before it edits it.

### Bridge

When the brief is written, `ctx sync` puts it, with a short protocol, between two markers in `AGENTS.md` (`src/bridge.mjs:16`). A `CLAUDE.md` at the root gets a block that imports the brief instead of copying it, unless it already imports `AGENTS.md`. Text outside the markers is never touched, and `ctx bridge --remove` takes the blocks out. In local mode everything goes through the git-excluded `CLAUDE.local.md` and the tracked files are left alone (`src/bridge.mjs:106`).

### Skill

`skill/ctx/SKILL.md` is a thin wrapper: it maps what the user asks for onto `ctx playbook <name>` and tells the agent to follow the output. `ctx setup` installs a rendered copy with the command to fall back on when `ctx` is not on `PATH` (`src/setup.mjs:11`).
