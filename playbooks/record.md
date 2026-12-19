# ctx playbook · record — capture a decision while the reasons are known

{{title_line}}

A decision recorded at the moment it is made is worth ten reconstructed later: the reasons are first-hand, not inferred.

{{> rules}}

## Steps

1. **Check it is not already recorded**: `{{ctx}} decision list`, and `{{ctx}} about <path>` for the code it governs. If it replaces an existing record, note that record's id.
2. **Create the record**:

   ```
   {{ctx}} decision new "<short imperative title>" --status accepted --kind <kind>
   ```

   Kinds: architecture · data · api · dependency · infra · testing · security · performance · convention · process · product.
3. **Fill in the file it prints**:
   - **Decision** — what was decided, with citations to where it lives in the code.
   - **Why** — the actual reasons and their source: what the user said (quote it), the constraint, the measurement, the incident. No hypotheses: if you do not know a reason, ask the user now.
   - **Evidence** — the code, the commit, the conversation.
   - **Alternatives** — what was considered, and why each lost.
   - **Consequences** — what this obliges future code to do.
   - `affects` — the globs it governs. `decided` — today's date (YYYY-MM-DD).
   - Delete the "To confirm" section; remove the stub marker and the guide comments.
4. **If it replaces an older record**: `{{ctx}} decision set <old id> superseded --by <new id>`.
5. **If it changes a rule agents must follow**, update `conventions.md` and the Rules section of `BRIEF.md`.
6. `{{ctx}} check`, then `{{ctx}} sync`. If sync refuses because code under a citation was edited, re-read the citations it lists, correct the docs, then `{{ctx}} sync --verified`.
