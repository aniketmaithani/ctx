---
title: Journal
summary: Append-only log of changes to this knowledge base
type: topic
---
# Journal

Newest entries last. One entry per session that changes the memory: date, who (which agent, or which person), what changed, what is still uncertain.

## 2026-12-20 — initialized
- `ctx init` scaffolded this knowledge base. Nothing has been analysed yet.

## 2026-12-20 — first full analysis, by the agent that built the tool
Who: Claude (Fable 5.2, in Claude Code), the same agent that wrote `ctx`, working without review by the maintainer.

- **Module docs** for all five units were written by agents following `ctx playbook map`, revised as the code changed, and corrected by hand after the last round of source changes. Each was vouched for with `ctx relocate --verified` after its changed citations were re-read.
- **Decision records** D-0001 to D-0011 were written from first-hand knowledge of why the code is the way it is. They are `accepted` on that agent's word alone; see Q-003 in `open-questions.md`.
- **Topical docs and the brief** were written by hand, each citation resolved from a quoted fragment of the cited line rather than typed as a number.
- **Open questions** were consolidated afresh: an earlier list of thirty, gathered while the code was still changing, was replaced by nine open and eight answered.
- **What documenting itself exposed in the tool, all fixed and tested the same day**: a unit that outgrew the budget lost its id and its doc (now a written doc keeps its unit, D-0010); `ctx relocate` was about to move a hand-corrected citation onto the wrong line (now a citation inside an edited sentence is flagged and never renumbered, D-0007); the cached decision clues survived a change of files; `relocate --verified <doc>` rewrote numbers in docs that were not named; an old Node was promised a message it could not print.
- **One manual repair**: the records of `bin/ctx.mjs` under `modules/_root.md` were deleted from `anchors.json` by hand before relocating, because they predated sentence fingerprints and would have renumbered corrected citations.
- **Still uncertain**: nobody but the author has read any of this; the Codex and `--agent-cmd` paths of `ctx analyze` have never driven a real agent; everything ran on one macOS machine (`risks.md`).

## 2026-12-20 — large repositories, by the agent that built the tool
Who: Claude, at the maintainer's request, after a scale test on Django (7,109 files, 35,209 commits) showed that the synthesis could not read 563 module docs.

- **Code**: areas (D-0012), small sibling directories packed into shared units (D-0010, reason 5), unwritten stubs removed when the partition drops them, a time and cost estimate in the analyze plan, a hint from `init` on large repositories.
- **Docs**: the five module docs were revised by three Sonnet agents following `ctx playbook map`, in parallel; the topical docs, the brief and D-0010 to D-0012 by hand. The license and CI were added earlier the same day (Q-001, Q-005).
- **Still uncertain**: no real agent has written an area doc (Q-018). The cost figures are extrapolated from one run on Express.

## 2026-12-20 — the first large run, by the agent that built the tool
Who: Claude, at the maintainer's request (Q-018).

- **Run**: `ctx analyze --model claude-sonnet-5-5 --map-model claude-haiku-5-5 --budget 5` on Django, with `tests/` and `docs/` in `.contextignore`: 149 units, 17 areas, 169 sessions, all on the first attempt; 2 h 34 min; $42.72 at list prices from the session transcripts ($29.02 Haiku mapping, $10.59 areas, $3.11 the last three steps). Nothing outside `.context/` changed; `ctx check` found no errors and 59 warnings.
- **Quality**: the brief and fourteen inferred decisions read as specific to Django; three claims checked against the code held (the cached_property deprecation, the 2048-byte cookie cap with its reason, `call_command` skipping checks).
- **What it exposed, fixed the same day**: 58 of the 59 warnings came from area agents naming module docs by shortened paths, which check reads as missing files; the area playbook and template now ask for the full path. The estimate was low (2.0 h, $36 at the middle of its range): it is now calibrated on both runs, with its own figures for area sessions and for the later sessions of a large repository.
- **Still uncertain**: one large repository, of one shape. The output stays in a scratch folder; it has not been published.

