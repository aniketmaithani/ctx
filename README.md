# ctx — project memory for codebases

[![test](https://github.com/aniketmaithani/ctx/actions/workflows/test.yml/badge.svg)](https://github.com/aniketmaithani/ctx/actions/workflows/test.yml)

Point it at any repository. It works out what the project does, how it is built and **why it is built that way**, and
keeps that as a maintained knowledge base inside the repo, so that Claude Code, Codex and every other agent start each
session already knowing the project instead of rediscovering it.

```
cd any-repo
ctx init          # scan the repo, mine its history, scaffold .context/
/ctx init         # in Claude Code: the agent reads everything and writes the memory
                  # (Codex: "use the ctx skill to init this repo" — or, unattended: ctx analyze)
```

What you get in `.context/`:

| | |
|---|---|
| `BRIEF.md` | One page: what this is, the stack, exact commands, the map, the rules, the gotchas. Loaded into every agent session through `AGENTS.md` / `CLAUDE.md`. |
| `overview.md` `architecture.md` `features.md` `conventions.md` `operations.md` `harness.md` `glossary.md` `risks.md` | The documentation nobody wrote, each claim cited to `file:line`. |
| `modules/…` | One doc per area of the code: responsibilities, flows, invariants, gotchas. |
| `decisions/D-0001-….md` | Decision records: what was decided, the ranked hypotheses for *why*, the evidence, the alternatives, what it obliges new code to do. |
| `open-questions.md` | What the code cannot answer, phrased so a maintainer can settle it in a sentence. |
| `journal.md` | A dated log of what each session changed in the memory. |
| `INDEX.md`, `decisions/README.md` | Generated maps of all of the above. |
| `config.json`, `state.json`, `anchors.json` | Settings, and what `ctx sync` recorded: a content digest per doc and a fingerprint per cited line. Commit them with the docs. (`.cache/` beside them is derived data and ignores itself.) |

## How is this different from `/init` or a hand-written `CLAUDE.md`?

`/init` writes one file, once, and nothing tells you when it stops being true. A hand-written `CLAUDE.md` is better,
until the code moves on without it. `ctx` differs in four ways:

- **It knows when it is stale.** Every claim cites a `file:line`, every cited line is fingerprinted, and `ctx status`
  names the docs whose code changed. `ctx sync` refuses to mark the memory current until changed citations are re-read.
- **It records why, not only what.** Decisions are reconstructed from commits, dependency swaps, reverts and comments,
  each with its evidence and a confidence level, and stay `inferred` until a person confirms them.
- **It scales past one file.** One always-loaded page (`BRIEF.md`), and behind it a doc per module and per topic that an
  agent opens only when the task needs it.
- **It is agent-neutral.** Plain markdown plus a block in `AGENTS.md`: Claude Code, Codex and anything else that reads
  files can use it, and `ctx` itself never calls a model.

The cost is real but small: a first analysis of Express took 11.5 minutes and about $3. See
[What it costs](#what-it-costs) and the [unedited output](examples/express/).

`ctx` was built with Claude Code, and documents itself: this repository's own [`.context/`](.context/) was produced with
it.

## The "why" problem

In a repository without design docs, the reasons behind decisions are gone; what remains are clues. `ctx` treats
them as clues:

- It mines them deterministically: commits whose messages explain a change, reverts, the dependency timeline (a library
  removed in the same commit that added another is a replacement), directories that appeared and disappeared, comments
  where authors explain or apologise, overlapping libraries, pinned versions, parallel `v1`/`v2` trees, skipped tests,
  things conspicuously absent.
- An agent then reconstructs each decision as a record with **ranked hypotheses** for the why, the evidence for and
  against each, and an explicit **confidence** — `high` only when a commit message, comment or document actually states
  the reason. "It is the framework default" and "unknown — ask the maintainer" are valid answers.
- Every record has a **status**. `inferred` is a hypothesis. When you confirm or correct one
  (`ctx decision confirm D-0007 --note "…"`), it becomes `confirmed` and binding. Decisions made from now on are recorded
  as `accepted`, with their real reasons, at the moment they are made.

Agents are told how much weight each status carries: binding records are not to be contradicted without your say-so;
inferred ones are cautions to weigh and mention.

## Why you can trust it more than a generated wiki

- **Citations are checked.** `ctx check` verifies that every cited `path:line` names a file that exists and a line
  inside it, that every cited commit is a real commit in this repository, and that every link between docs resolves.
  Any of those failing is an error, and `ctx sync` refuses to stamp a knowledge base with errors. A decision that
  claims `confidence: high` without citing anything is an error too. (A path mentioned without a line number only
  gets a warning when it is missing, and commits cannot be checked in a shallow clone or a repository without
  history.)
- **Citations survive edits.** A line number goes wrong the moment someone edits the file above it, and nothing looks
  broken. So `ctx sync` fingerprints every cited line. When the code only moved, `ctx relocate` (and `sync` itself)
  rewrites the numbers. When the cited code was edited, the citation is flagged, and `sync` refuses to stamp until
  someone has re-read it and says so: `ctx relocate --verified <doc>` for one doc, `ctx sync --verified` for all.
- **Staleness is tracked by content.** Each doc declares the paths it covers; `ctx status` shows which docs trail the
  code, which files changed under them, which decisions govern code that has since moved, and what is not documented
  at all. A `ctx playbook refresh` updates exactly those.
- **Secrets are kept out.** Files that look like secrets (`.env`, keys, `tfvars`, credentials…) are listed by path;
  `ctx` itself never reads them, and only environment variable *names* are extracted. Agents are told never to open
  them. In headless runs with Claude Code each of those paths is denied by a permission rule, which its Read, Grep
  and Glob tools all honour (the first 500 paths; the plan says so when there are more), and the shell is limited to
  `ctx`, read-only git, `ls` and `wc`.
  `ctx check` fails if something that looks like a credential shows up in the docs.

What it cannot do: tell whether a cited line really says what the doc claims. The `finalize` playbook has the agent
re-read a sample of its own claims against the code, and a second agent where one is available; the rest is your
review of the decisions. And the secret rules are a guardrail, not a sandbox: a secret that was committed is still
reachable through `git show`, and agents other than Claude Code get the instruction without the enforcement.

## Install

Requires Node 18+ on macOS or Linux. No dependencies. It works without git, but then there is no history to mine and
every "why" rests on the code alone.

```
git clone <this repository> && cd context
node bin/ctx.mjs setup
```

`setup` installs the `/ctx` skill for whichever of Claude Code (`~/.claude/skills/ctx`) and Codex
(`~/.codex/skills/ctx`) you have, and a `ctx` launcher in `~/.local/bin` if that directory exists and no other `ctx`
is already on your PATH. It prints what it did. Both files are marked as its own, and `ctx setup --uninstall` deletes
those two files, along with the skill folder it made if nothing else has been put in it. The launcher and the skill
point at this folder, so keep it where it is (or run `setup` again after moving it). `npm link` works too if you
prefer.

## Use

**1. Initialise** — in the repository you want to understand:

```
ctx init
```

Takes seconds. It prints what it found (size, stack, history, decision signals) and scaffolds `.context/` as stubs.
Nothing has been analysed yet; no agent has run.

**2. Build the memory** — pick one:

- *Inside an agent session*: in Claude Code type `/ctx init`; in Codex or any other agent say "run
  `ctx playbook init` and follow it". The agent maps each
  unit — in parallel subagents where it can — then writes the topical docs, reconstructs the decisions, verifies its
  own claims, writes the brief and syncs.
- *From a terminal, unattended*: `ctx analyze` runs the same phases as separate headless agent sessions
  (`--agent claude` by default, `--agent codex`, or `--agent-cmd "<anything that reads a prompt on stdin>"`).
  It shows the plan and asks before starting; `--dry-run` shows the plan and writes nothing. If it is interrupted,
  run it again: finished work is skipped. Mapping is most of the reading and the least demanding part, so
  `--map-model <a smaller model>` runs just that phase more cheaply. On a large repository, `--dry-run` also tells
  you what the run will take before you commit to it.

**3. Read the result, and correct it.** Start with `.context/BRIEF.md` and `.context/decisions/README.md`. Answer what
you can in `open-questions.md`; confirm or reject inferred decisions. Each correction makes every later session better.

**4. Build with it.**

```
/ctx feature add CSV export to the orders page
```

The agent loads the brief, looks up the module docs and decisions that govern the files it will touch
(`ctx about <path>`), plans against them, implements — and then updates the docs and records the decisions it made,
so the memory stays current. `/ctx why <question>` answers from the records, or investigates and records the answer.
`/ctx refresh` brings the memory back in line after changes made without it: it re-points the citations that moved,
re-reads the ones whose code changed, and rewrites only the docs that went stale.

## How agents pick it up

- `ctx sync` maintains a marked block in **`AGENTS.md`** containing the brief and a five-line protocol. Codex, Cursor,
  Copilot, Gemini CLI and others read that file. Claude Code 2.1.277 or later reads it too, as long as the repository
  has neither a `CLAUDE.md` nor a `CLAUDE.local.md`.
- If the repository has a `CLAUDE.md` at its root, that file gets a block as well (unless it already imports
  `AGENTS.md`): the same protocol, and a one-line import of `.context/BRIEF.md` in place of the copy. (A personal
  `CLAUDE.local.md` without a `CLAUDE.md` gets the import for the same reason.) On an older Claude Code with no
  `CLAUDE.md`, set `"claude_md": true` under `bridges` in `.context/config.json` and `ctx sync` creates one.
- Nothing else in those files is touched. `ctx bridge --remove` takes the blocks out again.
- `ctx init --local` keeps everything out of version control for your clone only (`.git/info/exclude`,
  `CLAUDE.local.md`) — for repositories where you cannot commit a `.context/` directory.

Optional: have Claude Code tell the agent at the start of every session how fresh the memory is. Add to
`~/.claude/settings.json`:

```json
{ "hooks": { "SessionStart": [ { "hooks": [ { "type": "command", "command": "ctx status --hook" } ] } ] } }
```

It prints nothing in repositories that have no `.context/`.

## Commands

```
ctx setup                     install the skill and the launcher          [--uninstall]
ctx init                      scan + scaffold .context/                   [--local] [--no-bridge] [--unit-tokens n]
ctx analyze                   headless end-to-end run                     [--agent] [--model] [--map-model]
                                                                          [--dry-run] [--yes] …
ctx playbook <name> [args]    print instructions for an agent: init, map <unit>, area <area>, synthesize,
                              decisions, finalize, refresh, feature "<task>", why "<question>", record "<decision>"
ctx status                    fresh / stale / unwritten / undocumented    [--json] [--hook]
ctx about <path>…             module docs and decisions governing those paths
ctx decision list | new "<title>" | confirm <id> | reject <id> | set <id> <status>
ctx check                     validate structure, citations, links, secrets
ctx relocate                  re-point citations whose code moved; list the ones whose code changed
                                                                          [--verified <doc>…]
ctx sync                      relocate, check, stamp freshness, fingerprint citations, regenerate indexes,
                              update AGENTS.md / CLAUDE.md                [--verified] [--force]
ctx scan                      the inventory alone                         [--json]
ctx bridge                    rewrite or remove the AGENTS.md / CLAUDE.md block
```

`ctx help` lists every option.

## Design

The CLI owns everything deterministic — inventory, history mining, staleness, validation, indexes — and all the
prompts. Agents do the reading and the reasoning by following **playbooks** the CLI prints, rendered with the facts of
the repository in front of them. "Run `ctx playbook X` and follow it" is the whole integration, which is why it works
with any agent that can run a shell command, and why there is no API key, server or database: the knowledge base is
markdown in your repository, reviewed and versioned like code.

Repositories are partitioned into units sized to be read in one sitting (default about 40,000 tokens, see
`unit_tokens` in `.context/config.json`); small sibling directories share a unit. A `.contextignore` file excludes
paths from analysis, with gitignore-style patterns: `*`, `**`, `?`, a trailing `/`, a leading `/` to anchor at the
root, `!` to re-include.

Past 30 units there are too many module docs for one session to read, so they are grouped into **areas** by path, at
most 25 module docs each (`areas.after` and `areas.size` in `config.json`). An extra step writes one area doc per
area, carrying up its modules' decision clues and open questions, and the synthesis and the decisions step read the
area docs instead of every module doc.

## What it costs

`ctx` itself never calls a model; the cost is the agent sessions it starts. Two measured runs, both with
`ctx analyze --model claude-sonnet-5-5 --map-model claude-haiku-5-5`, at API list prices:

| Repository | Source read | Sessions | Time | Cost |
|---|---|---|---|---|
| [Express](examples/express/) | 216 files, ~182k tokens | 11 | 11.5 minutes | **$2.95** |
| Django, without `tests/` and `docs/` | ~3.9M tokens, 149 units in 17 areas | 169 | 2 h 34 min | **$42.72** |

All 169 Django sessions produced their docs on the first attempt, `ctx check` found no errors, and nothing outside
`.context/` was touched. The Express output is in [`examples/express/`](examples/express/), unedited.

Cost grows with the size of the code: mapping reads every file once, and the later steps read the docs. `ctx init`
prints the size before anything runs. `ctx analyze --dry-run --model <m> --map-model <m>` prints the plan with an
estimate of the time and, for Claude models it knows, the cost, calibrated on those two runs and given as a range
(half to twice the figure). For all of Django (~8.9M tokens, tests and docs included) it estimates about 5.3 hours and
$44–$176. `--budget <usd>` caps each session. Keeping the memory current afterwards is cheaper: a refresh re-reads only the docs whose code changed.

## Limits

- macOS and Linux only.
- `ctx init --local` keeps the memory out of version control, which also keeps it out of `AGENTS.md`: Claude Code
  loads it through `CLAUDE.local.md`, other agents have to be pointed at `.context/BRIEF.md` by hand.
- `ctx setup` records where this folder is. If you move it, run `node bin/ctx.mjs setup` again from the new place.
- A cited file that is renamed shows up as "file not found" in `ctx check`; renames are not followed.
- An agent's first pass reads the whole repository: about $3 for Express, $43 for most of Django (see
  [What it costs](#what-it-costs)). The largest run so far is that Django one; beyond ~4M tokens of source the
  estimate is an extrapolation.

## Development

```
npm test          # node --test, no dependencies; includes an end-to-end run of `analyze` against a stub agent
```

## License

MIT — see [LICENSE](LICENSE).
