# ctx playbook · refresh — bring the memory back in line with the code

{{> rules}}

## What changed

```
{{status_block}}
```

## Method

Work through whatever the status lists; skip the steps with nothing to do.

0. **Citations first.** Run `{{ctx}} relocate`, before you correct any line number by hand. Every citation whose code merely moved gets its line number rewritten for you. What it lists as CHANGED is code that was edited after a doc cited it: for each one, open the line, and either correct the doc or satisfy yourself that the claim still holds. Those are the claims most likely to be wrong now.
1. **Stale module docs.** For each, see what changed — `git diff {{base_commit}} -- <paths>` when the synced commit is available, otherwise re-read the changed files. Update the doc: behavior, flows, public surface, gotchas, and citations (line numbers shift). Then re-read the whole doc for statements the change invalidated, not only the section nearest the diff.
2. **Undocumented code.** For a unit with no doc: `{{ctx}} playbook map <unit>`. For stray files inside a documented unit: add them to that doc's `covers` and describe them.
3. **Unwritten stubs.** `{{ctx}} playbook map <unit>` for module stubs, `{{ctx}} playbook area <area>` for area stubs; follow the stub's own guidance for topical ones.
4. **Stale area docs** (large repositories only, in `.context/areas/`). Once the module docs under an area are current, bring its area doc in line with them: `{{ctx}} playbook area <area>` prints what it has to cover.
5. **Decisions to re-check.** Is the recorded fact still true? If the code moved away from it, write the new decision and retire the old one with `{{ctx}} decision set <id> superseded --by <new id>`. When the reason is stated — by the user, or in a commit message you can cite — record it as accepted: run `{{ctx}} playbook record` and follow what it prints. When you are inferring the reason from the diff, it is an inferred record like any other: `{{ctx}} decision new "<title>" --kind <kind> --confidence <level> --origin <origin>`.
6. **Topical docs.** With the module docs current, check each topical doc for knock-on effects: the flows in `architecture.md`, the catalog in `features.md`, commands and env vars in `operations.md`, `conventions.md`, `risks.md`, `glossary.md`. Update `BRIEF.md` if the map, commands, rules or gotchas changed.
7. **New decisions.** Choices introduced by the changes — visible in commit messages or in new structure — get records too.
8. **Close out.** `{{ctx}} check`, fix what it reports, append a `journal.md` entry (what changed in the code, what changed in the memory), then `{{ctx}} sync`. If step 0 listed changed citations and you have re-read every one, say so with `{{ctx}} sync --verified`; sync refuses without it. (A doc you handed to a subagent through `{{ctx}} playbook map` is vouched for by that agent, with `{{ctx}} relocate --verified <doc>`.)
