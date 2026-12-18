---
id: {{id}}
title: {{title_fm}}
summary: 
type: decision
status: {{status}}
confidence: {{confidence}}
origin: {{origin}}
kind: {{kind}}
affects: []
decided: 
recorded: {{date}}
---
<!-- ctx:stub -->
# {{id}}: {{title}}

<!-- guide: Frontmatter first. `summary`: one sentence stating the decision. `affects`: globs of the code this decision governs, for example ["src/auth/**"]. `decided`: when it entered the codebase (YYYY-MM, a full date when you know it, or unknown). `kind`: architecture · data · api · dependency · infra · testing · security · performance · convention · process · product. `confidence` (inferred records only): high · medium · low — your confidence in the WHY, not in the fact. `origin`: deliberate · default · legacy · constraint · unknown. -->

## Decision
<!-- guide: What is the case in the code today, stated as fact with `path:line` citations. One short paragraph. No reasons here. -->

## Why
<!-- guide: INFERRED records — ranked hypotheses, most likely first. For each: the claim, the evidence for it, the evidence against it. Include the unglamorous candidates (the framework default, copied from a template, left over from an earlier design) and say plainly when one of those is the honest answer.
ACCEPTED or CONFIRMED records — the actual reasons, and who or what is the source. -->

## Evidence
<!-- guide: Bullets, each labelled: [code] `path:line` and what it shows · [history] commit hash, date, what changed · [stated] a quoted comment, commit message or document · [absence] what you searched for and did not find. -->

## Alternatives
<!-- guide: What else could reasonably have been done, and any trace that it was tried or rejected (a removed dependency, a reverted commit, dead code). -->

## Consequences
<!-- guide: What this obliges new code to do. What it makes easy and what it makes hard. What depends on it staying true. -->

## Changing it
<!-- guide: Blast radius, and what a migration would involve. Delete this section if it does not apply. -->

## To confirm
<!-- guide: INFERRED records only — the single question whose answer would settle the why, and who probably knows (`git shortlog -sn HEAD -- <paths>` lists the authors of the affected code). Delete this section for accepted or confirmed records. -->
