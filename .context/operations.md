---
title: Operations
summary: How to install, run and test ctx itself: Node 18 or later, no install step, `node bin/ctx.mjs setup` for the launcher and the skill, `npm test` for the suite; no build, no release process, no CI
type: topic
covers: ["package.json", "bin/**", ".gitignore", ".github/**"]
---
# Operations

Every command below is defined in this repository; where it is defined is cited. None of them needs the network.

## Prerequisites

- **Node 18 or later** (`package.json:17`). The entry script refuses to start on anything older (`bin/ctx.mjs:4`). Developed on 18.12.1; the suite also passes on 20, 22, 24 and 26.
- **git**, optional. Without it `ctx` still scans and scaffolds, but there is no history to mine. The test suite does need git.
- **macOS or Linux.** The launchers are `sh` scripts.
- For `ctx analyze` only: the `claude` or `codex` CLI.

## Setup

There is nothing to install and no lock file: the package has no dependencies.

```
node bin/ctx.mjs setup        # launcher into ~/.local/bin, /ctx skill for Claude Code and Codex
node bin/ctx.mjs setup --uninstall
```

`setup` prints every file it wrote or skipped (`src/setup.mjs:35`). The launcher and the installed skill contain this folder's absolute path: run `setup` again after moving the checkout, and after editing `skill/ctx/SKILL.md`, since the installed skill is a rendered copy. `npm link` also works, through the `bin` field (`package.json:14`).

## Run

```
node bin/ctx.mjs <command>    # from a checkout, no setup needed
ctx <command>                 # once the launcher is installed
ctx help                      # every command and option
```

`ctx` applies to the nearest enclosing directory that has a `.context/`, else the git toplevel, else the current directory; `--root <dir>` and `--here` override that (`src/cli.mjs:89`). `CTX_DEBUG=1` prints a stack trace for unexpected failures.

To try it without touching a real project, run it against a scratch directory: `ctx --root /path/to/copy init`.

## Test

```
npm test                              # all seven files (package.json: node --test test/*.test.mjs)
node test/citations.test.mjs          # one file, with every test listed
node --test-name-pattern="sync refuses" test/citations.test.mjs   # the tests whose name matches
```

On Node 18 `node --test` prints one line per file, so run a file directly to see which test failed. The suite takes about 20 seconds; most of that is `test/cli.test.mjs` and `test/kb.test.mjs`, which start the CLI as a child process many times. It needs git and a writable temp directory, creates its fixture repositories there and removes them at exit (`test/helpers.mjs:16`). It does not need the network, and no test starts a real agent: `test/stub-agent.mjs` stands in.

To run under another Node version: `PATH="$HOME/.nvm/versions/node/<version>/bin:$PATH" node --test test/*.test.mjs`.

## Build and release

There is no build step: the launcher runs the source in place. There is no release process either. The package is marked private (`package.json:4`), is not published, and is MIT-licensed (`LICENSE`); the version is `package.json:3` and nothing bumps it.

## Environment variables

| Name | Purpose | Read in | Required |
|---|---|---|---|
| `CTX_CMD` | How playbooks spell the `ctx` command. `ctx analyze` sets it for its agents | `src/playbooks.mjs:26` | no |
| `CTX_DEBUG` | Print a stack trace instead of a one-line error | `bin/ctx.mjs:12` | no |
| `NO_COLOR` | Turn colour off; it is off anyway when stdout is not a terminal | `src/util.mjs:338` | no |
| `PATH` | To find `ctx`, `claude`, `codex` and `git` | `src/setup.mjs:20` | yes |

The scan of this repository lists more names (`DATABASE_URL`, `JWT_SECRET`, `PORT` and others). Those belong to the fixture project that the tests build, not to `ctx`.

## CI

GitHub Actions runs `npm test` on every push to `main` and every pull request, on Ubuntu and macOS with Node 18, 20, 22 and 24 (`.github/workflows/test.yml`). There is no other job: nothing lints, builds or publishes.

## Troubleshooting

- **`ctx: no knowledge base found in <dir>`**: the command was run outside a repository that has `.context/`. Run `ctx init` there, or pass `--root`.
- **`ctx sync` says "Not synced"**: either `ctx check` has errors, listed above the message, or citations point at code that was edited. For the second case re-read what it lists, then `ctx sync --verified`.
- **`ctx` runs an old checkout, or is not found by an agent**: the launcher holds an absolute path. Run `node bin/ctx.mjs setup` from the checkout you mean.
- **The `/ctx` skill does not reflect an edit to `skill/ctx/SKILL.md`**: run `setup` again.
- **A stale lock**: a `decision.lock` or `anchors.lock` directory left in the cache folder by a killed process is taken over after ten seconds (`src/kb.mjs:57`). Deleting `.context/.cache/` is always safe.
