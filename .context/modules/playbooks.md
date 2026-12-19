---
title: playbooks
summary: The nine playbooks and the shared ground-rules partial that ctx renders and prints for agents - the source of truth for how the project memory is built, verified and used
type: module
unit: playbooks
covers: ["playbooks/**"]
coverage: full
---
# playbooks

This unit is the set of instructions ctx hands to coding agents: nine markdown playbooks and one shared partial of ground rules. The CLI keeps the deterministic work and "all the prompts"; an agent does the reading and the reasoning by following a playbook that the CLI prints with this repository's facts filled in (`README.md:197-199`). Nothing here executes, yet these files are the product's method: the skill tells agents that the printed playbook, not its own summary, is the source of truth (`skill/ctx/SKILL.md:11`).

## Responsibilities and boundaries

- **Owns** the wording of every procedure an agent follows: the build phases and their orchestrator (init, then map, synthesize, decisions, finalize), the upkeep and use procedures (refresh, feature, why, record), and the nine ground rules.
- **Does not own** rendering, argument handling or side effects: that is `renderPlaybook` (`src/playbooks.mjs:116`, unit `src`). Nor the injected facts: the scan summary (`src/scan.mjs:616`), the signal digest (`src/signals.mjs:352`), per-unit history (`src/signals.mjs:415`), the status block (`src/status.mjs:169`). Nor the doc skeletons the texts tell agents to fill (unit `templates`), nor the non-interactive preface that `ctx analyze` puts in front of a playbook (`src/analyze.mjs:18`).
- **Instruction prose that lives in the renderer instead.** The template syntax has no conditionals, so every conditional sentence an agent reads is built in code: the scaffolded-just-now notice (`src/playbooks.mjs:124`), the stub-or-revise instruction in map, with its counts of changed and re-pointed citations and its note about a unit whose boundaries no longer match the doc (`src/playbooks.mjs:158-167`), the effort estimate (`src/playbooks.mjs:102-106`), the oversized-unit warning (`src/playbooks.mjs:170`), the not-for-reading note (`src/playbooks.mjs:95-97`), the unwritten-modules warning (`src/playbooks.mjs:181`), the order to import existing decision records as `accepted` (`src/playbooks.mjs:186`) and the fallbacks for a missing task, question or decision (`src/playbooks.mjs:196-198`). A change of voice or policy has to be made in both places.
- **Called by** `ctx playbook <name>` (`src/cli.mjs:342-350`) and by `ctx analyze`, which renders map, synthesize, decisions and finalize itself (`src/analyze.mjs:264`). Agents are sent here by the skill (`skill/ctx/SKILL.md:23-27`), by status hints (`src/status.mjs:235-242`), by the block ctx maintains in agent instruction files (`src/bridge.mjs:24`) and by other playbooks (`playbooks/init.md:23`, `playbooks/refresh.md:17-19`, `playbooks/feature.md:10`, `playbooks/why.md:11`).
- **Calls out to** nothing at runtime. The texts tell agents to run `ctx check`, `ctx relocate`, `ctx sync`, `ctx status`, `ctx about`, `ctx decision` and `ctx playbook` (for example `playbooks/feature.md:10-11`, `playbooks/feature.md:31-38`), plus read-only git commands (`playbooks/map.md:33`, `playbooks/decisions.md:37`).

## Key files

| File | Role |
|---|---|
| `playbooks/_rules.md` | A partial, not a playbook: the nine "Ground rules" (cite everything, separate fact from inference, no secrets, stay inside the knowledge base, simple frontmatter, remove scaffolding). Spliced into all nine playbooks. |
| `playbooks/init.md` | Orchestrator for an interactive agent: embeds the scan summary and the unit table, runs four phases in order, prescribes the exact sub-agent prompt for parallel mapping (`playbooks/init.md:25`) and the five-point report to the user (`playbooks/init.md:41-49`). |
| `playbooks/map.md` | One unit in, one module doc out: read every file, trace flows, look outward, collect decision clues without settling them (`playbooks/map.md:28-34`). Handles both a fresh stub and a doc that already exists (`playbooks/map.md:34`). |
| `playbooks/synthesize.md` | Module docs in, eight topical docs out, in a fixed order (`playbooks/synthesize.md:25-38`); existing repository docs are "evidence, not truth" (`playbooks/synthesize.md:17`). |
| `playbooks/decisions.md` | The longest and most opinionated: candidate checklist, keep-or-drop test, an eight-step investigation, the origin and confidence vocabulary, the `ctx decision new` call, routing of unexplained facts (`playbooks/decisions.md:22-60`). |
| `playbooks/finalize.md` | `ctx check`, an adversarial re-read of a computed number of claims, the brief written last, a journal entry, `ctx sync` (`playbooks/finalize.md:11-37`). |
| `playbooks/refresh.md` | Steps 0 to 7 keyed to an embedded `ctx status` block, starting with `ctx relocate` (`playbooks/refresh.md:13-22`). |
| `playbooks/feature.md` | The only playbook allowed to change code (`playbooks/_rules.md:11`): load the memory, plan against binding and inferred decisions, implement, update the memory (`playbooks/feature.md:7-38`). |
| `playbooks/why.md` | Answer from the records first; otherwise investigate with step 3 of the decisions playbook and record the result (`playbooks/why.md:9-13`). |
| `playbooks/record.md` | Capture a decision at the moment it is made, as an `accepted` record with first-hand reasons (`playbooks/record.md:11-29`). |

## Public surface

The surface is one CLI command and, for whoever edits a file here, the variables that file may use. `ctx playbook` with no name lists the registry (`src/cli.mjs:344-347`, `src/playbooks.mjs:12-22`).

| Playbook | Argument | Variables besides `{{ctx}}` | Printing it also |
|---|---|---|---|
| init | none; honours `--concurrency` (`src/cli.mjs:349`) | `name`, `root`, `scan_summary`, `units_table`, `units_todo`, `units_total`, `concurrency` | rescans, re-mines signals, adds missing stubs, regenerates both indexes; creates the knowledge base when there is none (`src/playbooks.mjs:120-130`) |
| map | unit id, doc path or `.`; required (`src/playbooks.mjs:146`) | `name`, `unit_id`, `doc_path`, `covers`, `doc_state`, `effort`, `file_count`, `tokens`, `lines`, `oversized_note`, `files_table`, `not_read_note`, `unit_signals` | writes the unit's stub if it is missing (`src/playbooks.mjs:150`); for a doc that is already written, rewrites the line numbers of its citations whose code only moved, in that doc alone (`src/playbooks.mjs:153-155`) |
| synthesize | none | `name`, `module_docs`, `scan_summary` | nothing |
| decisions | none | `name`, `adr_note`, `signals_summary` | nothing |
| finalize | none | `status_block`, `sample` | nothing |
| refresh | none | `status_block`, `base_commit` | the same as init, but it refuses to run without a knowledge base (`src/playbooks.mjs:121`) |
| feature | task text | `task` | nothing |
| why | question text | `topic` | nothing |
| record | decision text | `title_line` | nothing |

All nine include the ground rules (`playbooks/init.md:7`, `playbooks/map.md:7`, `playbooks/synthesize.md:5`, `playbooks/decisions.md:7`, `playbooks/finalize.md:3`, `playbooks/refresh.md:3`, `playbooks/feature.md:29`, `playbooks/why.md:5`, `playbooks/record.md:7`); feature places them inside its step 4, where the memory is updated.

- "Nothing" means nothing beyond the caches: a missing or outdated scan is rebuilt (`src/scan.mjs:593-599`), and signals are mined again when the cached ones were taken from another state of the files or of the history (`src/playbooks.mjs:108-110`, `src/signals.mjs:327-338`).
- Computed values worth knowing: `sample` is 2 × the number of decision records + 6, clamped to 12–40 (`src/playbooks.mjs:193`); `concurrency` defaults to 3 (`src/playbooks.mjs:140`), the same as `ctx analyze` (`src/analyze.mjs:180`); `base_commit` is the first ten characters of the synced commit, or a literal placeholder when there is none (`src/playbooks.mjs:135`); `files_table` stops at 220 rows and points at the scan cache for the rest (`src/playbooks.mjs:76-83`); `units_table` lists module docs with a to-write or written state (`src/playbooks.mjs:58-72`); `effort` scales the suggested tool calls and doc length with file count and tokens (`src/playbooks.mjs:102-106`).

## How it works

1. **Guard and prepare** (`src/playbooks.mjs:117-130`). An unknown name fails. Without a knowledge base only init proceeds: it refuses a home or root directory (`src/init.mjs:21`), scaffolds one and says so in a preface. init and refresh then rescan, re-mine signals and scaffold, so new code already has stubs when the agent reads the text. Every other playbook reads the cached scan "so parallel agents do not all rescan" (`src/scan.mjs:590`).
2. **Collect the facts** for that playbook (`src/playbooks.mjs:131-198`). map first resolves its argument to a unit. `findUnit` tries the argument as an id exactly as given, then as a doc path, and only then strips a `modules/` prefix, so a repository with its own `modules/` directory can still be mapped by id (`src/playbooks.mjs:46-56`). If the cached scan does not know the unit it rescans once (`src/playbooks.mjs:148`). A unit whose module doc is written keeps its id when its code outgrows the budget (`src/scan.mjs:469-497`), so `map <unit>` goes on finding it.
3. **Render** (`src/playbooks.mjs:33-39`). The playbook and `playbooks/_rules.md` are read at call time from the directory ctx is installed in (`src/util.mjs:9`), not from the repository being analysed. The first `{{> rules}}` is replaced by the trimmed partial, then a single pass replaces every `{{word}}` (`src/util.mjs:289-294`); a word with no value throws. Values are inserted by a callback and never rescanned, so braces or dollar signs inside a scan summary, a status block or a user's task are harmless.
4. **No build step.** The launcher that `ctx setup` installs runs this checkout's script (`src/setup.mjs:72-79`), so an edit to a file here changes what every agent in every repository on the machine is told on its next call.
5. **`{{ctx}}`** is the command the agent should type: the `CTX_CMD` environment variable when set, else plain `ctx` when a file of that name is on `PATH`, else `node` with the absolute script path (`src/playbooks.mjs:25-31`). Nothing checks that the `ctx` on `PATH` is this tool. `ctx analyze` decides the command itself and passes it in: plain `ctx` when that is on `PATH`, otherwise a launcher it writes into the cache (`src/analyze.mjs:220-221`, with the launcher written by `writeShim` at `src/analyze.mjs:144-151`); it reaches the renderer at `src/analyze.mjs:264`.
6. **Headless use.** `ctx analyze` prefixes each playbook with a non-interactive preface (`src/analyze.mjs:257`) and judges a step by what is on disk afterwards, never by the agent's reply (`src/analyze.mjs:170-171`, `src/analyze.mjs:278-294`).

## Dependencies

- **Internal.** `src/playbooks.mjs` is the only reader of this directory (`src/playbooks.mjs:34-35`); it pulls values from the scan, signals, status, citations, knowledge-base and init modules (`src/playbooks.mjs:4-9`). The texts name sections and files defined in unit `templates` and commands defined in `src/cli.mjs`.
- **External.** None. There is no template library; the project declares no dependencies (`README.md:97`).
- **Environment.** `CTX_CMD` and `PATH`, read by `ctxCommand()` (`src/playbooks.mjs:26-27`).
- **On the agent's side.** A shell with the ctx CLI and git. Headless Claude runs may use only `ctx`, a fixed list of read-only git commands, `ls` and `wc`, one simple command per call (`src/analyze.mjs:21-28`). Every git command the build-phase texts name (`playbooks/map.md:33`, `playbooks/decisions.md:37`, `playbooks/decisions.md:60`) is on that list, and none of the build-phase texts asks for a pipe or a chain.

## Invariants and gotchas

**Contract with the renderer**

- Every `{{word}}` in a file must be a key of that playbook's `render` call, or printing fails with "has no value for" (`src/util.mjs:291`) and a `ctx analyze` run aborts at that step. Templates now behave the same way (`src/init.mjs:18`). Only `ctx` is passed to all nine, so `playbooks/_rules.md` may use no other variable (`playbooks/_rules.md:5`). Every placeholder in all nine files is supplied and no supplied value is unused (checked file by file against the calls at `src/playbooks.mjs:135-198`).
- `{{> rules}}` is matched as an exact string and replaced once (`src/playbooks.mjs:38`). Another spelling, a second use or another partial name is printed literally. There is no escape for a literal double brace, and no conditionals or loops: those two replacements are the whole syntax.
- The partial is read for every playbook, so deleting or renaming it breaks all nine (`src/playbooks.mjs:35-36`).
- Three variables carry their own line breaks, so where they sit is load-bearing: `adr_note` between the input list and the next heading (`playbooks/decisions.md:15`, `src/playbooks.mjs:185-187`), `not_read_note` likewise (`playbooks/map.md:15`, `src/playbooks.mjs:95-98`), `oversized_note` at the end of a list item (`playbooks/map.md:12`).
- Adding a playbook takes the file, a `PLAYBOOKS` entry and a branch in `renderPlaybook`: a registered name with no branch of its own falls through and prints the record playbook (`src/playbooks.mjs:198`). The test table (`test/cli.test.mjs:136-146`) and the lists in `README.md:179-180` and `skill/ctx/SKILL.md:23-27` are maintained by hand.

**Text that code and tests parse**

- The stub agent recognises a playbook by its H1, `# ctx playbook · <name>` (`test/stub-agent.mjs:20`), the unit by the words "document unit" (`test/stub-agent.mjs:21`, `playbooks/map.md:1`) and the target by "Write the module doc at" (`test/stub-agent.mjs:30`, `playbooks/map.md:3`). Tests also pin the "Ground rules" heading for every playbook but init (`test/cli.test.mjs:153`, `playbooks/_rules.md:1`) and one phrase per playbook (`test/cli.test.mjs:136-146`).
- `ctx analyze` calls a step done by outcomes these texts must keep producing: the module doc is no longer a stub, all eight topical docs are written, `open-questions.md` is no longer a stub, the brief is written and a sync happened (`src/analyze.mjs:170-171`, `src/analyze.mjs:278-294`). The decisions text delivers the third by telling the agent to remove the stub marker from that file (`playbooks/decisions.md:60`), and the synthesize text leaves it in place on purpose (`playbooks/synthesize.md:38`).
- map, synthesize, decisions and finalize are also run with nobody to answer (`src/analyze.mjs:18`) and, under headless Claude, with no sub-agent tool. None of the four asks the user anything, and the sub-agent review in finalize is conditional (`playbooks/finalize.md:23`). Keep it that way: wording that plans with, reports to or stops for the user belongs in init, feature, why and record only (`playbooks/init.md:41`, `playbooks/feature.md:17-19`, `playbooks/record.md:21`, `playbooks/why.md:13`).

**Vocabulary repeated from other units, with no test tying the copies together**

- Kinds (`playbooks/decisions.md:56`, `playbooks/record.md:18`), origins (`playbooks/decisions.md:41`), confidence levels (`playbooks/decisions.md:42-45`) and binding statuses (`playbooks/feature.md:19-20`) restate `src/kb.mjs:24-29`; `ctx decision new` rejects any other value (`src/decisions.mjs:8-12`).
- Section names restate the templates: "Decision clues", "Open questions" and "Coverage" (`playbooks/map.md:40-41`, `playbooks/decisions.md:11`, `templates/module.md:37-43`); the decision sections (`playbooks/record.md:20-26`, `templates/decision.md:19-38`); what the brief contains and how long it is (`playbooks/finalize.md:27`, `src/check.mjs:13-14`).
- The eight topical docs (`playbooks/synthesize.md:29-36`) and the phase order (`playbooks/init.md:17-39`) are repeated as constants in `src/analyze.mjs:15-16`.

**Behaviour that surprises**

- **Printing is not read-only.** init and refresh rescan, scaffold stubs and rewrite both generated indexes (`src/playbooks.mjs:127-130`; the indexes are written by `scaffold` through `writeIndexes` at `src/init.mjs:67`). map writes a stub when the doc is missing (`src/playbooks.mjs:150`).
- **Marker handling is narrow.** A doc counts as unwritten only when the stub marker stands alone on a line outside a code fence (`src/kb.mjs:43-51`), and a leftover guide comment is a line that starts with the guide opener, outside code fences (`src/check.mjs:122-124`). Quoting either mid-sentence is safe; this doc still names them `STUB_MARKER` and `GUIDE_MARKER` (`src/kb.mjs:7-8`) to keep it that way.
- **Rule 1 says less than the whole truth about the checker.** It says `ctx check` verifies that each cited file exists, that the line is inside it and, where the full history is available, that each commit is in the repository (`playbooks/_rules.md:5`; the code is `src/check.mjs:196-200`). What it leaves out: a bare file name with a line is checked only against files and extensions the repository has (`src/check.mjs:150-160`); a path with a slash but no line number is only a warning when missing (`src/check.mjs:161-163`); a cited string that is not a path or commit is not checked at all; citations inside code fences are skipped (`src/citations.mjs:55-64`). Whether a line says what the doc claims is not checked, and `playbooks/finalize.md:17` says so.
- **Rule 7 and `ctx sync`.** Rule 7 says to stay inside the knowledge base and run nothing with side effects, and names `ctx sync` as the exception that rewrites the managed block in `AGENTS.md` / `CLAUDE.md` (`playbooks/_rules.md:11`). Five playbooks have the agent run it (`playbooks/finalize.md:35`, `playbooks/refresh.md:22`, `playbooks/feature.md:38`, `playbooks/record.md:29`, `playbooks/why.md:12`); `ctx analyze` exempts exactly those files from its changed-outside warning (`src/analyze.mjs:157`, `src/analyze.mjs:298-299`).
- **Sync can refuse, and every playbook that runs it says what to do then.** `runSync` relocates moved citations, then refuses when the check has errors or when any citation points at code edited since the last sync, unless `--verified` or `--force` is given (`src/sync.mjs:144-149`). refresh and feature name `ctx relocate` and `--verified` (`playbooks/refresh.md:15`, `playbooks/refresh.md:22`, `playbooks/feature.md:31`, `playbooks/feature.md:38`); finalize, record and why name `ctx sync --verified` (`playbooks/finalize.md:35`, `playbooks/record.md:29`, `playbooks/why.md:12`). The CLI's refusal message names it too (`src/cli.mjs:223`). A new playbook that ends in a sync needs the same sentence.
- **Sync blesses everything.** `ctx sync` re-stamps every written doc against the current tree (`src/sync.mjs:157-165`), so a playbook that ends with it also clears staleness nobody acted on. It names only scoped, non-decision docs whose text did not change (`src/sync.mjs:163`, printed at `src/cli.mjs:231`). feature starts with `ctx status` (`playbooks/feature.md:10`); why and record do not.
- **Quote the free text.** The task, question or decision must arrive as one quoted argument, as the skill writes it (`skill/ctx/SKILL.md:25-27`). Arguments are joined with spaces (`src/playbooks.mjs:195`), but an unquoted word starting with two dashes is consumed as an option first, usually together with the word after it (`src/util.mjs:326-327`).
- **Rule 5 refers to a list that some playbooks do not print.** "A file the scan lists as secret" (`playbooks/_rules.md:9`) is shown by init and synthesize through the scan summary (`src/scan.mjs:651`) and by map (`src/playbooks.mjs:96`); decisions, finalize, refresh, feature, why and record carry the rule without the list.
- **`--concurrency` is unvalidated here.** `ctx analyze` rejects bad numbers (`src/analyze.mjs:180`), but `ctx playbook init` prints whatever string was given, such as a bare flag as `true` (`src/cli.mjs:349`, `src/playbooks.mjs:140`).

**Defects and inconsistencies in the current texts**

- `playbooks/decisions.md:56` says to leave `status: inferred`, then makes one stated exception: an ADR the repository already has is created `--status accepted`, as the import note printed at `src/playbooks.mjs:186` also says. That is consistent. The generic command at `playbooks/decisions.md:53` has no `--status` flag, so an agent must add it itself; `ctx decision new` accepts it (`src/decisions.mjs:17`, `src/cli.mjs:278`).

## Tests

All in unit `test`; none live here. Run them with `node --test test/cli.test.mjs` (the suite's pattern is in `package.json:20`). They were not run while writing this doc.

- `test/cli.test.mjs:132-166` renders all nine against a fixture repository and asserts a zero exit, one expected phrase each, no leftover double-brace token in the output (`test/cli.test.mjs:150`), a command name in each, the "Ground rules" heading in all but init, a decision-flavoured commit in map, the import note in decisions, and three error paths. The secret-file warning is asserted separately, in the init test (`test/cli.test.mjs:73`).
- `test/cli.test.mjs:168-177` covers how `{{ctx}}` resolves. `test/cli.test.mjs:179-196` covers on-demand scaffolding by init and the stubs refresh adds.
- `test/cli.test.mjs:198-300` drives `ctx analyze` end to end with `test/stub-agent.mjs`, which pattern-matches the title and two phrases and then writes canned docs. Nothing in the suite follows the instructions themselves.
- Not covered: the vocabulary lists against `src/kb.mjs`; whether each command the texts name exists; feature, why and record without an argument (`src/playbooks.mjs:196-198`); the more-than-220-files note (`src/playbooks.mjs:83`). The oversized-unit note (`src/playbooks.mjs:170`) is asserted at `test/scan.test.mjs:205-242`, and the already-written branch of map's `doc_state`, with its counts and its boundaries note (`src/playbooks.mjs:158-167`), at `test/citations.test.mjs:218-247`.

## Decision clues

- **Playbooks stay in the tool and are never copied into the analysed repository** (`src/playbooks.mjs:34`). Stated reason, in a code comment: "so every agent, in every repo, runs the current version" (`src/playbooks.mjs:2`). `README.md:199` adds that running a playbook "is the whole integration", which is why any agent with a shell works. The reason is stated.
- **A hand-written renderer of a few lines, with one partial and plain variables, instead of a template library** (`src/playbooks.mjs:33-39`). Probably the zero-dependency stance (`README.md:97`); not stated for the renderer itself. Medium.
- **Conditional sentences are built in JavaScript and passed in as variables** (`src/playbooks.mjs:170`, `src/playbooks.mjs:186`) rather than written in the markdown. Follows from the previous clue; the cost is instruction prose in two places. Inference.
- **The ground rules are spliced into every playbook**, including the three that mostly read (`playbooks/feature.md:29`, `playbooks/why.md:5`, `playbooks/record.md:7`), although `playbooks/_rules.md:3` scopes them to what is written into `.context/` and rule 9 talks about stubs and guide comments that why and feature seldom meet. No comment says why the partial is spliced into all of them; the effect is one consistent bar for every write into the knowledge base.
- **Two orchestrators for the same four phases**: prose for an interactive agent (`playbooks/init.md:13-39`) and code for headless runs (`src/analyze.mjs:277-294`). Both now default to three parallel units (`src/playbooks.mjs:140`, `src/analyze.mjs:180`). `README.md:112-126` presents them as alternatives for the user.
- **Rule 8 restricts frontmatter to key-value lines and inline arrays** (`playbooks/_rules.md:12`) while the parser also reads block lists, folded scalars and continuation lines (`src/util.mjs:205`, `src/util.mjs:249`). Likely a deliberately conservative instruction; not stated.
- **synthesize softens rule 1 for topical docs**: a claim may be "traceable to a module doc that cites it" instead of cited directly (`playbooks/synthesize.md:42`), while rule 1, printed above it in the same playbook, asks for a citation on every non-obvious claim (`playbooks/_rules.md:5`). Reads as a deliberate relaxation; not stated.
- **Refresh splits after-the-fact decisions by who states the reason**: a reason stated by the user or in a citable commit message goes through the record playbook as `accepted`; a reason inferred from the diff becomes an ordinary inferred record (`playbooks/refresh.md:19`). The split is explicit in the text; the code does not enforce it.
- **No git history existed for this unit** when this doc was written: the repository had no commits, so nothing above can be dated or attributed, and every stated reason rests on a code comment or `README.md`.

## Open questions

- Rule 6 sends unknowns found during mapping to the module doc's own section (`playbooks/_rules.md:10`) and the decisions phase carries them over (`playbooks/decisions.md:60`); is that routing of unknowns from parallel map agents meant to be the only one, given that synthesize also writes to `.context/open-questions.md` (`playbooks/synthesize.md:38`)?

## Coverage

Read all 10 files in full. Outside the unit, read in full: `src/playbooks.mjs`, `src/analyze.mjs`, `src/sync.mjs` (lines 60-175), `src/check.mjs` (lines 95-266), `src/cli.mjs` (the check, sync, relocate, decision and playbook paths), `src/util.mjs` (argument parsing and template filling), `test/stub-agent.mjs`, `skill/ctx/SKILL.md`, and the relevant parts of `README.md`, `src/kb.mjs`, `src/decisions.mjs`, `src/init.mjs`, `src/status.mjs`, `src/bridge.mjs`, `src/citations.mjs`, `src/setup.mjs`, `test/cli.test.mjs` and the templates for module, decision, open-questions and the brief. Not read: the bodies of `src/scan.mjs` and `src/signals.mjs` beyond the entry points cited.

Not run: the test suite, and `ctx playbook init` or `ctx playbook refresh` (they write). Every claim above rests on reading, none on execution. Citations into `src/` are not tracked by this doc's `covers`, so `ctx status` will not flag it when only the renderer changes.
