# Example: ctx on Express

This is the knowledge base that one unattended run of `ctx analyze` wrote for
[Express](https://github.com/expressjs/express) at commit
[`43fca52`](https://github.com/expressjs/express/tree/43fca52d28a422c8be48fd489cbd4f2d6152bab6) (2026-11-03).
Nothing in it was edited by hand.

Start with [`.context/BRIEF.md`](.context/BRIEF.md), the page every agent session loads, then the decision records in
[`.context/decisions/`](.context/decisions/). Citations such as `lib/application.js:169-177` refer to that Express
commit: open them at `https://github.com/expressjs/express/blob/43fca52/<path>#L<start>-L<end>`.

## The run

```
git clone https://github.com/expressjs/express && cd express
ctx init
ctx analyze --model claude-sonnet-5-5 --map-model claude-haiku-5-5
```

| | |
|---|---|
| Repository | 216 files, ~182k tokens to read, 6,186 commits |
| Sessions | 11: eight units mapped with Haiku 5.5, then synthesis, decisions and a final check with Sonnet 5.5 |
| Wall-clock time | 11.5 minutes, three units at a time |
| Tokens | Haiku: 10.4M input (91% cache reads), 208k output. Sonnet: 4.4M input (95% cache reads), 47k output |
| Cost | about **$2.95** at API list prices (Haiku $1.10, Sonnet $1.84), measured from the session transcripts |
| Result | 19 docs and 8 decision records, ~1,700 lines; `ctx check`: 1,528/1,528 file citations and 173/173 commits verified |

All eight decisions are `inferred`, most with low or medium confidence: Express's history rarely says why. Twenty
questions the code could not answer are in [`.context/open-questions.md`](.context/open-questions.md).

## What to look at

- **[D-0004](.context/decisions/D-0004-keep-the-cve-2024-51999-patch-reverted-extended.md)**: a security patch that was
  merged and reverted on the same day, found from history; the record says plainly that the reason is unknown and
  ranks three hypotheses.
- **[D-0008](.context/decisions/D-0008-derive-npm-dist-tag-from-package-version-in-the.md)**: the one decision rated
  `high`, because the workflow file states its reason.
- **The "Watch out" section of the brief**: the things a newcomer, or an agent, gets wrong first.

`.npmrc` was listed as a secret file by name and never opened.
