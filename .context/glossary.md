---
title: Glossary
summary: The vocabulary of ctx: anchor, bridge, brief, covers, drift, playbook, signal, stub, sync, unit and the rest, each with the place in the code that defines it
type: topic
---
# Glossary

| Term | Meaning here | Where in code |
|---|---|---|
| affects | Frontmatter of a decision record: the globs of the code the decision governs. Drives `ctx about` and the "re-check" flag | `src/kb.mjs:126` |
| analyzable | A file an agent is expected to read: readable, not ignored, not generated, not vendored, not too large | `src/files.mjs:296` |
| anchor | The fingerprint of a cited line: a hash of the line, and of the line with its two neighbours; for a range, both ends and the body | `src/citations.mjs:121` |
| area | In a repository with more than 30 units, a group of at most 25 module docs by path prefix, summarized in `areas/<id>.md`. The synthesis and the decisions step read area docs instead of every module doc | `src/scan.mjs:533` |
| authoritative, binding | A decision whose status is `confirmed` or `accepted`. Agents must not contradict it without the user's agreement | `src/kb.mjs:26` |
| baseline | A local, uncommitted list of every analysable file's hash at the last sync. Lets status name the files that changed | `src/sync.mjs:176` |
| bridge | The block `ctx` maintains between two markers in `AGENTS.md`, `CLAUDE.md` or `CLAUDE.local.md` | `src/bridge.mjs:93` |
| brief | `BRIEF.md`: the one page loaded into every agent session. Size is budgeted | `src/check.mjs:13` |
| changed (citation) | The cited text itself differs from its anchor. Someone has to re-read it; it blocks sync until vouched for | `src/citations.mjs:150` |
| citation | A backticked `path`, `path:LINE` or `path:START-END` in a doc | `src/citations.mjs:22` |
| confidence | How sure an inferred decision is of its *why*: `high`, `medium`, `low` | `src/kb.mjs:27` |
| covers | Frontmatter of a doc: the globs of the files it describes. Defines its scope for freshness | `src/kb.mjs:140` |
| decision record | `decisions/D-<number>-<slug>.md`: one choice, its evidence, and how it is known | `src/kb.mjs:162` |
| dirty overlay | `state.dirty`: the hashes of files that were uncommitted when sync ran, so that a fresh clone does not report them as changed | `src/sync.mjs:115` |
| drift | What happened to a citation since its anchor was taken: `same`, `moved` or `changed` | `src/citations.mjs:150` |
| fresh, stale, review, stub, unsynced, untracked | The states a doc can be in | `src/status.mjs:46` |
| guide comment | A comment in a template that tells the writer what a section is for. Must be deleted once the section is written | `src/kb.mjs:8` |
| harness | Agent harness: instruction files, skills, hooks, MCP configuration. Test harness: runners, fixtures, configuration. The scan lists both | `src/scan.mjs:371` |
| headless | Run by `ctx analyze`, with nobody to answer questions | `src/analyze.mjs:18` |
| historical doc | The journal, and superseded or rejected decisions. Their citations are not verified, because the code is allowed to have moved on | `src/citations.mjs:50` |
| kind | What a decision is about: architecture, data, api, dependency, infra, testing, security, performance, convention, process, product | `src/kb.mjs:29` |
| knowledge base (KB), memory | The `.context/` folder | `src/files.mjs:7` |
| launcher, shim | The small `sh` script named `ctx` that runs this checkout's entry script | `src/setup.mjs:9` |
| local mode | `ctx init --local`: the memory is kept out of version control for this clone | `src/init.mjs:124` |
| managed block | The same thing as the bridge, seen from the file it sits in | `src/files.mjs:273` |
| module doc | `modules/<unit>.md`: the doc of one unit | `src/init.mjs:61` |
| moved (citation) | Same text, different line. `ctx relocate` rewrites the number | `src/citations.mjs:127` |
| origin | How a decision came about: `deliberate`, `default`, `legacy`, `constraint`, `unknown` | `src/kb.mjs:28` |
| oversized | A unit, or a single file, larger than one sitting. Flagged, not hidden | `src/scan.mjs:426` |
| pack | A unit made of small sibling directories, each up to a quarter of the budget, named `<dir>/_pack-<first directory>` | `src/scan.mjs:470` |
| phase | One of the stages of the analysis: `map`, `areas` (large repositories only), `synthesize`, `decisions`, `finalize` | `src/analyze.mjs:15` |
| playbook | Instructions for an agent, printed with this repository's facts filled in | `src/playbooks.mjs:12` |
| record (in `anchors.json`) | An anchor together with the fingerprints of the sentences that cite it | `src/citations.mjs:168` |
| relocate | Bring citations back in line with the code: rewrite the moved ones, list the changed ones | `src/citations.mjs:251` |
| rewritten (citation) | A citation that disagrees with its record inside a sentence that was edited since. Flagged, never renumbered | `src/citations.mjs:276` |
| scan | The inventory of a repository: files, stack, entry points, harness, env names, units | `src/scan.mjs:589` |
| scope | The set of analysable files a doc's `covers` (or a decision's `affects`) matches, and their digest | `src/kb.mjs:151` |
| secret (file) | A file whose name looks like credentials. Listed by path, never opened | `src/files.mjs:73` |
| signals | Decision evidence mined without a model: commits, dependency changes, rationale comments, anomalies | `src/signals.mjs:308` |
| status (of a decision) | `inferred`, `confirmed`, `accepted`, `superseded`, `rejected` | `src/kb.mjs:24` |
| stub | A scaffolded doc that still has the stub marker on a line of its own. Counts as not written | `src/kb.mjs:43` |
| sync | Stamp the knowledge base as current with the code, after check passes | `src/sync.mjs:150` |
| topical doc | One of the ten fixed docs at the top of `.context/` | `src/kb.mjs:11` |
| unit | A set of files documented together: a directory that fits the token budget, a `_rest` or `_root` pool of small things, or a `_part-NN` slice of a large flat folder | `src/scan.mjs:395` |
| unit budget | `unit_tokens`: how much one agent is asked to read at once. Tokens are estimated as bytes divided by four | `src/util.mjs:20` |
| verified, vouch | "I re-read the citations whose code changed, and the docs are right": `ctx sync --verified`, or `ctx relocate --verified <doc>` for one doc | `src/citations.mjs:318` |
