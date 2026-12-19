---
title: test
summary: The ctx test suite — 105 node:test tests in seven files, a fixture git repository built in the temp directory, and a scripted stand-in for the coding agent that lets analyze run end to end
type: module
unit: test
covers: ["test/**"]
coverage: full
---
# test

`test/` is the only automated check ctx has: 105 tests in seven files on Node's built-in runner, with no dependencies, plus two support files they share. It exercises the tool at two levels, the functions of `src/` called in-process and the real CLI started as a child process, and it includes complete `ctx analyze` runs in which a scripted stand-in plays the coding agent. Nothing here ships to users, nothing outside this directory imports it, and nothing runs it automatically: the repository has no CI configuration, so the suite runs when someone types `npm test` (`package.json:20`).

## Responsibilities and boundaries

**Owns**

- Every assertion about ctx's behaviour: 35 tests in `test/kb.test.mjs`, 17 in `test/cli.test.mjs`, 12 in `test/util.test.mjs`, 12 each in `test/scan.test.mjs` and `test/citations.test.mjs`, 6 in `test/files.test.mjs`, 5 in `test/signals.test.mjs`.
- The fixture repository "shop-api" with its engineered history, and the knowledge base written for it (`buildFixture()` at `test/helpers.mjs:95-189`, `fillKb()` at `test/helpers.mjs:210-241`).
- The stub agent, `test/stub-agent.mjs`: the only "agent" the suite starts.

**Does not own**

- Any product behaviour. The code under test is `src/` and `bin/ctx.mjs`. The texts the stub agent pattern-matches belong to `playbooks/` and `templates/` (Invariants 4).
- Linting, type checking, coverage measurement, CI. None of them exists in this repository.

**Callers.** One: the `test` script, `node --test test/*.test.mjs` (`package.json:20`). The glob picks up the seven test files only, so the two support files are never run as tests.

**Calls out to.** `src/` by relative import and `bin/ctx.mjs` in a child process (`test/helpers.mjs:51-56`); the programs `git` (`test/helpers.mjs:37-41`), `cp` (`test/helpers.mjs:89`) and `sh` (the launchers written at `test/cli.test.mjs:174`, and every `--agent-cmd` run). It writes only below the OS temp directory (`test/helpers.mjs:16-20`), which includes the fake home directories of the setup tests (`test/cli.test.mjs:342`, `test/cli.test.mjs:375`).

## Key files

| File | Role |
|---|---|
| `test/helpers.mjs` | Shared plumbing: temp directories that are removed at process exit, a git wrapper, the CLI runner, the fixture builder, the knowledge-base filler. Imported by every test file except `test/util.test.mjs`. |
| `test/stub-agent.mjs` | A 47-line program that plays the coding agent for `ctx analyze`: it reads the prompt on stdin, works out which playbook it was given and does the minimum that playbook asks for. |
| `test/cli.test.mjs` | 18 tests, nearly all through the spawned CLI: usage and errors, scan, one long init → write → check → sync → status → decisions → bridge scenario (`test/cli.test.mjs:67-118`), all nine playbooks, five `analyze` tests (`test/cli.test.mjs:198-308`), the agent command lines via `makeAdapter` (`test/cli.test.mjs:310-337`), `setup` (`test/cli.test.mjs:341-393`), `check <doc>` and `analyze --from` (`test/cli.test.mjs:395-413`), and the refusal to start on a Node older than 18, run with a faked version number (`test/cli.test.mjs:415-424`). Its only `src/` import is `makeAdapter` (`test/cli.test.mjs:6`). These are the only tests of `src/cli.mjs`, `src/playbooks.mjs`, `src/analyze.mjs` and `src/setup.mjs`. |
| `test/kb.test.mjs` | 35 in-process tests of the knowledge-base modules (imports at `test/kb.test.mjs:6-14`): init, check, sync, status, bridges, decisions, `about`, the map playbook's wording. |
| `test/citations.test.mjs` | 15 tests of citation anchoring (`src/citations.mjs`): `locate()` and `drift()` on a synthetic file (`test/citations.test.mjs:28-91`), then sync, status and `ctx relocate` on the synced fixture (`test/citations.test.mjs:93-355`), including the rule that a sentence edited by hand is flagged and never renumbered (`test/citations.test.mjs:249-281`). |
| `test/scan.test.mjs` | 14 tests. `partitionUnits()` on synthetic file lists, each checked against a partition invariant (`test/scan.test.mjs:10-22`); `runScan()` on the fixture, on a directory without git and on directories that look like fixtures; unit lookup in `ctx playbook map`; the scan cache; a written module doc keeping its unit when the code outgrows the budget (`test/scan.test.mjs:205-242`); signals mined again once the files changed (`test/scan.test.mjs:244-254`). |
| `test/signals.test.mjs` | 5 tests: commit scoring, mining the fixture's history, history narrowed to one unit, signals without git, dependency lines in a manifest. |
| `test/files.test.mjs` | 6 tests: path classification, indexing, proof that secret and binary files are never read, ignore rules, the managed block in agent files. |
| `test/util.test.mjs` | 12 tests of pure helpers: globs, ignore patterns, frontmatter and its round trip, slugs, argument parsing, templates. The only file that needs no fixture and no temp directory. |

## Public surface

Nothing in the product uses this unit; its surface is what a test author works with.

Exports of `test/helpers.mjs`:

| Export | What it gives you |
|---|---|
| `tmpDir(prefix)` (`test/helpers.mjs:16-20`) | A new directory under the OS temp directory, returned as a real path and removed when the test process exits (`test/helpers.mjs:12-14`). |
| `write()`, `read()`, `has()` (`test/helpers.mjs:28-35`) | File helpers that take a root and a relative path; `write()` creates parent directories. |
| `ctx(cwd, args, { env, input })` (`test/helpers.mjs:51-56`) | Runs the real CLI synchronously and returns `{ code, stdout, stderr }`. |
| `makeFixture()` (`test/helpers.mjs:81-84`) | `{ root, shas }`: a private copy of the fixture repository, and the full hash of each of its eight commits under the keys `initial`, `dayjs`, `jwt`, `sessions`, `vitest`, `cache`, `revert`, `v2`. |
| `fillKb(root, shas)` (`test/helpers.mjs:210-241`) | Writes a complete knowledge base for the fixture in which every citation resolves. Init must have run first. |
| `writeDoc(root, rel, { frontmatter, body })` (`test/helpers.mjs:192-195`) | Replaces one doc in the fixture's knowledge base (Invariants 9). |
| `commit(cwd, message, date)` (`test/helpers.mjs:43-48`) | Stages everything, commits at noon UTC on the given day, returns the hash. |
| `cloneDir(src)` (`test/helpers.mjs:87-91`) | Copies a tree, git metadata included, into a new temp directory. |
| `CLEAN_PATH`, `NODE_ONLY`, `STUB_AGENT`, `TOOL` (`test/helpers.mjs:67`, `test/helpers.mjs:62-66`, `test/helpers.mjs:68`, `test/helpers.mjs:9`) | The PATH given to the spawned CLI; the directory that holds only a symlink to node; the shell command that starts the stub agent, with both paths JSON-quoted; the root of the checkout. |

`git()` and `CTX` are exported as well (`test/helpers.mjs:37`, `test/helpers.mjs:10`), but only the helpers file itself uses them.

Contract of `test/stub-agent.mjs`:

| Input | Effect |
|---|---|
| stdin | The whole prompt: the headless preface followed by one rendered playbook (`test/stub-agent.mjs:9`). |
| `CTX_CMD` | The command it executes for `decision new` and `sync` (`test/stub-agent.mjs:12`). Also written to the call log. |
| `STUB_FAIL_UNIT` | Mapping the named unit exits 3 and writes nothing (`test/stub-agent.mjs:28`). |
| `STUB_LAZY_UNIT` | Mapping the named unit exits 0 and writes nothing (`test/stub-agent.mjs:29`). |
| `STUB_TOUCH_SOURCE` | After mapping the named unit it appends a newline to the repository's manifest: a source change (`test/stub-agent.mjs:32`). |
| `STUB_SLEEP_MS` | Blocks for that many milliseconds before acting (`test/stub-agent.mjs:25`); used by the timeout test (`test/cli.test.mjs:304`). |

It exits 0 when done, 3 when told to refuse, 4 for a playbook it does not recognise (`test/stub-agent.mjs:44-45`), and 1 on any uncaught error. Before acting it appends one JSON line `{ playbook, unit, headless, ctx }` to `stub-calls.log` in the knowledge base's cache directory (`test/stub-agent.mjs:22-23`), so a run that refuses or writes nothing is still counted: `test/cli.test.mjs:256` expects two calls for one lazy unit, the attempt and its retry. Tests read the log back with `calls()` (`test/cli.test.mjs:13`).

## How it works

**Two ways to reach the code.** In-process tests import a function and call it on a fixture directory, for example `runInit(root)` at `test/kb.test.mjs:38`. CLI tests go through `ctx()`, which starts `bin/ctx.mjs` under the running node binary with `NO_COLOR=1`, `CTX_CMD=ctx` and `PATH` set to `CLEAN_PATH`, layered over the developer's environment; whatever the caller passes in `env` wins (`test/helpers.mjs:51-56`). Pinning `CTX_CMD` makes every playbook print plain `ctx …` commands (`src/playbooks.mjs:26`); the one test about command detection blanks it (`test/cli.test.mjs:171`, `test/cli.test.mjs:175`). Every test body is synchronous: nothing in the suite awaits, and the asynchronous `runAnalyze` only runs inside the child process.

**Isolation from the machine.** Importing `test/helpers.mjs` sets `GIT_CONFIG_GLOBAL=/dev/null`, `GIT_CONFIG_NOSYSTEM=1` and a private `XDG_CONFIG_HOME` for the whole process (`test/helpers.mjs:24-26`), so the git calls of the code under test, in-process and in spawned CLIs, ignore the developer's git configuration and global ignore file. `CLEAN_PATH` is a private directory containing only a symlink named `node`, followed by `/usr/bin:/bin:/usr/sbin:/sbin` (`test/helpers.mjs:62-67`): no `ctx`, `claude` or `codex` can be found, wherever node's own bin directory points. The adapter tests pass a `probe` function, so no `claude --version` is run (`test/cli.test.mjs:311`, `test/cli.test.mjs:313`, `test/cli.test.mjs:328`).

**The fixture.** `makeFixture()` builds "shop-api" once per process and afterwards hands out copies made with `cp -R` (`test/helpers.mjs:81-93`). `node --test` runs each test file in its own process, so six files build it once each. The build makes eight real commits with a fixed author and fixed dates (`test/helpers.mjs:38`, `test/helpers.mjs:45-46`), each one a pattern the product is supposed to detect:

```text
shop-api                                 8 commits, 2023-01-10 to 2024-03-01
  1 Initial commit                       express, moment, pg, jest; an ADR and a CI workflow
  2 Switch from moment to dayjs ...      library swap, reason in the subject
  3 Add JWT auth                         the approach that gets replaced
  4 Replace JWT with server-side ...     reason in the body, an issue reference, rationale comments in the code
  5 Migrate tests from jest to vitest    test-runner migration; adds one skipped test
  6 Add in-memory cache for orders       added ...
  7 Revert "Add in-memory cache ..."     ... and removed four days later (a hand-made commit, not git revert)
  8 Add v2 orders API with pagination    v1 and v2 side by side; a legacy folder since commit 1
  never committed: .env (fake credentials), CLAUDE.md
  14 readable files, 1 secret, 1 binary (logo.png), 1 lock file
```

The commits are at `test/helpers.mjs:147`, `test/helpers.mjs:151`, `test/helpers.mjs:155`, `test/helpers.mjs:171`, `test/helpers.mjs:175`, `test/helpers.mjs:178`, `test/helpers.mjs:180` and `test/helpers.mjs:183`; the two uncommitted files at `test/helpers.mjs:185-187`. Tests never hard-code a hash: they take them from `shas`.

**The knowledge base for it.** `fillKb()` writes what an agent would have written: a module doc for `_root` that covers everything, six topical docs that describe the whole repository, an operations doc scoped to the manifest and the CI files, a harness doc scoped to the fixture's CLAUDE.md, an open-questions doc with one open and one answered item, a brief, and one decision record, D-0001, inferred with high confidence and affecting the auth directory (`test/helpers.mjs:197-241`). `test/kb.test.mjs` and `test/citations.test.mjs` each add a `ready()` that runs init, `fillKb()` and sync once per process and hands each test a copy of that synced tree (`test/kb.test.mjs:18-29`, `test/citations.test.mjs:14-24`).

**`analyze` against the stub.**

1. A test runs `ctx analyze --agent-cmd` with `STUB_AGENT` and `--yes` (`test/cli.test.mjs:212`). `--agent-cmd` turns the adapter into a shell command (`src/analyze.mjs:49-52`), so every agent session is the stub started through a shell with the prompt on stdin (`src/analyze.mjs:94`, `src/analyze.mjs:112`).
2. `runAnalyze` writes a private launcher into the knowledge base's cache and, finding no `ctx` on `CLEAN_PATH`, hands the launcher's absolute path to the agent as `CTX_CMD` (`src/analyze.mjs:220-221`, `src/analyze.mjs:256-258`). The stub logs that value and the test asserts it (`test/cli.test.mjs:222`).
3. The stub takes the playbook name from the first heading and the unit from the map playbook's title (`test/stub-agent.mjs:20-21`). For map it strips the stub marker and the guide comments from the unit's doc and sets a summary (`test/stub-agent.mjs:14-18`, `test/stub-agent.mjs:30-31`). For synthesize it does the same to eight topical docs (`test/stub-agent.mjs:34`). For decisions it creates a record through the real `decision new` command, fills in `affects` and one evidence line, and finishes the open-questions doc (`test/stub-agent.mjs:36-39`). For finalize it finishes the brief and runs the real `sync` (`test/stub-agent.mjs:41-42`).
4. `runAnalyze` checks for itself that the expected docs stopped being stubs (`src/analyze.mjs:266`, `src/analyze.mjs:280-291`). The failure tests drive the other outcomes with the `STUB_*` variables: a refusal (`test/cli.test.mjs:236`), an agent that exits cleanly without writing (`test/cli.test.mjs:253`), an agent that edits source (`test/cli.test.mjs:259`) and an agent that outlives `--timeout 0.01` (`test/cli.test.mjs:304`). The variables reach the stub because both `ctx()` and `runAnalyze` pass the environment down (`test/helpers.mjs:53`, `src/analyze.mjs:258`).

These tests use `multiUnitRepo()` instead of the fixture: a directory without git that holds a manifest and three areas of four generated files each (`test/cli.test.mjs:16-23`). At 2,000 tokens, the smallest unit budget the CLI accepts (`src/cli.mjs:119`), it splits into the units `_root`, `api`, `jobs` and `web` (`test/cli.test.mjs:188`).

**Setup tests** run the CLI with `HOME` pointed at a temp directory, so the skills and the launcher land there (`test/cli.test.mjs:342-347`). See Invariants 5.

## Dependencies

- **Node built-ins only**: `node:test`, `node:assert/strict`, `node:fs`, `node:os`, `node:path`, `node:child_process`, `node:url`. The manifest declares no dependencies and a Node floor of 18 (`package.json:16-18`).
- **External programs**: `git`, `cp`, `sh`. POSIX only (Invariants 7).
- **Internal**: `src/`, by the imports at the top of each test file; and, through the stub agent, the wording of the playbooks and of `templates/decision.md` (Invariants 4).
- **Environment variables, by name.** Set for child processes: `NO_COLOR`, `CTX_CMD`, `PATH` (`test/helpers.mjs:53`), `HOME` (`test/cli.test.mjs:122`, `test/cli.test.mjs:346`), `GIT_AUTHOR_DATE` and `GIT_COMMITTER_DATE` (`test/helpers.mjs:46`); for the whole process: `GIT_CONFIG_GLOBAL`, `GIT_CONFIG_NOSYSTEM`, `XDG_CONFIG_HOME` (`test/helpers.mjs:24-26`). Read by the stub: `CTX_CMD` and the four `STUB_*` names above.
- **Not dependencies, although ctx's own scan may say so.** `DATABASE_URL`, `JWT_SECRET`, `PORT`, `SESSION_SECRET` and `API_TOKEN` appear only as text inside fixture string literals (`test/helpers.mjs:120`, `test/helpers.mjs:154`, `test/helpers.mjs:164`, `test/scan.test.mjs:114`). Neither ctx nor its tests read those variables.

## Invariants and gotchas

1. **The fixture's numbers are asserted all over the suite.** Adding a file or a commit to `buildFixture()` moves: 8 commits (`test/scan.test.mjs:89`, `test/signals.test.mjs:26`, `test/signals.test.mjs:49`); 14 readable files (`test/cli.test.mjs:58`, `test/cli.test.mjs:60`, `test/kb.test.mjs:260`); the first and last commit dates (`test/scan.test.mjs:90-91`); the three env names (`test/scan.test.mjs:101`); 11 unwritten docs after init (`test/cli.test.mjs:75`); 13 stamped and 12 fresh docs after sync (`test/cli.test.mjs:84`, `test/cli.test.mjs:88`, `test/kb.test.mjs:257`, `test/kb.test.mjs:286`); 8 uncovered files once the module doc is narrowed (`test/kb.test.mjs:362`). Line numbers inside fixture files are load-bearing too: the comment lines asserted at `test/files.test.mjs:60-62` and `test/signals.test.mjs:54`, the line counts at `test/files.test.mjs:48` and `test/kb.test.mjs:143`, the positions of lines 3-9 of the fixture's session file that `test/citations.test.mjs:99`, `test/citations.test.mjs:121-123` and `test/citations.test.mjs:160` rely on, and every citation `fillKb()` writes (`test/helpers.mjs:198-203`, `test/helpers.mjs:213`, `test/helpers.mjs:239`), which must stay inside its file or `test/kb.test.mjs:111` sees a warning.
2. **The fixture must stay small enough that `_root` prints in plain digits.** `test/cli.test.mjs:60` expects digits only in the token column of the `_root` row, and `fmtTokens()` prints `1k` from 1,000 tokens up (`src/util.mjs:351-355`, used at `src/cli.mjs:170`). The fixture's literals are a few kilobytes; the assertion breaks once the readable files pass about 4,000 bytes.
3. **`multiUnitRepo()` is sized to a window.** Each of its three areas holds four files of 64 filler lines, about 2,400 tokens (comment at `test/cli.test.mjs:15`), which is more than the 2,000-token budget the tests ask for. An area stays one unit only because of the 1.5× tolerance (`src/scan.mjs:431`), and stays out of `_root` only because it exceeds the 1,500-token "tiny" threshold (`src/scan.mjs:413`, `src/scan.mjs:456`). Changing the line count (`test/cli.test.mjs:20`) folds the areas into `_root` or cuts them into numbered parts, and the four unit ids asserted at `test/cli.test.mjs:188` and `test/cli.test.mjs:307`, and assumed at `test/cli.test.mjs:204`, `test/cli.test.mjs:214`, `test/cli.test.mjs:220`, `test/cli.test.mjs:236`, `test/cli.test.mjs:253` and `test/cli.test.mjs:259`, no longer exist. `test/scan.test.mjs:162-164` builds a smaller repository of the same shape.
4. **The stub agent is coupled to product wording, and a mismatch is mostly silent.** It keys on the first heading of a playbook (`test/stub-agent.mjs:20`, for example `playbooks/map.md:1`), on the phrases "document unit" and "Write the module doc at" (`test/stub-agent.mjs:21`, `test/stub-agent.mjs:30`, against `playbooks/map.md:1` and `playbooks/map.md:3`), on the opening words of the headless preface (`test/stub-agent.mjs:23`, `src/analyze.mjs:18`), on its own copy of the list of eight topical docs (`test/stub-agent.mjs:34`, `src/analyze.mjs:16`), on the line `decision new` prints (`test/stub-agent.mjs:37`, `src/cli.mjs:279`), and on two literal strings of the decision template (`test/stub-agent.mjs:38`, `templates/decision.md:10`, `templates/decision.md:26`). Rewording any of these fails an analyze test far from the cause: an unrecognised title exits 4, while a `replace` that finds nothing changes nothing and raises nothing.
5. **Setup tests must override `HOME`.** `runSetup` installs under `os.homedir()` (`src/setup.mjs:36`, `src/setup.mjs:42-43`, `src/setup.mjs:69`). All four setup invocations pass a temp directory as `HOME` (`test/cli.test.mjs:346`, `test/cli.test.mjs:378`, `test/cli.test.mjs:388`). A new setup test without it installs into, or uninstalls from, the developer's real home.
6. **Environment the suite still depends on.**
   - **(a)** The spawned CLI finds `git` only in `/usr/bin`, `/bin`, `/usr/sbin` and `/sbin` (`test/helpers.mjs:67`), while the helper's own git calls use the developer's PATH (`test/helpers.mjs:37-41`). With git installed elsewhere only, the CLI treats fixtures as directories without history, because the product's `git()` returns null on any failure (`src/util.mjs:51-64`).
   - **(b)** The OS temp directory must not lie inside a git work tree or below a directory that has a `.context/`. `findRoot` walks up looking for a knowledge base and then asks git for the top level (`src/cli.mjs:89-101`), so `test/cli.test.mjs:39-52` would find the outer one; `test/files.test.mjs:74` and `test/scan.test.mjs:117` expect no git.
   - **(c)** The two `analyze --yes` assertions without `--agent-cmd` (`test/cli.test.mjs:263-264`) and the `--agent codex` one (`test/cli.test.mjs:270`) are safe because argument validation and the PATH check throw before any agent starts (`src/analyze.mjs:207`, `src/analyze.mjs:223`, `src/analyze.mjs:242-244`), and because `CLEAN_PATH` holds no agent binary. If validation ever moves behind the spawn, the default `claude` would be started for real wherever it is reachable.
7. **POSIX only**, in line with `README.md:220` ("macOS and Linux only"): `cp -R` (`test/helpers.mjs:89`), `/dev/null` as git config path and hooks path (`test/helpers.mjs:24`, `test/helpers.mjs:38`), `sh` launchers (`test/cli.test.mjs:174`), a literal colon as PATH separator (`test/cli.test.mjs:175`, `test/cli.test.mjs:346`). The fixture also needs a git that accepts `init -b` (`test/helpers.mjs:98`).
8. **Tests inside a file must stay serial and synchronous.** The `about` test changes the working directory of the whole process and restores it in a `finally` (`test/kb.test.mjs:522-536`), because `about()` resolves its inputs against the current directory (`src/decisions.mjs:87-89`). The fixture and the synced templates are module-level caches (`test/helpers.mjs:93`, `test/kb.test.mjs:18`, `test/citations.test.mjs:14`) shared by every test of a file, and `ready()` in `test/kb.test.mjs` hands every test the same `sync` object (`test/kb.test.mjs:26-28`): do not mutate it.
9. **`fillKb()` and `writeDoc()` bypass the templates.** `writeDoc()` replaces the whole file and builds the frontmatter by plain concatenation, arrays as JSON and scalars raw (`test/helpers.mjs:192-195`). Tests of written docs therefore never contain template text; only the stub agent and the decision-stub tests edit real stubs (`test/stub-agent.mjs:14-18`, `test/kb.test.mjs:545-570`).
10. **The fake credentials are load-bearing, and must not be copied into this knowledge base.** The fixture's `.env` holds realistic-looking fake values (`test/helpers.mjs:186`), and `test/kb.test.mjs:200` and `test/kb.test.mjs:204` write fake secrets into docs to prove that check rejects them. The leak assertions search for fragments of those values (`test/files.test.mjs:56-57`, `test/scan.test.mjs:108`), so changing a value means changing the fragments. Quoting any of them in `.context/` makes `ctx check` fail (`src/check.mjs:17-25`, `src/check.mjs:117`).
11. **Messages are pinned verbatim, awkward ones included.** `test/kb.test.mjs:267` and `test/kb.test.mjs:508` expect "1 records" exactly as the sync index prints it, so fixing that plural breaks two assertions. `test/kb.test.mjs:149` and `test/kb.test.mjs:151` pin the exact count of check errors and warnings, and `test/cli.test.mjs:306` pins "timed out after 0.6s" for `--timeout 0.01`, which is read in minutes, so 0.6 seconds (`src/analyze.mjs:181`, `src/analyze.mjs:130`, `src/analyze.mjs:268`).
12. **Do not add an analyze test that reaches finalize twice in quick succession.** Finalize counts as done only if the `synced_at` stamp changed (`src/analyze.mjs:290-291`), and the stamp has one-second resolution (`src/util.mjs:19`). Today the only repeat of a completed run is a dry run (`test/cli.test.mjs:229`).

## Tests

This unit is the tests; nothing tests it. No test is skipped, focused or marked todo (the `test.skip` at `test/helpers.mjs:174` is fixture content). The suite was not run while writing this doc.

**Running.** `npm test` runs all seven files (`package.json:20`). One file: `node --test test/kb.test.mjs`. One test by name: `node --test --test-name-pattern="falls back" test/kb.test.mjs`; the flag may be missing from older releases that the `>=18` floor allows (`package.json:16-18`).

**What the suite pins.** Against the fixture: the scan inventory and stack (`test/scan.test.mjs:85-110`), the decision trail mined from history (`test/signals.test.mjs:20-64`), the whole init → sync → status lifecycle (`test/cli.test.mjs:67-118`, `test/kb.test.mjs:255-399`), check's errors versus warnings, secrets and the brief budget (`test/kb.test.mjs:118-251`), citation drift and `ctx relocate` (`test/citations.test.mjs:109-341`), and the git fallback of status when the local cache is missing (`test/kb.test.mjs:373-383`, `test/kb.test.mjs:614-627`). Against synthetic input: the unit partition (`test/scan.test.mjs:24-144`), glob and frontmatter parsing (`test/util.test.mjs`). Through the stub agent: every analyze outcome (`test/cli.test.mjs:198-308`).

**Not covered.** Found by searching the test files for each flag and message; the lines point at the untested code.

- `analyze`: the interactive confirmation (`src/analyze.mjs:136-141`, `src/analyze.mjs:247`); the SIGKILL follow-up for an agent that ignores SIGTERM (`src/analyze.mjs:102`); the 500-entry cap on the Claude deny list (`src/analyze.mjs:29`, `src/analyze.mjs:62`); `--budget` through the CLI (only through `makeAdapter`, `test/cli.test.mjs:311`); `init --analyze` (`src/cli.mjs:318`).
- CLI: `--root` and `--here` (`src/cli.mjs:90-92`); `decision reject` through the CLI (`src/cli.mjs:284-286`) and the `decisions` alias (`src/cli.mjs:341`); `--help`.
- `setup`: no agent directory (`src/setup.mjs:66`); a `ctx` already on PATH (`src/setup.mjs:82-83`); a missing launcher directory (`src/setup.mjs:86-87`); a launcher directory that is not on PATH (`src/setup.mjs:85`, `src/setup.mjs:92`); `--bin <dir>`, `--claude`, `--codex`.
- `check`: the hard-coded credential pattern (`src/check.mjs:23`; the other six are asserted at `test/kb.test.mjs:207-213`); duplicate decision ids (`src/check.mjs:102`); the shallow-clone and no-history skips of commit verification (`src/check.mjs:196-200`).
- `status`: a synced commit that is missing from the clone (`src/status.mjs:164`).
- Scan and signals: every manifest format except npm and pip requirements (`src/scan.mjs:247-250`, `src/scan.mjs:259-305`); dependency history for anything but an npm manifest (`src/signals.mjs:76-103`); the `_root-NN` and `_rest-NN` part names (`src/scan.mjs:442`); large and generated files (`src/files.mjs:310-311`, `src/files.mjs:319`).
- Quoting of a checkout path that contains whitespace: the tests compute the expected spelling instead of forcing the quoted branch (`test/cli.test.mjs:11`, `src/playbooks.mjs:30`, `src/setup.mjs:15`).

**Assertions that prove less than they say.**

- `test/cli.test.mjs:322` says the Claude allow-list holds "nothing that prints a file, mutates the repo or reaches the network", but its pattern is a deny-list of command names; the exact list is pinned by `test/cli.test.mjs:323` (`ls` and `wc` beyond git and ctx), which is what actually guarantees it. A secret path that contains parentheses is expected to be missing from the deny list (`test/cli.test.mjs:311`, `test/cli.test.mjs:326`; filter at `src/analyze.mjs:61`) and the list stays reported as unguarded.
- `test/kb.test.mjs:381` checks the git-fallback list of changed files with `includes`; `test/kb.test.mjs:614-627` is the strict version of the same scenario: a secret, a tracked lock file, an ignored file and the knowledge base itself all change, and none of them may be listed.

## Decision clues

When this doc was written the repository had no commits, so no history could be consulted. Every "why" below is a hypothesis unless a comment states it.

- **No dependencies, Node's own runner.** Stated as a property (`README.md:97`, `README.md:231`; the manifest has no dependency fields); the reason is not stated. Possibly because ctx is installed by cloning and running one script, with no `npm install` step (`README.md:100-103`), so a test framework would be its only dependency. Medium confidence.
- **A real process plays the agent**, started through the public `--agent-cmd` flag, where a mock of the spawn function would have been shorter. This exercises the prompt on stdin, the private launcher and the `CTX_CMD` hand-off for real (`test/cli.test.mjs:222`); the header at `test/stub-agent.mjs:2-4` and `README.md:231` present it as the intended design. The price is Invariants 4.
- **`tmpDir()` resolves the real path** (`test/helpers.mjs:17`), without comment. Probably for macOS, where the temp directory sits behind a symlink: `cmdInit` compares the root with `os.homedir()` as plain strings, and `test/cli.test.mjs:121-124` passes one temp directory as both working directory and `HOME`. Mechanism read, intent inferred.
- **`CLEAN_PATH` reaches node through a private symlink** (`test/helpers.mjs:58-66`). The comment says why: node's own bin directory may hold a linked `ctx`.
- **Fixtures are copied with `cp -R`**, not with a Node API (`test/helpers.mjs:86-91`). The comment explains copying instead of rebuilding ("Much faster than rebuilding history"), not the choice of `cp`. Unknown.
- **A run in which the agent modified source still exits 0** (`test/cli.test.mjs:258-261`). The comment says analysis "must never do that"; the product prints a warning (`src/analyze.mjs:300-304`) and ties the exit code to failed phases only (`src/analyze.mjs:309`). The test pins exit 0 on purpose. Why a warning and not a failure is not stated.
- **Test files follow layers, not modules.** `test/kb.test.mjs` covers many modules, while cli, playbooks, analyze and setup have no file of their own and are reached through the spawned CLI. Possibly because those four mostly print and orchestrate. Not stated.

## Open questions

- Is the suite meant to run anywhere but a maintainer's own machine (Invariants 6 and 7)? It needs POSIX tools, git in a system directory and a temp directory outside any repository.
- Should the stub agent's list of eight topical docs (`test/stub-agent.mjs:34`) be read from `src/analyze.mjs:16` instead of copied, so that the two cannot drift?
- Is a failed-to-edit-source analyze run meant to exit 0 (`test/cli.test.mjs:260`), or only warn for now?

## Coverage

Read all 9 files in full (2,181 lines). To trace what each test reaches I also read `src/analyze.mjs`, `src/setup.mjs`, and the parts of `src/cli.mjs`, `src/check.mjs`, `src/status.mjs`, `src/util.mjs`, `src/scan.mjs`, `src/files.mjs`, `src/playbooks.mjs`, `playbooks/*.md` and `templates/decision.md` that the tests exercise or the stub agent matches. The suite was not run, so every statement here about what a test or the product would do under some condition comes from reading the code, not from watching it happen; the fixture counts quoted in Invariants 1 are the numbers the assertions state, not numbers I re-derived. There is no git history to consult.
