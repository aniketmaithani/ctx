---
title: Journal
summary: Append-only log of changes to this knowledge base
type: topic
---
# Journal

Newest entries last. One entry per session that changes the memory: date, who (which agent, or which person), what changed, what is still uncertain.

## 2026-12-20 — initialized
- `ctx init` scaffolded this knowledge base. Nothing has been analysed yet.

## 2026-12-20 — finalized (agent)
- Documented `lib/`, root, `examples/`, `test/`, `.github/`, plus architecture, conventions, operations, risks, features, glossary. Wrote `BRIEF.md`.
- 8 decisions reconstructed, all inferred: 1 high (D-0008), 4 medium (D-0001, 0002, 0005, 0006), 3 low (D-0003, 0004, 0007).
- `ctx check` clean. Re-read about a dozen claims against code (handle flow, defaults, `utils.js` query parser, revert commit, publish workflow, package scripts, CI install); all held. No independent subagent review was run.
- Uncertain: why the CVE-2024-51999 patch was reverted, the publish promotion step and auth, and the rationale behind D-0003/D-0007 (20 open questions in `open-questions.md`).
