---
title: Open questions
summary: What only the maintainer can settle (license, distribution, review of the decisions, platforms, a few behaviours) and what the agent that built the tool could answer first-hand
type: topic
---
# Open questions

"The maintainer" below is whoever owns this repository. Questions raised while mapping are also in the "Open questions" section of each module doc.

## Unanswered

- [ ] **Q-002** (project) Is ctx meant to stay clone-and-`setup`, or to be published to npm, and under which name? The package is private and named `ctx` (`package.json:2`); the implementing agent renamed it from `context` on 2026-12-20 so that the knowledge base is titled after the command. — _Why it matters:_ the launcher and the installed skill hold the checkout's absolute path (`src/setup.mjs:14`). Publishing needs a `files` list, a name that is free on the registry, and a look at everything that is loaded relative to the checkout. _Likely knows:_ the maintainer. _Related:_ D-0001.
- [ ] **Q-003** (decisions) Do the eleven decision records stand? Each is `accepted` on the word of the agent that built the tool, and says so in its own source note. — _Why it matters:_ accepted records bind every later agent (`src/kb.mjs:26`). For one that is wrong: `ctx decision reject <id> --note "..."`, and say what should replace it. _Likely knows:_ the maintainer. _Related:_ D-0001 to D-0011.
- [ ] **Q-004** (platform) Is Windows needed? Both launchers are `sh` scripts (`src/setup.mjs:79`, `src/analyze.mjs:144`), and "is `ctx` on `PATH`" looks for a file named exactly `ctx` (`src/playbooks.mjs:28`). — _Why it matters:_ supporting it means a second launcher format and a pass over path handling; the README says macOS and Linux only. _Likely knows:_ the maintainer.
- [ ] **Q-006** (analyze) When a headless agent edited files outside `.context/`, should `ctx analyze` fail, or only warn as it does now (`src/analyze.mjs:371`)? — _Why it matters:_ a script that wraps `ctx analyze` cannot tell from the exit code that source files were touched. _Likely knows:_ the maintainer. _Related:_ D-0011.
- [ ] **Q-007** (analyze) Which is the oldest Claude Code that ctx should support? One flag is passed only from 2.1.259 on (`src/analyze.mjs:56`); where that number came from is not recorded. Claude Code's own reading of `AGENTS.md` is documented from 2.1.277. Everything was run with 2.1.353 only. — _Why it matters:_ on an older version the brief may not be loaded, and nothing `ctx sync` prints says so. _Likely knows:_ the maintainer. _Related:_ D-0009, D-0011.
- [ ] **Q-008** (files) Should tracked files under `build`, `out` and `target` be read as source? In a git repository they are; without git those directories are never entered (`src/files.mjs:12`, `src/files.mjs:20`). — _Why it matters:_ making the two agree changes which files existing knowledge bases hash, so it needs a decision and not a quiet fix. _Likely knows:_ the maintainer.
- [ ] **Q-009** (templates) When a template changes, should stubs that were already scaffolded pick the change up? The scaffold never rewrites a file that exists (`src/init.mjs:61`), so unwritten stubs in existing knowledge bases keep the old sections. — _Why it matters:_ whether a template edit needs a migration step, or a note to delete the stub and scaffold again. _Likely knows:_ the maintainer.


## Answered

- [x] **Q-018** (analyze) Should one real analysis of a large repository be run before ctx claims to handle them? The area step (D-0012) has run only against the stub agent. Django without `tests/` and `docs/` is estimated at about 2 hours and $18–$71 with Sonnet and Haiku. — _Why it matters:_ whether area docs are good enough to synthesize from is the one thing the tests cannot show, and the README says large repositories are untested. _Likely knows:_ the maintainer, who pays for the run. _Related:_ D-0012.
  Answer (maintainer, 2026-12-20): yes. Run on Django without `tests/` and `docs/`: 169 sessions, all on the first attempt, 2 h 34 min, $42.72 at list prices, no check errors. The area docs were good enough to write the brief from; agents shortened module doc paths in them, which the area playbook now forbids.
- [x] **Q-001** (project) Which license applies?
  Answer (maintainer, 2026-12-20): MIT. See `LICENSE`; `package.json` says so too.
- [x] **Q-005** (testing) Should the suite run in CI, and on Linux?
  Answer (maintainer, 2026-12-20): yes. GitHub Actions runs `npm test` on Ubuntu and macOS with Node 18, 20, 22 and 24 (`.github/workflows/test.yml`). The first run passed everywhere.

The answers below come from the agent that built the tool, from first-hand knowledge of why it wrote the code that way. None of them has been confirmed by the maintainer.

- [x] **Q-010** (root) Why is the Node floor 18, and should the entry script refuse to start on anything older?
  Answer (implementing agent, 2026-12-20): the machine it was built on had Node 18.12.1 as its default, and agents call `ctx` under whatever Node a project's shell provides; see D-0001. The entry script now refuses an older Node (`bin/ctx.mjs:4`).
- [x] **Q-011** (root) Is `setup`'s conditional behaviour intended: the skill only for agents whose home directory exists, the launcher only into an existing `~/.local/bin`?
  Answer (implementing agent, 2026-12-20): yes. It should not create `~/.codex` for someone who does not use Codex, create a `bin` directory in someone's home, or shadow another command called `ctx` (`src/setup.mjs:81`). The README states the conditions; `ctx help` gives the short form.
- [x] **Q-012** (playbooks) During the map phase, do a unit's unknowns belong only in the module doc's own "Open questions" section?
  Answer (implementing agent, 2026-12-20): yes. Map agents run in parallel and may write one file each, so they cannot share this one (`playbooks/_rules.md:10`). The synthesize and decisions phases run one at a time and both write here; the decisions phase carries the module docs' questions over.
- [x] **Q-013** (templates) Should `decided` hold a reconstructed date, or today's date?
  Answer (implementing agent, 2026-12-20): the date the decision was made. For a record written through the `record` playbook that is today; for one reconstructed from history it is the date of the evidence, or empty when there is none (`templates/decision.md:11`).
- [x] **Q-014** (templates) Are the frontmatter keys `type`, `decided` and `recorded` read by anything?
  Answer (implementing agent, 2026-12-20): no. They are for people and agents reading the file. The tool takes a doc's type from its path (`src/kb.mjs:89`). `coverage` is different: check and the index read it.
- [x] **Q-015** (src) Is a lock age of ten seconds right for every critical section?
  Answer (implementing agent, 2026-12-20): it was chosen without measurement. The sections it guards take milliseconds (`src/kb.mjs:57`); ten seconds is far above that, and short enough that a process that died does not hold a session up for long. A section that could run longer would need a different scheme.
- [x] **Q-016** (src) Should the scan cache also notice an edit that keeps a file's size?
  Answer (implementing agent, 2026-12-20): left as it is, knowingly. Noticing it means reading every file, which is the work the cache exists to avoid (`src/scan.mjs:656`). What can lag is a line count in a printed playbook; freshness never uses the cache.
- [x] **Q-017** (src) What is `graphify-out`, and why is it special-cased by name?
  Answer (implementing agent, 2026-12-20): the output folder of graphify, a separate tool that builds a knowledge graph of a repository. It is generated, so the scan never enters it (`src/files.mjs:16`), and its report is listed as agent harness because an agent working there is expected to read it.
