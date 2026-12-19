---
id: D-0007
title: Citations are fingerprinted: moved ones are re-pointed, changed ones block sync
summary: Sync records a fingerprint of every cited line. Later, a citation whose code moved is renumbered mechanically; one whose code was edited is flagged until someone re-reads it and says so.
type: decision
status: accepted
confidence: 
origin: deliberate
kind: architecture
affects: ["src/citations.mjs", "src/sync.mjs", "src/check.mjs", "src/status.mjs"]
decided: 2026-12-20
recorded: 2026-12-20
---
# D-0007: Citations are fingerprinted: moved ones are re-pointed, changed ones block sync

## Decision

At sync, every `path:line` and `path:a-b` citation in a live doc is fingerprinted into `.context/anchors.json` (`src/sync.mjs:173`): a hash of the line, and a hash of the line with its two neighbours; for a range, both ends and the body (`src/citations.mjs:118`, `src/citations.mjs:121`). From then on each citation is where it was, has moved, or has changed (`src/citations.mjs:127`). Moved citations are renumbered in the docs by `ctx relocate`, and by sync itself before it does anything else (`src/sync.mjs:145`). Changed ones keep their old fingerprint and stop a sync (`src/sync.mjs:149`) until someone vouches for them: `ctx relocate --verified <doc>` for one doc (`src/citations.mjs:318`), `ctx sync --verified` for all.

Each record also carries a fingerprint of every doc line that cites the code (`src/citations.mjs:166`). A number is rewritten only inside a sentence nobody has edited since the record was taken. A citation that disagrees with its record inside an edited sentence is flagged like a changed one and left exactly as written (`src/citations.mjs:276`).

## Why

1. D-0005 checks that a cited line exists. That says nothing once the file is edited: insert ten lines at the top and every citation below still resolves, to the wrong code. The first time the tool was run on itself and its code was then fixed, all 1,683 citations in its module docs still resolved; 595 of them had moved and 365 pointed at code that had been edited.
2. Most drift is mechanical and can be repaired without a model. What is left, citations whose code itself changed, is exactly the set of claims worth re-reading. Separating the two makes the expensive part small.
3. `--verified` makes the assertion explicit. Stamping a doc whose cited code changed, with nobody having looked, is how a memory goes wrong while reporting itself fresh.
4. The per-doc form exists because four of the five agents that revised a doc each said the same thing: they had re-read every flagged citation and had no way to say so short of a full sync, which an agent working on one doc among several must not run.

5. The sentence fingerprint was added the day the tool nearly corrupted its own docs. A doc had been corrected by hand after the code changed, and one corrected number happened to be a number the same doc had cited before, for a line whose text had since moved down by one. `ctx relocate --dry-run` proposed to "move" the freshly corrected citation onto the wrong line. A claim that someone has just checked must not be rewritten by a mechanism that cannot know it was checked.

Source: decided by the implementing agent (Claude) on 2026-12-20, after running the tool on its own repository. The maintainer has not reviewed it.

## Evidence

- [code] `src/citations.mjs:150`: a range whose ends are found but whose body differs counts as changed.
- [code] `src/citations.mjs:115`: a line such as `}` identifies nothing by itself, so it is only followed through its neighbours.
- [code] `src/citations.mjs:85`: `ctx relocate --since <commit|dir>` takes fingerprints from an older state of the code, for docs that were written and never synced.
- [code] `src/playbooks.mjs:155`: revising a module doc starts by re-pointing that doc's moved citations, so hand corrections start from current numbers.
- [code] `src/cli.mjs:245`: vouching for one doc rewrites no other doc.
- [code] `test/citations.test.mjs:249`: the case from reason 5, as a test.
- [code] `src/kb.mjs:69`: `anchors.json` is shared by every agent working in the repository, so writes to it are serialized.

## Alternatives

- Cite symbols instead of lines (`file#function`): needs a parser per language. Lines work for any text file.
- Quote the cited line inside the doc: bloats every doc and still needs matching.
- Map old lines to new ones through `git diff`: needs the synced commit to contain the synced state, which it normally does not (D-0006), and fails without git.

## Consequences

- `anchors.json` is committed and changes on every sync. It is written one citation per line so that a diff shows exactly which were re-anchored.
- After editing code: `ctx relocate` first, before correcting any number by hand; then re-read what it lists as changed, fix the docs, vouch and sync. The `feature` and `refresh` playbooks say so.
- Records taken before sentences were fingerprinted carry no such protection until a relocate or a sync rewrites them (`src/citations.mjs:171`).
- A citation into a file that was renamed is not followed; it becomes "file not found" in `ctx check`.
- Docs written and then left unsynced while the code changes have no fingerprints. Sync early, or keep a copy of the code as it was and use `--since`.
