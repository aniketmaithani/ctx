<!-- ctx:begin -->
<!-- Managed by `ctx sync`. Edit .context/BRIEF.md, not this block. -->
## Project memory

This repository keeps a maintained knowledge base in `.context/` — what the project does, how it is built, and why. Use it instead of re-exploring the codebase.

- **Orient**: the brief below is the always-loaded summary. `.context/INDEX.md` maps every other doc; open only what the task needs.
- **Before changing code**: read the module doc for that area and the decisions that govern it — `ctx about <path>` lists both.
- **Decisions** (`.context/decisions/`): `confirmed` and `accepted` records are binding — do not contradict them without the user's agreement. `inferred` records are evidence-based hypotheses about choices nobody documented: weigh their stated confidence, treat them as cautions, and say so when a change conflicts with one.
- **Trust but verify**: memory can trail the code. `ctx status` shows what is stale. When a doc and the code disagree, the code wins and the doc gets fixed.
- **Keep it current**: when you change behavior or structure, or make a design choice, run `ctx relocate` (it re-points the citations your edits moved), update the affected docs, record the decision (`ctx playbook record`), then run `ctx sync`.

If the `ctx` command is unavailable, the knowledge base is plain markdown: read and edit it directly.

`ctx` is a command-line tool that gives a code repository a maintained memory in `.context/`: docs, decision records and a brief that every agent session loads. It does the deterministic work (scan, scaffold, check, stamp, track) and prints playbooks; a coding agent does the reading and the writing. Version 0.1.0: new, unreleased, used for real three times; a measured run on Express is in `examples/express/`. This repository documents itself with it.

### Stack

- Node 18 or later, ES modules (`.mjs`), **no dependencies** (D-0001)
- No build step, no linter, no type checker; CI runs the tests on Ubuntu and macOS, Node 18 to 24
- Tests: `node:test`, 110 tests in `test/`, with a fixture git repository and a stub agent
- Optional at run time: `git` (for history), `claude` or `codex` (for `ctx analyze` only)
- macOS and Linux; the launchers are `sh` scripts. MIT license

### Commands

- Run from the checkout: `node bin/ctx.mjs <command>`; `node bin/ctx.mjs help` lists everything
- All tests: `npm test` (about 20 seconds)
- One file, with each test listed: `node test/kb.test.mjs`
- Tests matching a name: `node --test-name-pattern="<words>" test/kb.test.mjs`
- Try a change on scratch data: `node bin/ctx.mjs --root <copy of a repo> init`
- Install or refresh the launcher and the `/ctx` skill: `node bin/ctx.mjs setup`
- After changing code here: `ctx relocate`, fix the docs it lists, `ctx check`, `ctx sync`

### Map

| Path | What lives there | Doc |
|---|---|---|
| `bin/`, `README.md`, `package.json`, `skill/` | Entry script, public description, the skill template | `modules/_root.md` |
| `src/` | All behaviour, in 16 modules | `modules/src.md` |
| `playbooks/` | The nine instruction texts agents follow, and their shared rules | `modules/playbooks.md` |
| `templates/` | The skeleton of every doc that `ctx init` scaffolds | `modules/templates.md` |
| `test/` | Seven test files, the fixture builder, the stub agent | `modules/test.md` |

### How it fits together

`bin/ctx.mjs` checks the Node version and loads `src/cli.mjs`, which finds the repository root and dispatches (`src/cli.mjs:305`). Every command reads the target repository through one pass in `src/files.mjs`, which classifies before it reads and never opens secrets, and reads the knowledge base through `src/kb.mjs`. `scan.mjs` and `signals.mjs` produce the inventory, the units and the decision clues. `init.mjs` scaffolds stubs from `templates/`; `playbooks.mjs` fills the texts in `playbooks/` with those facts; an agent writes the docs. `check.mjs` validates them, `citations.mjs` fingerprints every cited line, `sync.mjs` stamps digests into `state.json` and rewrites the block in `AGENTS.md`, and `status.mjs` compares all of it with the working tree. `analyze.mjs` runs the same playbooks through the `claude` or `codex` CLI, one session per step.

### Rules

1. **No dependencies, and nothing newer than Node 18.12**: no `fs.globSync`, recursive `readdirSync`, `Object.groupBy`, `toSorted` or `import.meta.dirname`. (D-0001)
2. **No model calls and no instruction prose in `src/`.** Text for agents goes in `playbooks/` and `templates/`; `src/` supplies facts and judges results. (D-0002)
3. **Never open a file from a raw listing.** Repository files go through `indexFiles`, which classifies before it reads; a file named like a secret is never read. (D-0008)
4. **Never overwrite a doc that exists**, and write nothing outside `.context/` and the managed block (`src/init.mjs:61`, D-0009).
5. **`ctx sync` keeps refusing** a knowledge base that fails check, or whose cited code changed and was not re-read. Add no path around it. (D-0005, D-0007)
6. **Never renumber a citation inside a sentence that was edited after its fingerprint was taken.** (D-0007)
7. **A written module doc keeps its unit id**, whatever the partition would now propose. (D-0010)
8. **Past 30 units, the synthesis reads area docs, not every module doc.** A change to what later steps need from module docs must reach `templates/area.md` and `playbooks/area.md` too. (D-0012)
9. **A user's mistake is a `CtxError` whose message says what to do.** Commands return an exit code; they do not call `process.exit()`. (`conventions.md`)
10. **A change of behaviour comes with a test named as a sentence**, and with the README, `HELP`, the skill's table and the affected playbook updated together: they are kept in step by hand. (`conventions.md`)
11. **Paths are repository-relative with forward slashes**, in every data structure and every file. (`conventions.md`)

All twelve decisions are `accepted` on the word of the agent that built the tool. The maintainer has not reviewed them (`open-questions.md`, Q-003).

### Watch out

- **Large repositories have been analysed end to end once**: Django without tests and docs, 169 sessions, 2 h 34 min, $42.72. The estimate in `ctx analyze --dry-run` is calibrated on that run and on Express; past ~4M tokens of source it is an extrapolation.

- **Printing a playbook can write.** `init` and `refresh` rescan and scaffold; `map` creates a stub, and re-points moved citations in a doc that is being revised (`src/playbooks.mjs:173`).
- **A refused sync has already rewritten the numbers of moved citations** (`src/sync.mjs:151`).
- **Run `ctx relocate` before correcting a line number by hand**, not after.
- **The stub marker counts only on a line of its own.** A doc about `ctx` may mention it in running text only (`src/kb.mjs:43`).
- **`src/` is one unit although it is over the budget**, because its doc is written. Its playbook says "larger than one sitting".
- **A scan of this repository reports env names, skipped tests and lint suppressions that are not real.** They come from the test fixture, and from detector patterns that match their own source (`src/files.mjs:181`).
- **The installed launcher and skill point at this folder by absolute path.** After moving it, or editing `skill/ctx/SKILL.md`, run `setup` again.
- **Lists kept in step by hand**: `TOPICS`, `SYNTH_DOCS` and the stub agent's copy; the command surface, in four places (`modules/_root.md`).

### Go deeper
- Map of every doc: `.context/INDEX.md`
- Why things are the way they are: `.context/decisions/README.md`
- For a specific file or directory: `ctx about <path>`
<!-- ctx:end -->
