---
id: D-0010
title: Units partition the tree by directory under a token budget
summary: The scan splits the readable files into units an agent can read in one sitting: a directory that fits the budget is a unit, a larger one is split by its children, and leftovers are pooled.
type: decision
status: accepted
confidence: 
origin: deliberate
kind: architecture
affects: ["src/scan.mjs"]
decided: 2026-12-19
recorded: 2026-12-20
---
# D-0010: Units partition the tree by directory under a token budget

## Decision

The scan divides the files an agent is expected to read into units, each mapped by one agent into one module doc (`src/scan.mjs:393`). A directory whose files fit the budget becomes a unit; the default is 40,000 estimated tokens (`src/scan.mjs:10`), set per repository by `unit_tokens`. A directory over budget is split into its children. Its loose files and any tiny child directories are pooled into a `_rest` unit, `_root` at the top (`src/scan.mjs:413`). A flat folder too large for one sitting is cut into parts by file name (`src/scan.mjs:429`). Every readable file lands in exactly one unit. Once a unit's module doc is written the unit is no longer re-cut: whatever the partition proposes wholly inside that doc's `covers` gives way to one unit under the doc's id, flagged as larger than one sitting when it is (`src/scan.mjs:475`).

## Why

1. An agent reads well what fits in its context with room left to think. Units of that size mean each module doc is written by an agent that actually read all of its files, and units can be mapped in parallel and resumed one by one.
2. Directories are the boundary people already drew. A doc per directory is where the next reader will look, and `ctx about <path>` can find it from a path.
3. Because it is a partition, coverage can be checked: `ctx status` can say which code no doc covers.

4. A unit's id is the name of its doc, so a threshold must not rename something that has been documented. On 2026-12-20 this repository's own `src/` grew from about 59k to 60.2k estimated tokens, crossed the cut-off for a flat folder, and the scan renamed the unit into two parts: `ctx playbook map src` answered "no unit", and mapping a part created a stub beside a doc that already covered the same files.

Source: decided by the implementing agent (Claude) while building v0.1 on 2026-12-19 and 2026-12-20. The maintainer has not reviewed it.

## Evidence

- [code] `src/util.mjs:20`: a token is estimated as four bytes.
- [code] `src/scan.mjs:408`: a directory of empty files still has to land somewhere.
- [code] `src/scan.mjs:423`: a single file larger than the budget is flagged, not hidden.

## Alternatives

- Split along the import graph or language-level modules: needs a parser per language.
- One doc per file: many small docs, and no place to describe how files work together.
- Let each agent choose its own grouping: not reproducible, so a run could be neither planned nor resumed.

## Consequences

- Unit ids are directory paths, and they name the module docs (`modules/<id>.md`). Moving code between directories moves it between docs.
- Changing `unit_tokens` after docs exist re-partitions only what is not yet documented: a written module doc keeps its unit (`test/scan.test.mjs:205`), and `ctx init` adds stubs only for code that no existing module doc covers.
- The estimate is by size alone. Dense files cost more tokens than the plan says; the plan is a guide to cost, not a quote.
