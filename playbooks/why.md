# ctx playbook · why — explain why something is the way it is

**Question**: {{topic}}

{{> rules}}

## Steps

1. **Search the memory first.** `{{ctx}} decision list`; search `.context/decisions/` and the "Decision clues" sections under `.context/modules/` for the topic; if the question concerns particular files, `{{ctx}} about <path>`.
2. **If a record answers it**, answer from the record — and carry its weight honestly: say its status and, for an inferred record, its confidence and the evidence it rests on. Never present an inferred record as established fact.
3. **If nothing covers it**, investigate this one question with the method in step 3 of `{{ctx}} playbook decisions`: pin down the fact → date it in git → look for stated reasons → gather circumstantial evidence → write competing hypotheses and try to kill each → classify the origin → rate your confidence in the why.
4. **Record the result** so that nobody repeats the work: `{{ctx}} decision new "<title>" --kind <kind> --confidence <level> --origin <origin>` — or an entry in `open-questions.md` when no credible why exists. Then `{{ctx}} check` and `{{ctx}} sync` (if sync refuses because code under a citation was edited, re-read what it lists, then `{{ctx}} sync --verified`).
5. **Answer the user**: the fact; the most likely reason; how sure you are, and why; what would confirm it, and who probably knows.
