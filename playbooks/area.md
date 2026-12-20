# ctx playbook · area — summarize area `{{area_id}}` of `{{name}}`

This repository has too many module docs for one session to read, so the synthesis reads area docs instead: one per part of the repository, each standing in for the module docs under it. You are writing the one for `{{area_id}}`. Whatever the whole-repository docs will need from these modules has to be in your doc, because the agents after you will not read them all.

{{> rules}}

## Your area

Write the area doc at `.context/{{doc_path}}`. {{doc_state}}

It covers {{covers}}: {{module_count}} module docs.

{{module_docs}}

## Method

1. **Read every module doc listed above, in full.** They are your main source. Where one is unclear or two contradict each other, open the code and settle it; do not average them.
2. **Find the structure.** Which modules are the core of this area and which serve it; the flows that cross from one module to another; what the area exposes to the rest of the repository and what it needs from outside.
3. **Write the doc**, section by section, following the guidance in the stub:
   - Citations: keep the `path:line` citations the module docs give for the claims you carry up, or cite the code yourself. A claim without a citation is a claim nobody can check.
   - **Decision clues**, **Risks** and **Open questions**: carry up every one from the module docs, merging duplicates and naming the module doc each came from by its full path, as listed above (`.context/modules/…`): `ctx check` reads a shortened path such as `backends/base.md` as a citation of a file that does not exist. The synthesis writes `risks.md` and the decisions phase works from these sections instead of the module docs, so an item you drop is lost.
   - Delete each guide comment once its section is written, and the stub marker once the doc is done.
4. **Check**: `{{ctx}} check {{doc_path}}` must report no errors.

Scale: about {{effort_lines}} lines. Write what the next reader needs; do not restate each module doc.

## Done when

- `{{ctx}} check {{doc_path}}` reports no errors, the stub marker is gone and `summary` is filled in.
- Every module doc listed above appears in the "Parts" table.
- Every decision clue, risk and open question of those module docs is in this doc, or merged into one that is.
