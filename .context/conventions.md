---
title: Conventions
summary: How the code of ctx is written, observed from the sixteen modules and the tests: naming, compute-then-render, errors as CtxError, synchronous file work, sentence-named tests, and nothing enforced by tooling
type: topic
---
# Conventions

Observed in the code as it stands. One author wrote all of it in a few days, so the conventions are uniform; "always" below means no counter-example was found.

## Layout and naming

- **One concern per module, one word per file**: `src/scan.mjs`, `src/check.mjs`, `src/sync.mjs`. Always. ES modules with the `.mjs` extension throughout (`package.json:12`).
- **Text for agents is not code.** Instructions live in `playbooks/`, doc skeletons in `templates/`, the skill in `skill/`. `src/` only fills them in (D-0002).
- **A module opens with a comment that says what it is for and what it is not.** Example: `src/check.mjs:1`. Always.
- **Function names say their role.** `cmdX` is a command handler in the CLI (`src/cli.mjs:184`). `runX` is a module's main entry and does the work (`src/sync.mjs:150`). `renderX` returns text and has no side effects (`src/status.mjs:169`). `loadX` and `saveX` read and write one JSON file (`src/kb.mjs:180`). Mostly: `computeStatus` and `captureAnchors` are the same idea under other verbs.
- **Constants are upper snake case at the top of the module** (`src/scan.mjs:10`), with a comment when the number needs a reason (`src/kb.mjs:57`).
- **Long modules are divided by banner comments** (`src/scan.mjs:386`).
- **Tests are `test/<area>.test.mjs`**; shared plumbing is in `test/helpers.mjs`.

## Code patterns

- **Compute, then render.** A command computes a plain object and a separate function turns it into text, so `--json` can print the object and tests can assert on it: `computeStatus` and `renderStatus`, `runCheck` and `renderCheck` (`src/check.mjs:243`), `about` and `renderAbout`. Always for the read commands.
- **Plain functions and plain objects.** The only class is the error type (`src/util.mjs:383`). No dependency injection; the one seam is the `probe` argument of `makeAdapter`, there for the tests (`src/analyze.mjs:47`).
- **Synchronous file and git work.** Every command reads and writes with the synchronous `fs` API and `spawnSync`. The only asynchronous code is the driver that waits on child processes (`src/analyze.mjs:77`).
- **Commands return an exit code; they do not exit.** `main` resolves to a number and the entry script sets `process.exitCode` (`bin/ctx.mjs:13`). The one `process.exit()` is the Node version check, which runs before anything is loaded.
- **Comments give the reason, not the mechanics.** Example: `src/sync.mjs:156`. Exported functions carry a short doc comment that states the contract and the return shape (`src/citations.mjs:124`).
- **Paths are repository-relative with forward slashes** in every data structure and every file `ctx` writes (`src/util.mjs:15`).
- **Files meant for version control are written in a stable order**, so that a diff shows what changed and nothing else (`src/citations.mjs:203`).
- **Nothing newer than Node 18.12.** No `fs.globSync`, no recursive `readdirSync`, no `Object.groupBy`, no `toSorted`, no `import.meta.dirname` (D-0001).

## Errors, validation, logging

- **A mistake a user can make is a `CtxError`** with a message that says what to do instead; `main` prints it as `ctx: <message>` and returns 1 (`src/cli.mjs:366`). Usage errors spell out the right form (`src/cli.mjs:251`). Always.
- **Low-level helpers return `null` rather than throw.** `git()` returns stdout or `null` (`src/util.mjs:51`); `readText` and `readJson` return `null` or a fallback for a missing or unreadable file (`src/util.mjs:33`). Callers treat `null` as "not available" and carry on. This is what makes git optional.
- **Things that must never fail a session swallow their errors on purpose**, and say so in a comment (`src/cli.mjs:190`).
- **No logging.** Output is the product: text on stdout, errors on stderr.
- **Validation of docs happens in `runCheck` and nowhere else**; other code assumes a doc may be malformed and tolerates it.

## Data access

- **Repository files are read through `indexFiles`**, which classifies before it reads; nothing opens a path from a raw listing (`src/files.mjs:296`, D-0008).
- **The knowledge base is read through `loadDocs`** (`src/kb.mjs:99`) and addressed with `kbPath`; state and config through their `load`/`save` pairs.
- **Writes go through `writeText` and `writeJson`**, which create missing folders (`src/util.mjs:39`).
- **A read-modify-write of a shared file takes a lock** (`src/kb.mjs:69`). Today that is decision ids and `anchors.json`.
- **A doc that exists is never overwritten by the tool**, only by whoever is writing it (`src/init.mjs:61`).

## Testing

- **Node's built-in runner, no libraries** (`package.json:20`).
- **A test is named with a sentence that states the behaviour**, and often the reason: `test/citations.test.mjs:163`. Always.
- **Tests run against a real repository built in a temp directory**: a small Express-style project with eight commits, a fake `.env`, an ADR and a lock file (`test/helpers.mjs:81`), filled with written docs by `fillKb` when a test needs a synced knowledge base.
- **Two levels**: functions called in-process, and the real CLI started as a child process (`test/helpers.mjs:51`). Behaviour that a user sees is asserted on the printed text.
- **The agent is replaced by a script** for end-to-end runs of `ctx analyze` (`test/stub-agent.mjs`).
- **A bug fix comes with the test that would have caught it.** The clearest example is `test/citations.test.mjs:249`.

## Change hygiene

One commit per module or doc, with a short message in the imperative that says what it adds. No changelog and no release. The version is a single field in `package.json`.

## Enforced by tooling

CI runs the tests on every push (`.github/workflows/test.yml`). Nothing is enforced by a linter, a formatter or a type checker: the repository has none of them. What the tests pin: the help text names a fixed list of options, every playbook renders with no placeholder left over, and `setup` touches only files it marked. Everything else above is habit.
