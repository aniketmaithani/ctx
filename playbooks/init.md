# ctx playbook · init — build the project memory for `{{name}}`

You are documenting an existing codebase so that no later session — human or agent — has to rediscover it. The product is the knowledge base in `.context/`.

The bar: an engineer who has never seen this repository reads `.context/` and can then plan a non-trivial change, knows where the relevant code is, and knows which design decisions must be respected and which are only educated guesses.

{{> rules}}

## What the scan found

{{scan_summary}}

## Plan

Work through the phases in order. Each has its own playbook: print it with the command shown, then follow it. Write to disk as you go — the files are the memory; your context window is not.

### Phase 1 · Map every unit — {{units_todo}} of {{units_total}} still to write

The repository is partitioned into units: directories sized to be read in one sitting. Each gets a module doc.

{{units_table}}

For every unit whose doc is not written, run `{{ctx}} playbook map <unit>` and follow it.

- **If you can delegate to subagents**, give each unit to its own subagent and run them in parallel, at most {{concurrency}} at a time. Prompt each with exactly this: "In the repository at {{root}}, run `{{ctx}} playbook map <unit>` and follow the instructions it prints, completely. When you are done, reply with one paragraph: what the unit does, and anything surprising you found." Reading every file is the subagent's job; keep your own context for the synthesis. Mapping is careful reading and summarizing: if you can choose a model per subagent, a smaller and faster one is enough for it — keep the strongest model for the decisions phase.
- **Otherwise** do them one at a time, smallest first. Once a unit's doc is on disk, let go of its file contents.
- `{{ctx}} status` shows what is still unwritten at any point.

{{areas_phase}}### Phase 2 · Synthesize the topical docs

`{{ctx}} playbook synthesize`

### Phase 3 · Reconstruct the decisions

`{{ctx}} playbook decisions`

### Phase 4 · Verify, write the brief, sync

`{{ctx}} playbook finalize`

## Report to the user when finished

Keep it short — the detail is in `.context/`. In this order:

1. What the project is, in three sentences.
2. The map: the main components and how they connect.
3. The five most consequential decisions you reconstructed, each with its confidence and a one-line reason.
4. The top risks.
5. The open questions whose answers would most improve the memory. Ask the user to confirm or correct the inferred decisions: `{{ctx}} decision confirm <id> --note "…"` turns a guess into a binding record.
