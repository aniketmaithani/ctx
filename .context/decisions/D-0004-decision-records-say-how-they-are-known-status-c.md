---
id: D-0004
title: Decision records say how they are known: status, confidence, origin
summary: A record separates the observed fact from the reconstructed reason and labels the reason: inferred records are hypotheses with a confidence; confirmed and accepted ones are binding.
type: decision
status: accepted
confidence: 
origin: deliberate
kind: product
affects: ["src/kb.mjs", "src/decisions.mjs", "templates/decision.md", "playbooks/decisions.md", "playbooks/record.md"]
decided: 2026-12-19
recorded: 2026-12-20
---
# D-0004: Decision records say how they are known: status, confidence, origin

## Decision

Beyond its text, a decision record carries a `status` (`src/kb.mjs:24`), a `confidence` (`src/kb.mjs:27`) and an `origin` (`src/kb.mjs:28`). An `inferred` record is a hypothesis reconstructed from evidence. `confirmed` (a person verified it) and `accepted` (written down when it was made) are binding (`src/kb.mjs:26`). Confidence grades the *why*, not the fact, and `high` is reserved for a reason that a commit message, comment or document states (`playbooks/decisions.md:43`). `ctx check` enforces the shape: a written inferred record needs a confidence (`src/check.mjs:111`), and `high` with nothing cited is an error (`src/check.mjs:185`).

## Why

1. The maintainer's brief: where no documentation exists, the reason behind a decision is "just a clue", and the tool should say why it was "possibly" taken and "create a sort of structure around it".
2. A reconstructed reason presented as fact is worse than none: the next agent defends an accident as if it were a rule. So the record keeps what is observed (the Decision section, cited) apart from what is guessed (ranked hypotheses), and labels the guess.
3. `origin` makes room for the unglamorous answers: the framework default, a leftover, an outside constraint, unknown.
4. Status tells an agent how much weight a record carries before it reads a word of it. Confirming one is a single command, and every change of status is appended to the record (`src/decisions.mjs:57`).

Source: decided by the implementing agent (Claude) while building v0.1 on 2026-12-19 and 2026-12-20, from the maintainer's brief. The maintainer has not reviewed it.

## Evidence

- [code] `src/bridge.mjs:22`: the weight of each status, as every agent is told at the start of every session.
- [code] `src/decisions.mjs:48`: the one place a status changes.
- [stated] The brief, quoted in reason 1.

## Alternatives

- Classic architecture decision records (context, decision, consequences; proposed, accepted, superseded): they assume the author knows the reason. That shape is kept for `accepted` records and is not enough for reconstructed ones.
- A numeric confidence: false precision. Three levels with a rule for `high` can be checked.
- Record only what is certain: loses exactly the clues the brief asks for.

## Consequences

- Only a person's word makes a record `confirmed`; `ctx decision confirm <id> --note "…"` carries it. Agents leave what they reconstruct as `inferred`.
- A reconstructed record ranks more than one hypothesis and names what would settle it.
- Superseded and rejected records are kept as history, and the code they cite is no longer checked (`src/citations.mjs:50`).
- These records about `ctx` itself are `accepted`: the reasons are first-hand. They are binding on agents until the maintainer changes them.
