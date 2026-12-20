---
id: D-0012
title: Large repositories are synthesized through area docs
summary: Past 30 units, module docs are grouped into areas of at most 25 by path, an extra step writes one area doc per area, and the synthesis and decisions steps read the area docs instead of every module doc.
type: decision
status: accepted
confidence: 
origin: deliberate
kind: architecture
affects: ["src/scan.mjs", "src/playbooks.mjs", "src/analyze.mjs", "playbooks/area.md", "playbooks/synthesize.md", "playbooks/decisions.md", "templates/area.md"]
decided: 2026-12-20
recorded: 2026-12-20
---
# D-0012: Large repositories are synthesized through area docs

## Decision

When the scan proposes more than 30 units, it also groups them into areas by path prefix, at most 25 units each (`src/scan.mjs:523`, `src/scan.mjs:533`); both numbers are settings (`areas.after`, `areas.size`). A prefix with too many units is split one directory level down, and prefixes with fewer than three are pooled. Each area gets a doc in `areas/<id>.md` (`templates/area.md:1`), written by the `area` playbook from the module docs under it, carrying up their decision clues and open questions (`templates/area.md:28`). `ctx analyze` runs the areas as their own phase, between mapping and synthesis (`src/analyze.mjs:346`). With areas, the synthesis is told to read the area docs and to open a module doc only when a claim needs it (`src/playbooks.mjs:225`, `playbooks/synthesize.md:9`), and the decisions step reads the areas' clue sections.

## Why

1. The synthesis was told to read every module doc first. On Django the partition proposes hundreds of units, and their docs add up to well over a million tokens: no session reads that, so the whole-repository docs would be written from whatever an agent happened to skim.
2. A second level keeps every session to a size it can read in full: an area session reads at most 25 module docs, and the synthesis reads one doc per area (36 on Django).
3. Grouping by path follows D-0010: areas are made of directories, as units are, so an area doc is where a reader looks for that part of the tree.
4. Small repositories are unchanged. Below the threshold there are no areas, no extra phase and no extra cost; the repositories ctx had been run on (this one, Express, an eight-file test repository) all stay below it.

Source: decided by the implementing agent (Claude) on 2026-12-20, after the maintainer asked for large repositories to be handled, having been shown that the synthesis could not read Django's module docs. The thresholds were chosen without measurement. The maintainer has not reviewed the design.

## Evidence

- [code] `src/scan.mjs:533`: the grouping, and the rule that a leftover pool too small to be an area moves up a level.
- [code] `test/scan.test.mjs:278`: every unit lands in exactly one area; splitting, pooling and chunking.
- [code] `test/cli.test.mjs:233`: the areas phase end to end with the stub agent, and what the synthesis and decisions playbooks then say.
- [run] Django without `tests/` and `docs/`, 2026-12-20: 17 area docs written by Sonnet from 149 module docs, and the synthesis, decisions and brief written from those; 169 sessions, no retries, no check errors (`README.md`, What it costs).

## Alternatives

- Let the synthesis agent read summaries from `INDEX.md` only: one line per module doc is not enough to write an architecture from.
- Bigger units, so there are fewer module docs: on Haiku a prompt over 100k tokens costs five times as much, and an agent reads a large unit less well.
- Recursive levels, areas of areas: not needed while one level keeps the synthesis to a few dozen docs; it would be the next step for repositories many times larger than Django.

## Consequences

- The area docs carry what the later steps know about the code. A clue an area doc drops is lost to the decisions step.
- Area membership is recomputed by every scan. When the partition changes, area stubs nobody wrote are removed, but a written area doc keeps its `covers` and goes stale like any other doc.
- Freshness works as for module docs: an area doc covers the union of its modules' `covers`.

## Changing it

The thresholds can change at any time through `config.json`. Removing areas means teaching the synthesis to cope with hundreds of module docs some other way.
