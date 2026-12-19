# ctx playbook · decisions — reconstruct why `{{name}}` is the way it is

Nobody wrote the design down. Your job is an archaeologist's: establish from the artifacts what was decided, then reason carefully about why — and be exact about how sure you are.

A wrong "why" stated confidently is worse than no "why": someone will build on it. "Probably the framework default" and "unknown — ask the maintainer" are correct, useful results.

{{> rules}}

## Inputs

- The **"Decision clues"** and **"Open questions"** sections of every module doc in `.context/modules/`.
- The **mined signals** summarized below (full data in `.context/.cache/signals.json`).
- `architecture.md` and `conventions.md`, for the settled picture of how things are.
- **Git itself.** The summary below is a starting point; interrogate the history directly.
{{adr_note}}
## Signals

{{signals_summary}}

## Method

### 1 · List candidate decisions

A decision is a place where a reasonable team could have done otherwise. Walk this checklist and write down every one you can see:

language, runtime and versions · framework · architectural style and module boundaries · data storage, schema design, migrations · API style and contracts · authentication and authorization · state management · background work, queues, scheduling · caching · error handling and resilience · configuration and secrets · testing strategy · build, packaging, deployment, infrastructure · observability · third-party services · dependency choices that stand out (unusual, duplicated, pinned, forked, patched) · performance trade-offs · security posture · compatibility and legacy layers · conventions that deviate from the ecosystem's defaults · things conspicuously absent (no tests, no types, no migrations, no CI).

Add every clue from the module docs and every anomaly from the signals.

### 2 · Keep the ones that matter

Keep a candidate when at least one of these is true: it constrains how new code must be written; reversing it would be expensive; it would surprise a competent newcomer; ignoring it would break something. Merge duplicates. Drop trivia. Expect roughly 6–12 records for a small repository and 15–30 for a large one — a few well-evidenced records beat many thin ones.

### 3 · Investigate each one

a. **Pin down the fact.** What exactly is the case in the code today? Cite it.
b. **Date it.** When did it enter? `git log --diff-filter=A --follow --format='%h %ad %s' --date=short -- <path>` · `git log -S'<identifier>' --reverse --format='%h %ad %s' --date=short` · `git log --follow -p -- <manifest>` for a dependency. Read the introducing commit in full (`git show --stat <sha>`) and look at its neighbours: what else changed that week?
c. **Look for stated reasons**, strongest first: design docs, ADRs, README, CHANGELOG · commit message bodies · issue or PR references · code comments · config comments · test names.
d. **Look for circumstantial evidence.** What was removed when this arrived (a replaced library, a deleted approach)? What does the code work around? Which constraints show in configuration (platform limits, version pins)? What do the tests protect? What did the same authors do elsewhere?
e. **Write at least two hypotheses for the why, then try to kill each with evidence.** Always include the unglamorous candidates: it is the framework's default; it came from a template or tutorial; it is left over from an earlier design; it is one author's habit; there was a deadline.
f. **Classify the origin**: `deliberate` (evidence of a considered choice) · `default` (the ecosystem's path of least resistance) · `legacy` (history explains it better than intent does) · `constraint` (forced by something external) · `unknown`.
g. **Rate your confidence in the why** — not in the fact:
   - `high` — a primary source states the reason: a commit message, comment or document you can quote. Nothing else earns `high`, however obvious the reading seems.
   - `medium` — several independent signals point the same way; nothing states it.
   - `low` — plausible from general engineering practice; little or no evidence specific to this repository.
h. **Spell out the consequences.** What does this oblige future code to do? What would reversing it take? This is the part that agents building features will actually use.

### 4 · Write the records

For each decision you kept:

```
{{ctx}} decision new "<short imperative title>" --kind <kind> --confidence <high|medium|low> --origin <origin>
```

Kinds: architecture · data · api · dependency · infra · testing · security · performance · convention · process · product. The command prints the new file's path; the file holds the template. Fill it in, set `affects` to the globs the decision governs, and leave `status: inferred` on everything you reconstructed — only a person can confirm. The one exception is a record imported from a decision document the repository already has (listed under "Inputs" when there are any): its authors wrote the reason down, so it is created with `--status accepted`.

### 5 · Route what you could not explain

A fact with no credible why belongs in `.context/open-questions.md`, phrased so that a maintainer can answer in one line, and naming who most likely knows (`git shortlog -sn HEAD -- <paths>`; without `HEAD` the command reads standard input and prints nothing). Carry over the "Open questions" sections of the module docs, merging duplicates and numbering the result Q-001, Q-002, …. Then remove the stub marker and the guide comment from `open-questions.md`: that is what marks this phase as finished. If there are genuinely no questions, say so in one line.

## Done when

- Every record states the fact with citations, ranks its hypotheses, lists its evidence by type, and names what would confirm it.
- No record claims `confidence: high` without a quotable primary source.
- `.context/open-questions.md` is written and no longer carries its stub marker.
- `{{ctx}} check` reports no errors for the decision files.
