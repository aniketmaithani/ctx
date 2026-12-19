# ctx playbook · map — document unit `{{unit_id}}` of `{{name}}`

Write the module doc at `.context/{{doc_path}}`. It is the only file you change: other agents may be mapping other units at this moment, and shared files such as `open-questions.md` belong to a later phase.

The reader who matters is an agent about to change a file in this unit. After reading your doc they know what the unit is for, how it works, what it must not break, and where to look — without opening every file again.

{{> rules}}

## The unit

- **Covers**: {{covers}}
- **Size**: {{file_count}} files to read, ~{{tokens}} tokens, {{lines}} lines{{oversized_note}}

{{files_table}}
{{not_read_note}}
## History and clues

{{unit_signals}}

## Scale

You are documenting this unit, not auditing it. {{effort}}

- Read outside the unit only to establish who calls it and what it calls.
- Something that looks like a bug gets one line under "Invariants and gotchas" with its citation. Do not reproduce it, chase it or fix it.
- Stop when the doc meets the "Done when" list. A further hour of digging rarely changes what the next reader needs.

## Method

1. **Read every file listed.** Manifests and entry points first, then the core, then the tests — tests state intended behavior and edge cases more honestly than the code does. Read long files in chunks until you have covered them. If you could not read something fully, say so under Coverage; do not paper over it.
2. **Trace, do not skim.** Follow the main flows end to end: where input enters, what transforms it, which state it touches, what leaves. Note the functions and line numbers as you go — you will cite them. For a unit that is prose, prompts or configuration rather than code, the flow is how the content is consumed: what loads it, who reads it, what depends on its exact wording.
3. **Look outward.** Find who calls into this unit and what it calls out to (search imports and usages across the repository). You need that for the boundaries; you do not need to read the other units in full. If the unit has no tests of its own, find the tests elsewhere that exercise it and say where they are — or that there are none.
4. **Collect decision clues.** Anything that makes you ask "why is it like this?": an unusual structure, a workaround, two ways of doing one thing, a pinned version, a comment explaining a constraint, a commit that reversed course. Where history could explain it, ask git: `git log --follow --oneline -- <file>`, `git log -S'<identifier>' --oneline`, `git blame -L <start>,<end> -- <file>`, `git show --stat <sha>`. Record the clue with its evidence. Do not settle it here — the decisions phase weighs clues across the whole repository. Where the section above reports no history for this unit, skip the git commands: the files and their comments are all the evidence there is.
5. **Write the doc** at `.context/{{doc_path}}`. {{doc_state}} Its frontmatter already names the `unit` and what it `covers`; set `summary` (one line, shown in the index) and `coverage` (`full` if you read every file listed, otherwise `partial`). Each section of the template carries guidance: replace it with content.

## Done when

- Every section is written or deliberately deleted, and no guide comment or stub marker remains.
- Every claim about behavior carries a `path:line` citation to code you actually read.
- "Decision clues" lists what puzzled you, with evidence — or says plainly that nothing did.
- "Coverage" is honest, and the `coverage` field agrees with it.
- `{{ctx}} check {{doc_path}}` reports nothing: no errors, no warnings, no citations listed as CHANGED. (Named like that, it shows this doc's findings only. A CHANGED citation points at code that was edited after the doc cited it: re-read each one, correct the doc where needed, then run `{{ctx}} relocate --verified {{doc_path}}`: it records that you did, by fingerprinting every citation in this doc as it stands now.)
- `{{ctx}} status` no longer lists `{{doc_path}}` under NOT WRITTEN. (It moves to UNSYNCED, which is where it belongs until the last phase runs `sync`.)
