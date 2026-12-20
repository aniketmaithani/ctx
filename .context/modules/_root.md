---
title: Repository root
summary: How ctx is launched, packaged and described - the entry script, package.json, the README and the agent skill template that ctx setup installs
type: module
unit: _root
covers: ["*", "bin/**", "skill/**", ".github/**"]
coverage: full
---
# Repository root

The files that make `ctx` a product rather than a folder of modules: the executable entry script, the package manifest, the README, the agent skill template that `ctx setup` installs for Claude Code and Codex, and the root `.gitignore`. Almost no logic lives here (`bin/ctx.mjs` is 11 lines), but this is what a person or an agent meets first: how the tool starts, which version it reports, what it promises, and what an agent is told to do when someone types `/ctx`. The README is the main user documentation. No test reads it, so nothing checks it against the code; the places where it and `ctx help` say more than the code does are listed under "Where the README and the code disagree".

## Responsibilities and boundaries

Owns:
- Process entry: a check that Node is 18 or later, a quiet exit when standard output is closed early (piped into `head`), then the exit code and last-resort error reporting (`bin/ctx.mjs:4-19`).
- Package identity: name `ctx`, version, license, repository URL, the `bin` mapping, the Node floor, the test command (`package.json:2-20`).
- The public description of behaviour: install, workflow, command list, design rationale (`README.md:1-252`).
- The license (`LICENSE`), the CI workflow (`.github/workflows/test.yml`), and `.contextignore`, which keeps the published example in `examples/express/` out of this repository's own scan.
- The text agents load as the `ctx` skill (`skill/ctx/SKILL.md:1-45`).
- What git ignores at the top level (`.gitignore:1-3`). ctx lists a repository through `git ls-files --exclude-standard` (`src/files.mjs:137`), so this file also shapes what ctx sees when it scans itself.

Does not own:
- Any command's behaviour. `main()` and the dispatch are in `src/cli.mjs:305`; see [src](src.md).
- Installation. `runSetup()` (`src/setup.mjs:35`) renders and copies the skill and writes the launcher; only the template lives here.
- What agents are told to do. That is `playbooks/` ([playbooks](playbooks.md)); the skill only routes to them (`skill/ctx/SKILL.md:11`).

Called by: the launcher `ctx setup` writes into `~/.local/bin` (`src/setup.mjs:79-90`); the private launcher `ctx analyze` writes for its agents (`src/analyze.mjs:148`); the absolute fallback command that playbooks print when `ctx` is not on PATH (`src/playbooks.mjs:30-31`) and that the installed skill embeds (`src/setup.mjs:14-15`); npm's bin link (`package.json:13-15`); the CLI tests (`test/helpers.mjs:10`, `test/cli.test.mjs:10`). Calls out to: `main` from `src/cli.mjs`, loaded with a dynamic `import()`, and nothing else (`bin/ctx.mjs:12`).

## Key files
| File | Role |
|---|---|
| `bin/ctx.mjs` | Entry script. Runs `main(argv)`, turns its result into the exit code, prints errors nothing else caught |
| `package.json` | Manifest. `version` is read at runtime; `bin`, `engines`, `scripts.test`; declares no dependencies |
| `README.md` | The user documentation. Hand-maintained, untested |
| `skill/ctx/SKILL.md` | Template of the agent skill; two placeholders are filled in at install time |

## Public surface

- **The `ctx` executable.** On a Node older than 18 it prints one line and exits 1 before loading anything (`bin/ctx.mjs:4-7`). Otherwise `bin/ctx.mjs` hands `process.argv.slice(2)` to `main` (`bin/ctx.mjs:12`). Exit code: the number `main` resolves to, 0 if it resolves to nothing (`bin/ctx.mjs:13`); 1 if it rejects (`bin/ctx.mjs:17`). Errors go to stderr as `ctx: <message>` (`bin/ctx.mjs:16`; `src/cli.mjs:366` uses the same shape).
- **`CTX_DEBUG`** (any non-empty value): print the stack instead of the message for errors that reach the entry script (`bin/ctx.mjs:15-16`). Listed in `ctx help` (`src/cli.mjs:85`), not in the README. Usage errors are `CtxError`s, caught and printed by `main` (`src/cli.mjs:365-367`), so in practice it shows stacks only for unexpected failures.
- **`package.json` fields that code reads.** `version` becomes `TOOL_VERSION` (`src/util.mjs:10-12`): printed by `ctx --version` (`src/cli.mjs:309`) and in the help header (`src/cli.mjs:20`), written into the installed skill (`src/setup.mjs:15`) and into `state.json` as `tool` (`src/sync.mjs:161`). `bin.ctx` is what `npm link` exposes (`package.json:13-15`, `README.md:109`). `scripts.test` is the whole test command (`package.json:20`).
- **The skill template.** Frontmatter `name`, `description`, `argument-hint` (`skill/ctx/SKILL.md:2-4`); placeholders `{{ctx_fallback}}` (`skill/ctx/SKILL.md:15`) and `{{version}}` (`skill/ctx/SKILL.md:45`); the closing marker `<!-- ctx-skill` (`skill/ctx/SKILL.md:45`).
- **The command list**, in the README (`README.md:175-192`) and in `ctx help` (`src/cli.mjs:20-86`). `ctx relocate` appears in both (`README.md:186`, `src/cli.mjs:71`) and is handled by `cmdRelocate` (`src/cli.mjs:245-281`).

## How it works

1. **Start.** `bin/ctx.mjs` checks the Node version (`bin/ctx.mjs:4-7`), then loads `src/cli.mjs` and calls its `main` (`bin/ctx.mjs:12`). `main` parses flags, answers `--version` and help, then dispatches on the command name (`src/cli.mjs:305-364`). `setup` is handled before the repository root is resolved (`src/cli.mjs:314-323`). The README installs the script with `node bin/ctx.mjs setup` (`README.md:102`).
2. **Errors, two layers.** `main` catches `CtxError` inside its `try`, prints `ctx: <message>` and returns 1; anything else is rethrown (`src/cli.mjs:365-367`). `runAnalyze` is awaited inside that `try` (`src/cli.mjs:327`, `src/cli.mjs:361`), so its usage errors take the same path. The entry script's rejection handler sees only non-`CtxError` failures (`bin/ctx.mjs:14-18`).
3. **Skill, from template to agent.** `ctx setup` calls `runSetup()` (`src/cli.mjs:316`). It reads the template from the tool's own folder (`src/setup.mjs:12`), replaces `{{ctx_fallback}}` with `node` plus the absolute script path and `{{version}}` with the package version (`src/setup.mjs:14-15`), and writes the result into the skills folder of each agent whose home directory exists (`src/setup.mjs:42-43`, `src/setup.mjs:62`). An agent that loads the skill matches the request against the table at `skill/ctx/SKILL.md:21-31` and runs `ctx playbook <name>`; the procedure is in the playbook, not the skill (`skill/ctx/SKILL.md:11`). The rules at `skill/ctx/SKILL.md:33-39` apply in any repository that has `.context/`.
4. **Tests.** `npm test` runs `node --test test/*.test.mjs` (`package.json:20`); the shell expands the glob.

## Dependencies

- Internal: `src/cli.mjs`, imported at `bin/ctx.mjs:12`. Inward: `src/util.mjs` (`src/util.mjs:9`), `src/setup.mjs` (`src/setup.mjs:12`), `src/playbooks.mjs` (`src/playbooks.mjs:35`) and `src/init.mjs` (`src/init.mjs:13`) read files relative to this unit's folder, and `src/analyze.mjs:148` and `src/playbooks.mjs:30` embed the script path.
- External: Node 18 or later (`package.json:16-18`, `README.md:97`); `env` and `node` on PATH for the shebang (`bin/ctx.mjs:1`). No npm packages: `package.json` has no `dependencies` or `devDependencies` key.
- Environment: `CTX_DEBUG` (`bin/ctx.mjs:15`).

## Invariants and gotchas

- **The entry script's path is hard-coded in seven places**: `package.json:14`, `src/setup.mjs:14`, `src/setup.mjs:72`, `src/playbooks.mjs:30`, `src/analyze.mjs:148`, `test/helpers.mjs:10`, `test/cli.test.mjs:10`. Installed launchers and skills also embed its absolute path (`src/setup.mjs:15`, `src/setup.mjs:79`). Moving the script or the clone breaks them until `ctx setup` is run again from the new location.
- **The clone is one unit of deployment.** `TOOL_ROOT` comes from the location of `src/util.mjs` (`src/util.mjs:9`); `package.json` is read from it (`src/util.mjs:11`), as are the skill, playbooks and templates. `package.json` has no `files` list.
- **`main` must stay an exported async function that resolves to an exit code** (`bin/ctx.mjs:12-13`). Commands signal failure by returning 1 or throwing `CtxError`, not by calling `process.exit()`.
- **Exit is by `process.exitCode`, not `process.exit()`** (`bin/ctx.mjs:13`, `bin/ctx.mjs:17`). The one exception is the Node version check, which runs before anything is loaded (`bin/ctx.mjs:6`). The process ends when the event loop drains, so anything a command leaves open (a timer, a readline interface, a child process) keeps the CLI running. `analyze` closes its readline interface (`src/analyze.mjs:139`) and `unref`s its kill timer (`src/analyze.mjs:102`).
- **`bin/ctx.mjs` is executable on disk** (`ls -l` shows `-rwxr-xr-x`), but no commit exists, so git records no mode yet. Launchers and tests call it through `node` (`README.md:102`, `src/setup.mjs:79`, `src/analyze.mjs:148`), which survives a checkout that loses the mode.
- **The Node floor is declared, and checked at startup.** `package.json:16-18` and `README.md:97` say 18; the entry script refuses to start on anything older (`bin/ctx.mjs:4-7`). The check has no static import and nothing newer than a dynamic `import()` around it, so that a Node able to parse the file prints the message (`bin/ctx.mjs:2-3`, `bin/ctx.mjs:12`): keep it that way. A Node too old to parse a dynamic import fails on syntax instead; v8.17.0 does (observed 2026-12-20). A test runs the check with a faked version number (`test/cli.test.mjs:502-511`).
- **Skill template rules.** Each placeholder may appear only once: `skillText()` uses `String.replace` with a string pattern, which replaces the first occurrence (`src/setup.mjs:15`). Any other `{{…}}` ships unrendered, and `test/cli.test.mjs:439` fails on it. The `<!-- ctx-skill` marker (`skill/ctx/SKILL.md:45`) must survive: `runSetup` treats an installed file without it as someone else's and neither updates nor removes it (`src/setup.mjs:51`, `src/setup.mjs:59`). The file must open with `---`, `name: ctx`, `description:` (`test/cli.test.mjs:438`). Installed copies never update themselves: after editing the template or bumping `version`, `ctx setup` must be run again, and it then reports "updated" (`src/setup.mjs:60-64`).
- **Keep the skill a router.** `skill/ctx/SKILL.md:11` makes the printed playbook the source of truth; procedure written into the skill would fork from `playbooks/` and go stale in installed copies.
- **The command surface is described by hand in four places**: `README.md:175-192`, `HELP` (`src/cli.mjs:20-86`), the skill's table and command line (`skill/ctx/SKILL.md:21-31`, `skill/ctx/SKILL.md:43`), and `PLAYBOOKS` (`src/playbooks.mjs:12-23`). Two tests cross-check part of it: the help text must mention a fixed list of options (`test/cli.test.mjs:30-31`), and every playbook must render and appear in the printed list (`test/cli.test.mjs:132-166`). Nothing compares the README or the skill's table with what the dispatch accepts (`src/cli.mjs:324-364`). The rule about which decision statuses bind is repeated in `README.md:61-66`, `skill/ctx/SKILL.md:37`, `src/bridge.mjs:22` and `src/sync.mjs:79-81`. Change one, change all.
- **`version` fails soft.** If `package.json` cannot be read or parsed, the tool reports `0.0.0` (`src/util.mjs:11`).
- **`.gitignore` does not list `.context/`.** That matches the README, which says a knowledge base is versioned like code (`README.md:201-202`) and that this repository's own is advertised (`README.md:46`). Only its cache is ignored, through a second ignore file that `ctx init` writes inside `.context/` (`src/init.mjs:100`).
- **For whoever edits this doc.** `ctx check` verifies a citation only when the token is a path with a slash, or a bare file name with a line number (`src/check.mjs:151-164`). `covers` includes `*`, which matches top-level files only (`src/util.mjs:92`, `src/kb.mjs:151-160`), so any top-level file ctx can analyze marks this doc stale, not only edits to the five it describes.

## Where the README and the code disagree

Checked against the code as it is now (2026-12-20). The code is described as it is; which side is intended is for a maintainer to say.

- **Secrets "denied by a permission rule"** (`README.md:83-88`). Headless Claude Code runs get one `Read(./<path>)` deny rule per secret path (`src/analyze.mjs:61-63`), and no rule names Grep or Glob. The README says all three tools honour it; that is Claude Code's behaviour, not this code's, and D-0008 records the check made against Claude Code 2.1.353. Only secret paths without parentheses get a rule, and only the first 500 (`src/analyze.mjs:29`, `src/analyze.mjs:61-62`), which the README states; the rest are off-limits by instruction alone (`src/analyze.mjs:299`). `agent-cmd` and Codex get no rules at all (`src/analyze.mjs:52`, `src/analyze.mjs:70`), which `README.md:92-93` does say.
- **`setup` in `ctx help`** says it installs "the /ctx skill for Claude Code and Codex, and a `ctx` launcher on PATH" (`src/cli.mjs:28`), without the conditions. The code installs a skill only for an agent whose home folder exists (`src/setup.mjs:42-43`) and the launcher only if `~/.local/bin` already exists and no other `ctx` is on PATH (`src/setup.mjs:82-83`, `src/setup.mjs:86-87`). The README states both conditions, and that uninstall also removes the skill folder when it is then empty (`README.md:105-110`, `src/setup.mjs:52-55`).
- **The personal `CLAUDE.local.md`** (`README.md:156-159`). The README says it "gets the import for the same reason"; the code does that only while `bridges.claude_md` is `"auto"` (`src/bridge.mjs:119`, `src/bridge.mjs:123`). The other condition, that a `CLAUDE.md` which already imports `AGENTS.md` gets no block, is in the README (`README.md:156-157`, `src/bridge.mjs:117-120`).
- **"Citations are checked"** (`README.md:70-75`) now matches the code: a missing path without a line number is a warning (`src/check.mjs:165-167`), and commits are not checked in a shallow clone or without history (`src/check.mjs:201-204`). What the README leaves out is `--force`, which stamps despite errors (`src/sync.mjs:154`; in help at `src/cli.mjs:80`).
- **The README command list is incomplete** (`README.md:175-192`). Not listed: `init --analyze` (`src/cli.mjs:37`), `--root` and `--here` (`src/cli.mjs:84`), the setup options `--claude`, `--codex`, `--dir`, `--bin`, `--no-bin` (`src/cli.mjs:29-31`), `analyze --retries` (`src/cli.mjs:55`), and the environment variables `CTX_CMD`, `NO_COLOR`, `CTX_DEBUG` (`src/cli.mjs:85`).
- **The skill's one-line inventory** of `.context/` (`skill/ctx/SKILL.md:9`) leaves out the journal and the open questions that `TOPICS` lists (`src/kb.mjs:20-21`). The README's table has them, and mentions `.cache/` (`README.md:16-27`, `src/init.mjs:100`).
- **Node 18** (`README.md:97`) is a requirement the entry script enforces (`bin/ctx.mjs:4-7`).
- **"Claude Code 2.1.277 or later reads it too"** (`README.md:154`) is an external claim, not re-checked here. The code gates one flag on Claude Code 2.1.259 (`src/analyze.mjs:56`); the bridge comment repeats 2.1.277 (`src/bridge.mjs:4`).

Agreeing with the code today, and worth not re-breaking: `ctx help` lists every option (checked command by command against `src/cli.mjs:305-364`; the `decisions` alias at `src/cli.mjs:350` is accepted but not listed, which the README does not claim); the `--dir` wording in help now matches the code (`src/cli.mjs:30`, `src/setup.mjs:40-44`); `analyze --dry-run` writes nothing and starts nothing (`src/analyze.mjs:304`, `test/cli.test.mjs:362-368`); `.contextignore` negation works, last match wins (`src/util.mjs:133-152`, `test/util.test.mjs:43-46`); the tool runs without git (`src/files.mjs:135-142`, `src/signals.mjs:141`).

## Tests

No test file belongs to this unit; it is exercised through [test](test.md).
- `test/cli.test.mjs:25-37`: no arguments, `help` (with a fixed list of options it must mention), `--version` and an unknown command, through the real entry script.
- `test/cli.test.mjs:428-459`: setup renders the skill for both agents (frontmatter intact, no placeholder left, absolute fallback present), the launcher is executable and runs, a second run is a no-op, and uninstall removes the skill files and the launcher. A skill folder that holds other files keeps them (`test/cli.test.mjs:449-456`).
- `test/cli.test.mjs:461-480`: setup never overwrites a foreign skill or launcher; `--dir` with `--no-bin` installs only into that directory.
- `test/cli.test.mjs:362-386`: a dry run and a declined run write nothing; bad numeric options are usage errors without a stack trace.
- `test/kb.test.mjs:118-153` pins the citation severities that `README.md:70-75` describes.
- Not covered: the README and the skill's tables against the real command surface; `npm link` and the `bin` mapping; the Node floor; `CTX_DEBUG` behaviour.
- Run only these with `node --test test/cli.test.mjs`. The suite was not run while writing this doc.

## Decision clues

When this doc was written the repository had no commits (`git log` reported "does not have any commits yet"), so nothing below can be dated or attributed; every reason is a hypothesis unless a file states it.

- **Node floor of 18** (`package.json:16-18`, repeated at `README.md:97`). Possible reasons: the built-in test runner the suite uses (`package.json:20`, `test/cli.test.mjs:1`) arrived in Node 18, or 18 was the oldest supported release at the time. Only the test runner is visible as a reason. Low confidence.
- **No dependencies** (`package.json:1-22`; `README.md:97`, `README.md:247`). The cost shows in `src/`: argument parsing, a frontmatter subset and glob matching are hand-written (`src/util.mjs:313`, `src/util.mjs:208`, `src/util.mjs:82`). Possible reasons: install is a clone and one command with no install step (`README.md:100-103`), and playbooks can name `node` plus one script that works from any directory (`src/playbooks.mjs:30-31`); or supply-chain caution. The README states the fact, not the reason. Medium confidence for the first reading.
- **Distributed by clone and `ctx setup`, not as an npm package** (`"private": true` at `package.json:4`; `README.md:95-110`). The launcher pins the absolute path of the node binary that ran setup; a comment gives the reason: agents and GUI apps do not always inherit a version manager's PATH (`src/setup.mjs:77-78`). Why publishing is ruled out is not stated.
- **The skill is a template rendered at install, and deliberately thin.** Rendering lets the installed skill know where the CLI lives even when PATH does not (`test/cli.test.mjs:440`). Thinness is stated in three places: the playbook is the source of truth (`skill/ctx/SKILL.md:11`), playbooks live in the tool so every agent runs the current version (`src/playbooks.mjs:2`), and running a playbook "is the whole integration" (`README.md:199-201`). High confidence.
- **`.mjs` files and `"type": "module"`** (`package.json:12`): either alone would do; no evidence for both.
- **`process.exitCode` rather than `process.exit()`** (`bin/ctx.mjs:13`, `bin/ctx.mjs:17`). Probably so buffered output is flushed before exit; no comment says so.
- **MIT license and one CI workflow, but no linter or type checker.** `LICENSE` and the `license` field in `package.json` were added on 2026-12-20, with `.github/workflows/test.yml`, which runs `npm test` on Ubuntu and macOS with Node 18 to 24. Whether a linter was left out on purpose, nothing in the repository says.

## Open questions

The consolidated list is `.context/open-questions.md`; the numbers below are its numbers.

- **Q-002** Is ctx meant to stay clone-and-setup only, or be published to npm? `package.json:4` marks it private, and it is named `ctx` at `package.json:2`.
- **Q-007** Is there an intended minimum Claude Code version? The README relies on behaviour dated to 2.1.277 (`README.md:154`), while `src/analyze.mjs:56` gates one flag on 2.1.259.
- Answered there: the license, MIT (Q-001, by the maintainer). By the agent that built the tool, and not yet confirmed by the maintainer: why the Node floor is 18 (Q-010), and whether the conditions under which `setup` installs anything are intended (Q-011).

## Coverage

Read all five files in full: `README.md`, `package.json`, `bin/ctx.mjs`, `skill/ctx/SKILL.md`, `.gitignore`. To establish boundaries and test the README's claims I also read, in full, `src/cli.mjs`, `src/setup.mjs`, `src/analyze.mjs`, `src/bridge.mjs`, `src/util.mjs` and `src/check.mjs`; in part, `src/kb.mjs`, `src/files.mjs`, `src/sync.mjs`, `src/signals.mjs`, `src/init.mjs`, `src/playbooks.mjs`, `test/cli.test.mjs`, `test/kb.test.mjs`, `test/util.test.mjs` and `test/helpers.mjs` (the ranges cited above); `src/citations.mjs` only by grep for `anchors.json`. Not done: the test suite was not run; there is no git history to consult; Claude Code's own documentation was not re-fetched, so its behaviour with `AGENTS.md` and with deny rules is carried as an external claim; what Codex, Cursor, Copilot and Gemini CLI read (`README.md:153`) was not checked.
