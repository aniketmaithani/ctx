---
title: Risks and debt
summary: What can hurt someone changing or relying on ctx: a memory that can be wrong while every check passes, citation heuristics with sharp edges, lists kept in step by hand, guardrails that are not a sandbox, and a tool with no real-world mileage yet
type: topic
---
# Risks and debt

Severity is by likely damage to someone who uses or changes the tool.

## Fragile areas

- **The memory can be wrong and look healthy.** *High.* `ctx check` proves that a cited line exists, and the fingerprints prove that it has not changed since someone cited it. Nothing proves that the line says what the doc claims (`src/check.mjs:2`). A wrong sentence is then loaded into every later session through the brief. The defences are the sample re-read in the `finalize` playbook and a person reviewing the decisions; both can be skipped.
- **Citation tracking rests on heuristics.** *Medium.* A cited line is found again by the hash of its text and of its neighbours (`src/citations.mjs:127`). A line that says little, such as a closing brace, is followed only through its neighbours (`src/citations.mjs:115`); when those change too it is reported as changed, which costs a re-read but is safe. The unsafe direction was found on 2026-12-20: a hand-corrected number that coincided with an old record was about to be "moved" onto the wrong line. The sentence fingerprint closes that case (D-0007), but records written before it carry no such protection until a relocate or a sync rewrites them (`src/citations.mjs:171`).
- **Lists kept in step by hand.** *Medium.* The command surface is described in the README, the help text, the skill's table and the playbook registry; the topical docs in `TOPICS` (`src/kb.mjs:11`), `SYNTH_DOCS` (`src/analyze.mjs:16`) and the stub agent's own copy; the rule about which statuses bind in four places. Tests cover part of the first list only. `modules/_root.md` and `modules/src.md` name every copy.
- **Prose that lives in code.** *Low.* The playbooks are text, but every conditional sentence an agent reads is built in `src/playbooks.mjs` (`src/playbooks.mjs:176`). A change of wording has to be made in both places.
- **Locks are judged by age.** *Low.* A lock directory older than ten seconds counts as abandoned and is claimed by renaming it (`src/kb.mjs:57`). A holder that is alive but slower than that loses the lock, and two waiters that claim the same abandoned lock within the same instant can both proceed. The critical sections take milliseconds.
- **Large repositories have been run end to end once.** *Medium.* Django without `tests/` and `docs/` (3.9M tokens of source, 149 units, 17 areas; the area step is `src/scan.mjs:533`) took 2 h 34 min and $42.72 with Sonnet and Haiku. Every session produced its docs on the first attempt, `ctx check` found no errors, and three claims of the brief checked against the code held. One run on one repository: a codebase with a different shape, or one past ~4M tokens, is still untried.
- **The cost estimate goes stale.** *Low.* It is calibrated on two measured runs (Express and Django, within 6% of each on cost), with API list prices of 2026-12-20 written into the code (`src/analyze.mjs:177`). Prices and models change; the range it prints (half to twice the figure) is a guide, not a quote.
- **The stub test is line-based.** *Low.* A doc counts as unwritten while the stub marker stands alone on a line outside a code fence (`src/kb.mjs:43`). Docs about `ctx` itself have to mention the marker in running text only.

## Technical debt

- **Every command reads the whole tree.** *Medium for large repositories.* There is no incremental index: `status`, `check`, `about` and `sync` each enumerate, read and hash every readable file (`src/files.mjs:296`). On a clone of Express (216 files) that is a fraction of a second; on Django (7,109 files, 35,209 commits) `status` takes about a second, `check` about seven and `init` about 25, most of that mining history.
- **The scan cache misses an edit that keeps a file's size.** *Low.* It is keyed on paths and byte sizes (`src/scan.mjs:656`), so line counts in a playbook can lag such an edit.
- **Renamed files are not followed.** *Low.* A citation into a renamed file becomes "file not found" in `ctx check` and has to be fixed by hand.
- **The detectors match their own source.** *Low, and confusing here.* The patterns for skipped tests and lint suppressions contain the strings they look for (`src/files.mjs:181`, `src/files.mjs:174`), so a scan of this repository reports skipped tests and suppressions in `src/files.mjs` that do not exist.
- **The dependency timeline reads manifests line by line.** *Low.* A manifest that keeps all its dependencies on one line yields no events (`src/signals.mjs:68`).
- **`.contextignore` is a subset of gitignore.** *Low.* No character classes; see `modules/src.md`.
- **With and without git the set of files differs.** *Low.* Tracked files under `build`, `out` or `target` are read as source in a git repository and never seen without one (`src/files.mjs:12`).

## Security and data-safety observations

- **The secret rules are a guardrail, not a sandbox.** *High if misread as one.* Files are recognised as secrets by name only (`src/files.mjs:73`). A secret that was committed is still reachable through `git show`. Deny rules exist for Claude Code only, for the first 500 paths, and not for a path that contains a parenthesis (`src/analyze.mjs:61`). Codex and `--agent-cmd` agents are held by instruction alone. The last line of defence is the scan of the written docs for credential-shaped strings (`src/check.mjs:17`).
- **A headless agent can edit source files.** *Medium.* With Claude Code the agent has `Write` and `Edit` without path limits; with `--agent-cmd` it has whatever the command has. `ctx analyze` compares hashes afterwards and prints a warning, and the exit code stays 0 (`src/analyze.mjs:153`). Run it on a clean working tree, so that `git diff` shows anything it did.
- **The knowledge base is committed and loaded into agents.** *Medium.* Whatever an agent wrote into `.context/` reaches every later session as trusted context, and anyone with write access to those files can steer agents through them. Review `.context/` changes like code.
- **"`ctx` is on `PATH`" is taken on trust.** *Low.* Playbooks tell agents to run `ctx`; nothing checks that the command of that name is this tool (`src/playbooks.mjs:26`). Agents started by `ctx analyze` get a private launcher first on their `PATH`.

## Testing gaps

- **No test involves a real agent.** The stub agent proves the driver, not the instructions. The playbooks have been followed by a real agent three times: a full `ctx analyze` on an eight-file test repository, another on Express (`examples/express/`), and the revision of this repository's five module docs.
- **The Codex path has never been run.** Its command line is asserted in a unit test; no Codex session was ever started by `ctx analyze`.
- **Not covered**: manifest formats other than npm and pip requirements, dependency history for anything but npm, the `_root-NN` and `_rest-NN` part names, a synced commit that is missing from the clone. `modules/test.md` has the full list.
- **Two platforms, and only the tests on one of them.** Everything was built and run on macOS. On Linux the test suite passes in CI; the tool has not been used there for real. Windows is not supported.

## Operational risks

- **Little mileage.** *High.* New, never released, used for real three times. The cost of a first analysis has been measured twice with Sonnet and Haiku: Express, 216 files, about $3 (`examples/express/README.md`), and most of Django, $43 (`README.md`). Anything larger than that is an extrapolation.
- **Nobody has reviewed the decisions.** Every record in `decisions/` is `accepted` on the word of the agent that built the tool. They bind later agents all the same.
- **CI runs the tests, nothing more.** No lint, no release automation, and nothing exercises `ctx analyze` with a real agent.
- **The installation points at one folder.** The launcher and the installed skill hold this checkout's absolute path; moving or deleting the folder breaks `ctx` everywhere until `setup` is run again (`src/setup.mjs:9`).
- **It depends on the behaviour of other people's CLIs.** The flags passed to `claude` and `codex`, the way Claude Code applies a Read deny rule to Grep and Glob, and its reading of `AGENTS.md` were each checked against one version, Claude Code 2.1.353, and can change.
