# ctx playbook · synthesize — write the topical docs for `{{name}}`

The module docs describe the parts. Now describe the whole.

{{> rules}}

## Inputs

**Module docs** — read all of them first:

{{module_docs}}

**The scan**:

{{scan_summary}}

**The repository's own documentation, manifests, CI and deploy configuration** (listed in the scan). Existing docs are evidence, not truth: where they disagree with the code, the code wins — and the disagreement itself belongs in `risks.md`.

**The source**, whenever a module doc is not enough to state something with certainty. Open the file; do not extrapolate.

## Before writing

Sketch the system for yourself: the runtime pieces; how a request, job or command travels through them; where state lives; what crosses the boundary to the outside world. If you cannot sketch it, you are not ready to write — go back to the code.

## Write these, in this order

Each file already exists in `.context/` as a stub containing its template and per-section guidance. Replace the guidance with content. All eight must end up written: when a topic has nothing to say about this repository (no agent harness, nothing to operate), say so in a line or two and remove the stub marker — a stub left in place reads as "not done yet".

1. **`overview.md`** — what the project is, for whom, the core concepts, what it talks to, what state it is in.
2. **`architecture.md`** — components, runtime topology, the key flows traced step by step with citations, data, cross-cutting concerns, boundaries, how to extend it. Include a mermaid diagram of the components.
3. **`features.md`** — the catalog of observable features, each tied to its entry point and code path, with an honest status (complete, partial, dead …).
4. **`conventions.md`** — how code is actually written here, with an example citation for each convention and how consistently it holds.
5. **`operations.md`** — setup, run, test, build, release, environment variables (names only), CI. Cite where each command is defined. Set `covers` to the files it derives from.
6. **`harness.md`** — the agent harness (instruction files, skills, commands, hooks, MCP servers, permissions), the test harness, developer tooling, and what an agent can verify on its own here. Set `covers` to the harness files.
7. **`glossary.md`** — the vocabulary, mapped to code.
8. **`risks.md`** — fragile areas, debt, security and data-safety observations, testing gaps, with evidence and severity for each.

Leave `BRIEF.md` and the decision records for the later phases. Add whatever you cannot establish to `open-questions.md` under "Unanswered", and leave that file's stub marker in place: the decisions phase finishes it.

## Quality bar

- A claim in a topical doc is either cited directly or traceable to a module doc that cites it.
- The docs agree with each other: a component has the same name everywhere; a flow in `architecture.md` matches the feature in `features.md`.
- Nothing is padded. A short, exact doc beats a long, generic one. If a section has nothing real to say about this repository, delete it.
