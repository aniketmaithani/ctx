# ctx playbook · feature — build with the project memory

**Task**: {{task}}

The knowledge base exists so that you do not start from zero. Use it to get oriented in minutes, then let the code have the final word.

## 1 · Load context

- `.context/BRIEF.md` (already in your context if this agent loads it at startup) and `.context/INDEX.md`.
- `{{ctx}} status` — if a doc covering the area you will touch is stale, refresh it first (`{{ctx}} playbook refresh`) or read that code with extra care.
- Work out which units are involved and read their module docs. Then run `{{ctx}} about <path> [<path> …]` on the files or directories you expect to touch: it lists the module doc and every decision that governs those paths.
- Read those decisions, `conventions.md`, and the flows in `architecture.md` that you will extend.
- Then read the actual code you will change. The memory tells you where to look and what matters; the code is the truth. Where they disagree, trust the code — and fixing the doc becomes part of this task.

## 2 · Plan against the constraints

Before editing, give the user a short plan: what changes where; which existing pattern you will follow (cite the convention or a sibling implementation); which decisions bear on the work.

- **`confirmed` and `accepted` decisions are binding.** If the task conflicts with one, stop and ask the user. Do not route around it.
- **`inferred` decisions are cautions.** If the task conflicts with one, say so explicitly, state its confidence, and ask — or proceed if the user's instruction already settles it. Either way the record gets updated afterwards.
- **No decision covers a choice you must make?** Then it is a new decision. Note it for step 4.

## 3 · Implement

Follow `conventions.md` and the unit's own patterns. Use the commands in `operations.md` to test, lint and build. Add tests the way this repository tests.

## 4 · Update the memory — it is part of done

{{> rules}}

Run `{{ctx}} relocate` first, when the code is finished and before you touch a doc: your edits shifted line numbers, and it re-points every citation whose code only moved. The ones it lists as CHANGED are claims about code you just edited — check each against what the code does now.

- **Module docs** for every unit you changed: behavior, public surface, flows, gotchas, citations.
- **Topical docs** where affected: `features.md` (new or changed feature), `architecture.md`, `operations.md` (new env var, command, migration), `glossary.md`, `risks.md` — and `BRIEF.md` if the map, commands or rules changed.
- **Decisions made during this work**: `{{ctx}} decision new "<title>" --status accepted --kind <kind>`, then write the real reasons while you still know them first-hand — what the user asked for, the alternatives you weighed, why they lost. If you overrode an inferred decision: `{{ctx}} decision set <id> superseded --by <new id>`.
- **Open questions** you happened to answer: tick them in `open-questions.md` and write the answer.
- **Journal**: one entry — what was built, the decision ids, follow-ups.
- `{{ctx}} check`, then `{{ctx}} sync` — with `--verified` once you have re-read every citation that `relocate` listed as changed.
