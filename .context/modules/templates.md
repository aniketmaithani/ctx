---
title: templates
summary: The 13 markdown skeletons ctx copies into .context/ as stubs — brief, ten topical docs, module doc, decision record — each with per-section writing guidance
type: module
unit: templates
covers: ["templates/**"]
coverage: full
---
# templates

`templates/` holds the thirteen markdown skeletons behind every hand-written doc of a ctx knowledge base: the brief, the ten topical docs, the per-unit module doc and the decision record. Scaffolding copies them into a repository's `.context/` as *stubs*: frontmatter pre-filled, one HTML "guide" comment per section telling the writing agent what belongs there, and a stub marker that the rest of the tool reads as "not written yet". The files contain no logic — `src/` loads them by fixed file name and substitutes `{{placeholders}}`. What makes the unit delicate is that its text is machine-read afterwards: the validator, the status tracker, the bridge, the headless pipeline and the test stub agent all match strings that originate here.

## Responsibilities and boundaries

**Owns** the section skeleton, the per-section guidance and the initial frontmatter of every doc an agent later fills in.

**Does not own**

- Which docs exist. The `TOPICS` list decides (`src/kb.mjs:11-22`); `scaffold()` loads the template with the same file name (`src/init.mjs:58`).
- The generated docs `INDEX.md` and `decisions/README.md`, rendered in code with no template (`src/sync.mjs:14-65`, `src/sync.mjs:67-99`), and the knowledge base's own `.gitignore` and `config.json`, which code writes directly: `.gitignore` as a string literal (`src/init.mjs:56`), `config.json` from an object passed to `saveConfig()` (`src/init.mjs:92-98`).
- The writing rules common to all docs (`playbooks/_rules.md:5-13`). Playbooks are rendered from the tool on every run; templates are copied once (Invariants 4).
- Validation of what gets written (`src/check.mjs`) and the two marker strings (`STUB_MARKER` and `GUIDE_MARKER`, `src/kb.mjs:7-8`).
- The agent skill file, which `src/setup.mjs:11-16` also calls a template but which lives in `skill/` with its own placeholders.

**Callers.** Exactly two places read this directory: `template()` (`src/init.mjs:12-16`, used by `fill()` at `src/init.mjs:18`, which `ensureUnitStub()` and `scaffold()` call) and `newDecision()` (`src/decisions.mjs:21`). Both resolve it under `TOOL_ROOT` (`src/util.mjs:9`), the ctx installation, never the repository being documented, so a repository cannot override a template. The unit calls out to nothing.

## Key files

| File | Role |
|---|---|
| `templates/BRIEF.md` | Stub of the always-loaded brief: Stack, Commands, Map, How it fits together, Rules, Watch out, plus a pre-written "Go deeper" section (`templates/BRIEF.md:31-34`). The only stub whose `summary` is already filled (`templates/BRIEF.md:3`). Its opening guide states the size budget and limit (`templates/BRIEF.md:9`). |
| `templates/module.md` | Stub behind every module doc: ten sections, from "Responsibilities and boundaries" (`templates/module.md:14`) to "Coverage" (`templates/module.md:43`). |
| `templates/decision.md` | Skeleton of a decision record. Its frontmatter (`templates/decision.md:2-12`) carries the fields that `src/check.mjs:96-112` validates. |
| `templates/overview.md`, `templates/architecture.md`, `templates/features.md`, `templates/conventions.md`, `templates/glossary.md`, `templates/risks.md` | Topical stubs with no `covers` key: the written doc describes the whole repository. |
| `templates/operations.md`, `templates/harness.md` | Topical stubs that ship `covers: []` (`templates/operations.md:5`, `templates/harness.md:5`) and tell the writer to set it (`templates/operations.md:10`, `templates/harness.md:10`). |
| `templates/open-questions.md` | Checkbox log with "Unanswered" and "Answered" sections; the entry format is given in its guide (`templates/open-questions.md:9-11`). |
| `templates/journal.md` | The only template that is not a stub: real content, with a first entry dated through `{{date}}` (`templates/journal.md:10-11`). |

## Public surface

Nothing is exported. Other code depends on the text, in five ways.

**1. File names.** `BRIEF.md`, `module.md` and `decision.md` are hard-coded (`src/init.mjs:57`, `src/init.mjs:38`, `src/decisions.mjs:21`); every other template must be named exactly like a `TOPICS` entry's `file` (`src/init.mjs:58`). A missing file is a `CtxError` at scaffold time (`src/init.mjs:14`) or at `ctx decision new` (`src/decisions.mjs:22`). A file matching none of those names is never read.

**2. Placeholders**, supplied per call site and rendered by `fillTemplate()` (`src/util.mjs:289-294`):

| Template | Filled by | Values supplied |
|---|---|---|
| `templates/BRIEF.md` and the ten topical files | `scaffold()`, `src/init.mjs:50` | `name`, `title_fm`, `date`. Only `templates/BRIEF.md:2`, `templates/BRIEF.md:7` and `templates/journal.md:10` use them. |
| `templates/module.md` | `ensureUnitStub()`, `src/init.mjs:38-40` | `title`, `title_fm`, `unit_fm`, `covers` |
| `templates/decision.md` | `newDecision()`, `src/decisions.mjs:34` | `id`, `title`, `title_fm`, `status`, `confidence`, `origin`, `kind`, `date` |

Every placeholder the templates use is supplied by its call site. The `_fm` values and `covers` have been through `formatFmValue()` (`src/util.mjs:257-266`), which quotes whatever the frontmatter parser would misread; the brief's `title_fm` is the quoted form of `<name> — brief`. Use them in frontmatter and the raw value in headings, as `templates/module.md:2` and `templates/module.md:10` do.

**3. The two marker comments.** The stub marker sits on its own line between the frontmatter and the first heading of every stub (for example `templates/module.md:9`); each guide is an HTML comment directly under the heading it explains, starting with the guide marker plus a colon. Their exact spelling is defined in `src/kb.mjs:7-8` and deliberately not repeated here.

**4. Frontmatter keys.** Code reads `title`, `summary`, `unit`, `covers`, `affects`, `coverage`, `id`, `status`, `confidence`, `origin`, `kind` and `superseded_by` (`src/kb.mjs:125-127`, `src/kb.mjs:161-175`, `src/check.mjs:92`, `src/sync.mjs:46`, `src/decisions.mjs:54`). `superseded_by` is not in the decision template; `setDecisionStatus()` adds it. Nothing under `src/` reads `type`, `decided` or `recorded`: a doc's type is derived from its path (`src/kb.mjs:89-95`).

**5. Headings and literals matched elsewhere.**

- A written decision needs a level-2 "Evidence" heading or check warns (`src/check.mjs:112`, `templates/decision.md:26`). The template has no "History" section: `setDecisionStatus()` appends one on the first status change (`src/decisions.mjs:57-59`).
- `inlineBrief()` drops frontmatter, HTML comments (guides included) and the brief's first level-1 heading, and demotes levels 2 to 5 by one when it inlines the brief into `AGENTS.md` (`src/bridge.mjs:29-43`); `test/kb.test.mjs:276` asserts the demoted "Rules" heading.
- `countQuestions()` counts `- [ ]` and `- [x]` items after stripping HTML comments (`src/kb.mjs:217-223`), which is why the example inside the guide at `templates/open-questions.md:10` is not counted (`test/kb.test.mjs:395-401`).
- By name only, in playbook prose that nothing enforces: "Decision clues" and "Open questions" of module docs (`playbooks/decisions.md:11`, `playbooks/why.md:9`), "Coverage" (`playbooks/map.md:30`), the decision sections (`playbooks/record.md:20-26`), the brief's "Rules" (`playbooks/record.md:28`).

## How it works

**Scaffolding** (`ctx init`, `ctx playbook init`, `ctx playbook refresh`, `ctx analyze`):

1. `runInit()` (`src/init.mjs:87-105`; called from `src/cli.mjs:121`, `src/analyze.mjs:252` and, when no knowledge base exists yet, `src/playbooks.mjs:123`) calls `scaffold()` (`src/init.mjs:102`). The `init` and `refresh` playbooks call `scaffold()` directly (`src/playbooks.mjs:127-130`).
2. `scaffold()` builds one variable set (`src/init.mjs:50`) and writes a file only when it does not exist yet (`put`, `src/init.mjs:51-55`): the brief (`src/init.mjs:57`), then one doc per `TOPICS` entry (`src/init.mjs:58`), each read by `template()` and passed through `fill()`.
3. For every scan unit that has no doc and is not already covered by an existing module doc's `covers` (`src/init.mjs:60-65`), `ensureUnitStub()` fills `templates/module.md` and writes it to the unit's doc path (`src/init.mjs:34-42`), which the scan fixes as `modules/<unit id>.md` (`src/scan.mjs:422`). `ctx playbook map <unit>` calls the same function before rendering, so the stub exists when the agent is told to fill it (`src/playbooks.mjs:150`).
4. `writeIndexes()` then generates the two index files (`src/init.mjs:67`).

**Substitution.** `fillTemplate()` replaces each `{{word}}` with its value and throws a `CtxError` naming the template and the placeholder when the value is missing (`src/util.mjs:289-294`). The same function renders the playbooks (`src/playbooks.mjs:38-41`).

**Decision records.** `ctx decision new` (`src/cli.mjs:277-281`) calls `newDecision()`, which checks the flags against the vocabularies, defaults `status` to `inferred` and every omitted flag to an empty string (`src/decisions.mjs:8-12`, `src/decisions.mjs:17-20`), allocates the next id under a lock (`src/decisions.mjs:24-32`, lock at `src/decisions.mjs:24`) and writes the filled template to `decisions/<id>-<slug>.md` (`src/decisions.mjs:33-35`).

**Life of a stub.** `isStub()` flags a doc when the marker stands on a line of its own outside a code fence (`src/kb.mjs:43-52`), applied by `loadDocs()` (`src/kb.mjs:117`). While flagged: `ctx status` lists it as not written (`src/status.mjs:79`, `src/status.mjs:178`); the index shows "not written yet" (`src/sync.mjs:17`); `ctx sync` does not stamp it (`src/sync.mjs:158`); `ctx check` skips the title, summary, coverage, Evidence, brief-size and leftover-guide checks (`src/check.mjs:83-86`, `src/check.mjs:92`, `src/check.mjs:111-112`, `src/check.mjs:178`, `src/check.mjs:184`); the bridge into `AGENTS.md` and `CLAUDE.md` is withheld while the brief is a stub (`src/bridge.mjs:102`); and `ctx analyze` treats the matching phase as unfinished (`src/analyze.mjs:170-171`, `src/analyze.mjs:198`, `src/analyze.mjs:280`, `src/analyze.mjs:291`). The writing agent ends that state by deleting the marker line and the guide comments (`playbooks/_rules.md:13`).

## Dependencies

- **Internal.** None at load time; the files are static. The conventions they must follow are defined elsewhere: the markers (`src/kb.mjs:7-8`), the frontmatter subset understood by `parseFrontmatter()` (`src/util.mjs:208-255`), the decision vocabularies (`src/kb.mjs:24-29`), the removal rule (`playbooks/_rules.md:13`).
- **External.** None: no library, service or environment variable. The directory is located relative to the installed tool (`src/util.mjs:9`), and `package.json` has no `files` list or build step that could leave it behind.

## Invariants and gotchas

1. **A fresh scaffold must pass `ctx check` with zero errors** (`test/kb.test.mjs:50`), and check scans stubs, guide comments included, like any other prose (`src/check.mjs:122-165`; only code fences are skipped, `src/citations.mjs:55-63`). So a guide must not contain a backticked example citation with a numeric line that does not resolve (`src/check.mjs:147-149`), a markdown link to a file that will not exist (`src/check.mjs:167-176`), or anything shaped like a credential (`src/check.mjs:17-25`). The guides' own spelling of the citation format, `path:line`, is safe: without digits it is not a citation with a line (`src/citations.mjs:29-30`). The two paths in the brief's "Go deeper" section (`templates/BRIEF.md:32-33`) have no line number; if the generated index files were missing they would draw a warning (`src/check.mjs:161-164`), and `scaffold()` writes both (`src/init.mjs:67`).
2. **Marker detection is line-based.** A doc is a stub only when the marker is the whole trimmed line and outside a code fence (`src/kb.mjs:43-52`), so a written doc may quote the marker in running text or a fence (`test/kb.test.mjs:221-234`). For anyone editing templates: the stub marker must stay byte-identical to `STUB_MARKER` and on its own line; every guide must open with `GUIDE_MARKER` at the start of a line (`src/check.mjs:124`; a multi-line guide counts once; the templates write it with a colon, which neither the check nor the stub agent requires); and every stub needs a `summary:` line in its frontmatter and a `coverage:` line if it is a module doc, because the test stub agent strips and rewrites exactly those (`test/stub-agent.mjs:16`).
3. **Placeholders are strict.** A `{{name}}` that a call site does not supply makes scaffolding or `ctx decision new` throw (`src/util.mjs:291`), so adding a placeholder to a template means adding its value at the call site (table above). Only the "no leftover" tests cover this (`test/kb.test.mjs:580-593`, `test/util.test.mjs:163`).
4. **Templates are copied once.** `put` and `ensureUnitStub()` return early when the target exists (`src/init.mjs:52`, `src/init.mjs:36`), so a template edit reaches future scaffolds only. Stubs already sitting in a repository keep the old sections and guidance; the one way to refresh one is to delete it and scaffold again (`test/kb.test.mjs:53-63`).
5. **The list of topical docs is repeated.** Adding or renaming one means touching `TOPICS` (`src/kb.mjs:11-22`), the synthesized list in `src/analyze.mjs:16`, `playbooks/synthesize.md:29-36`, the "scaffolded" summary line in `src/cli.mjs:139`, which counts `TOPICS.length` rather than a literal, and the tests (`test/kb.test.mjs:37-40`, `test/stub-agent.mjs:34`). `ctx check` reports every absent `TOPICS` file as an error (`src/check.mjs:71-73`), so a new entry fails check in each existing knowledge base until it is scaffolded again.
6. **Which templates carry the stub marker is load-bearing.** `templates/journal.md` must stay free of it and every other template must keep it: `isBlank()`, the "scaffolded but nothing written" state behind the first-run hints, holds only while every doc except `journal.md` is a stub (`src/status.mjs:156-158`); `test/kb.test.mjs:47` and the "11 not written" count at `test/cli.test.mjs:75` pin it. Because the journal counts as written from the start, it needs its real `title` and `summary` (`templates/journal.md:2-3`) or check would warn (`src/check.mjs:83-86`). The marker on the open-questions doc doubles as the "decisions phase finished" flag of `ctx analyze` (`src/analyze.mjs:170`), and `playbooks/decisions.md:60` assigns its removal to that phase, so questions added earlier must leave it in place.
7. **`covers: []` is not noise.** A topical doc with no globs is tracked against the whole repository and put up for review on any change (`src/kb.mjs:139-144`); an empty array and an absent key behave the same (`src/kb.mjs:122`). Only `templates/operations.md:5` and `templates/harness.md:5` ship the key, as a prompt to scope those two docs (`playbooks/synthesize.md:33-34`). The log docs, journal and open questions, are exempt from tracking (`src/kb.mjs:130`).
8. **Decision template literals.** `affects: []` (`templates/decision.md:10`) and the "Evidence" heading line (`templates/decision.md:26`) are replaced by exact string match in the test stub agent (`test/stub-agent.mjs:38`). The frontmatter guide (`templates/decision.md:17`) restates the confidence and origin vocabularies of `src/kb.mjs:27-28` and has to be kept in step by hand. It also lists the `kind` values, which match `KINDS` (`src/kb.mjs:29`).
9. **A decision stub may leave `confidence` empty; a written one may not.** `ctx decision new` without `--confidence` renders `status: inferred` with an empty `confidence` (`src/decisions.mjs:17-18`, `templates/decision.md:6-7`). Check accepts that while the stub marker is present and rejects an empty or out-of-vocabulary value once it is removed (`src/check.mjs:106-107`; `test/kb.test.mjs:545-564`). Status counts such stubs as `decision_stubs` and the tree is not "clean" until they are written (`src/status.mjs:141`, `src/status.mjs:151-152`).
10. **The brief's frontmatter title is escaped, its heading is not.** `templates/BRIEF.md:2` uses `{{title_fm}}` and `templates/BRIEF.md:7` the raw `{{name}}` (`src/init.mjs:50`); a name with a colon and quotes survives (`test/kb.test.mjs:580-593`). The name is the `name` in the knowledge base's `config.json`, else `defaultName()`: the name from a root manifest, else the directory basename (`src/kb.mjs:201-214`, used for the scan at `src/scan.mjs:549`).
11. **The brief's budget is stated in the template and enforced by check.** `templates/BRIEF.md:9` gives the 60–100 line aim, the warning threshold (130 lines or 7,000 bytes) and the error limit (200 lines or 12,000 bytes); `src/check.mjs:13-14` and `src/check.mjs:184-190` enforce them, and `playbooks/finalize.md:27` repeats them. Line count is the number of lines of the whole file, frontmatter included, ignoring one trailing newline (`src/check.mjs:185`). Changing a threshold means editing the guide, the playbook and `src/check.mjs` together.
12. **Self-hosting quirk.** When ctx scans its own repository, `templates/architecture.md` is listed among the "Existing docs" handed to agents, because its base name matches `DOC_PATTERNS` (`src/scan.mjs:181`, `src/scan.mjs:565`, printed by `src/scan.mjs:637`). It is a blank skeleton, not documentation of this project. The scan's stack detection skips any `templates/` directory (`src/scan.mjs:309`, `src/scan.mjs:323`), and the files are otherwise ordinary `doc` files (`src/files.mjs:106`): hashed for staleness, never mined for comments (`src/files.mjs:249`).

## Tests

No test targets the templates directly and none reads `templates/`; they are exercised through the code that fills them.

- `test/kb.test.mjs:35-51`: scaffold creates every doc, the result counts as blank and passes check without errors.
- `test/kb.test.mjs:53-63`: running init again re-creates only a deleted doc and never overwrites a written one.
- `test/kb.test.mjs:65-76`: a module stub is added only for code that no existing module doc covers.
- `test/kb.test.mjs:221-234`: quoting the markers in a written doc does not make it a stub; a real marker line does.
- `test/kb.test.mjs:395-401`: question counting ignores the example inside the guide.
- `test/kb.test.mjs:454-475`: decision ids in sequence, a title containing a colon survives the frontmatter (`test/kb.test.mjs:465`), stubs pass check.
- `test/kb.test.mjs:545-564`: a default decision stub passes check, fails once written without a valid confidence.
- `test/kb.test.mjs:580-593`: no placeholder survives scaffolding, whatever the project is called.
- `test/util.test.mjs:163`: `fillTemplate()` refuses a placeholder without a value; `test/cli.test.mjs:150` checks playbook output for leftovers.
- `test/cli.test.mjs:195-243`: the headless run, in which `test/stub-agent.mjs:14-18` "writes" each stub by deleting the marker and guides and setting `summary`.

Not covered: the content of any template (sections, guide text); the brief's guide against the validator's numbers. `fillKb()` writes whole docs from scratch (`test/helpers.mjs:210-241`), so the tests of written docs never see template text.

Run just these with `node --test test/kb.test.mjs` or `node --test test/cli.test.mjs`; `npm test` runs every file (`package.json:14`). They build fixture repositories in the OS temp directory and need git (`test/helpers.mjs:37-41`). Not run while writing this doc.

## Decision clues

When this doc was written the repository had no commits (every path was untracked), so none of these can be dated or attributed.

- **Templates are copied into each repository; playbooks are not.** The comment at `src/playbooks.mjs:2` gives the reason for playbooks: "They live in the tool (not copied into each repo) so every agent, in every repo, runs the current version." Templates do the opposite (`src/init.mjs:51-55`), which freezes per-section guidance at scaffold time. Possible reasons: the guidance has to sit in the file the agent edits; the stub doubles as the progress marker; nobody has needed to change guidance after the fact. No comment explains the split. Confidence in any why: low.
- **`decisions.mjs` reads `decision.md` itself** instead of using `template()` from `src/init.mjs` (`src/decisions.mjs:21-22`, `src/init.mjs:12-16`); both then call the shared `fillTemplate()`. Possibly to avoid importing the init module, which pulls in the scan and signal miners (`src/init.mjs:6-7`). Nothing states a reason. Low.
- **Frontmatter that nothing reads.** `type` on every template, `decided` and `recorded` (`templates/decision.md:11-12`) are written, and `playbooks/record.md:25` asks for `decided` to be filled, yet no code under `src/` consumes them. Possible reasons: meant for human and agent readers only; or groundwork for checks not written yet. No evidence either way.
- **Two meanings of `decided`.** The decision guide says "when it entered the codebase (YYYY-MM, a full date when you know it, or unknown)" (`templates/decision.md:17`); the record playbook says "today's date" (`playbooks/record.md:25`). Possibly deliberate: the first describes reconstructed records, the second decisions made now. Medium.
- **Pre-written journal, pre-filled brief summary.** For the journal the code agrees it is deliberate: logs are their own class (`src/kb.mjs:129-130`) and `isBlank()` names the file (`src/status.mjs:157`). For the brief's summary (`templates/BRIEF.md:3`), check exempts the brief from the missing-summary warning anyway (`src/check.mjs:85`), so the pre-fill only affects what the index shows. Medium that both are intentional.
- **`covers: []` on exactly two topical templates** (Invariants 7). The guide states the intent: "so that `ctx status` flags the doc when they change" (`templates/operations.md:10`). High that it is deliberate.
- **A decision stub with an empty `confidence` is allowed to pass check** (Invariants 9). The test titled "a decision created without a confidence passes check while it is a stub" (`test/kb.test.mjs:545`) shows it is intended, with status as the nag. High.

## Open questions

- Should stubs that already exist in a repository pick up template changes, or is delete-and-rescaffold the intended way (Invariants 4)?
- Are `type`, `decided` and `recorded` meant to be consumed by anything, or only read by people and agents?
- Should `decided` hold a reconstructed date (`templates/decision.md:17`) or today's date (`playbooks/record.md:25`) for records made through the record playbook?
- During the map phase, do a unit's unknowns belong only in the module doc's "Open questions" section (`templates/module.md:40-41`), as `playbooks/_rules.md:10` and `playbooks/decisions.md:60` describe?

## Coverage

Read all 13 files in `templates/` in full. For the boundaries, also read in full: `src/init.mjs`, `src/decisions.mjs`, `src/kb.mjs`, `src/check.mjs`, and the frontmatter and template helpers of `src/util.mjs`; and the parts of `src/sync.mjs`, `src/status.mjs`, `src/bridge.mjs`, `src/analyze.mjs`, `src/playbooks.mjs`, `src/cli.mjs`, `src/scan.mjs`, `src/citations.mjs`, `src/files.mjs`, `playbooks/*.md` and `test/*.mjs` that the citations above point at. Not read in full: the rest of those files. The test suite was not run and no code was executed.
