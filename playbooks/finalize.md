# ctx playbook · finalize — verify, write the brief, sync

{{> rules}}

## Where things stand

```
{{status_block}}
```

## 1 · Mechanical check

Run `{{ctx}} check`. Fix every error: a citation that does not resolve is a claim you cannot support — re-open the code and correct either the claim or the citation. Clear the warnings that point at real problems (leftover guide comments, missing summaries, a path that is not there). If it lists citations as CHANGED, the code under them was edited after the doc was written: re-read each one before you go on.

## 2 · Adversarial review

The mechanical check proves that a cited file exists, not that it says what the doc claims. Now try to prove the docs wrong.

- From `architecture.md`, `features.md`, `operations.md` and every decision record, pick the claims a reader would act on: how a flow works, what a command does, what a decision obliges. At least {{sample}} claims, weighted toward the decisions.
- For each, open the cited code and read it fresh. Does it say what the doc says? Is the stated "why" carried by the evidence listed, or was the confidence inflated?
- Fix what fails. Lower any confidence the evidence does not carry. Move unsupported rationale to `open-questions.md`.

If you can delegate to a subagent, have a fresh one do this review: it did not write the docs and does not share your blind spots. Give it the repository path and only this instruction: "Read `.context/`. Find claims that the cited code or commits do not support, and decision records whose confidence exceeds their evidence. Report each with the doc and line, what the source actually says, and a corrected statement." Then apply what it finds.

## 3 · Write `.context/BRIEF.md`

The brief is loaded into every future session. That makes it the most-read text in the knowledge base and the most expensive per line. Write it last, from the finished docs, following the guidance in its stub. Aim for 60–100 lines: `{{ctx}} check` warns past 130 lines or 7,000 bytes and refuses past 200 lines or 12,000 bytes. It must contain: what this is; the stack; exact commands; the map from areas to module docs; how the pieces fit together; the rules an agent must follow, each with its source (mark the ones resting on inferred decisions); the gotchas.

## 4 · Journal

Append an entry to `.context/journal.md`: today's date, what was documented, how many decisions were reconstructed and at what confidence, what remains uncertain.

## 5 · Sync

Run `{{ctx}} sync`. It re-points citations whose code merely moved, re-runs the check and refuses to continue on errors. It also refuses while a citation points at code that was edited since the last sync: re-read those, then say so with `{{ctx}} sync --verified`. Then it stamps the freshness baseline, records a fingerprint of every cited line (so that later edits to the code show up as citations that moved or changed), regenerates `INDEX.md` and `decisions/README.md`, and wires the brief into `AGENTS.md` / `CLAUDE.md` so that every future session starts with it.

Finally run `{{ctx}} status` and confirm it reports the memory in sync.
