---
id: D-0001
title: No runtime dependencies, and Node 18 as the floor
summary: ctx ships with no packages to install and runs on Node 18.12; everything a library would supply is written in src/util.mjs.
type: decision
status: accepted
confidence: 
origin: constraint
kind: dependency
affects: ["package.json", "src/**", "bin/**", "test/**"]
decided: 2026-12-19
recorded: 2026-12-20
---
# D-0001: No runtime dependencies, and Node 18 as the floor

## Decision

`package.json` declares no dependencies and asks only for Node 18 or later (`package.json:17`). What a library would normally supply is written in `src/util.mjs`: argument parsing (`src/util.mjs:313`), glob matching (`src/util.mjs:82`), a small frontmatter reader (`src/util.mjs:208`). The tests run on Node's built-in runner (`package.json:20`). The entry script refuses to start on an older Node, with a message that says so (`bin/ctx.mjs:4`).

## Why

1. The tool is pointed at other people's repositories and installed by cloning. With nothing to install, `node bin/ctx.mjs setup` on a fresh clone is the whole installation, and there is no lockfile to keep current and no supply chain behind a tool that reads entire codebases.
2. Agents call `ctx` from inside arbitrary projects, under whatever Node that shell provides. The machine it was built on had Node 18.12.1 as its default, so that became the floor; the suite runs on it. On 2026-12-20 the same suite also passed, unchanged, on Node 20.12, 22.23, 24.21 and 26.1.
3. What it needs from libraries is small: a frontmatter subset, globs with `**`, an option parser. Each is a few dozen lines.

Source: decided by the implementing agent (Claude) while building v0.1 on 2026-12-19 and 2026-12-20, from the maintainer's brief. The maintainer has not reviewed it.

## Evidence

- [code] `package.json:16-17`: the engines field; the file has no `dependencies` or `devDependencies` key.
- [code] `src/util.mjs:313`, `src/util.mjs:82`, `src/util.mjs:208`: the in-house replacements.
- [history] 2026-12-20: Node 8.17 cannot parse the entry script's dynamic `import()` and fails with a syntax error before the version message; anything from the first Node that parses it up to 17 gets the message. A test runs the check with a faked version number (`test/cli.test.mjs:502`).
- [absence] Searched `src/`, `bin/` and `test/` for an import that starts with neither `node:` nor `./` or `../`: none.

## Alternatives

- `commander` or `yargs`, `gray-matter`, `picomatch`: mature, and each brings an install step and transitive packages. Not tried.
- A newer Node floor, for built-ins such as `fs.globSync`: would fail in any project whose shell still has Node 18.

## Consequences

- New code imports only `node:` built-ins and local modules. Adding a package changes this decision: ask the maintainer first.
- APIs newer than Node 18.12 are off limits, among them `fs.globSync`, `readdirSync` with `recursive`, `Object.groupBy`, `Array.prototype.toSorted` and `import.meta.dirname`.
- The frontmatter reader understands a subset of YAML: scalars, inline arrays, simple lists, folded text. Docs must stay inside it, which is why the playbooks tell agents to keep frontmatter simple.
- On Node 18 `node --test` prints one line per file; run a file directly (`node test/kb.test.mjs`) to see each test.

## Changing it

Raising the floor is one line in `package.json` plus whatever simplification follows. Adding a dependency also changes installation: `ctx setup` records the path of this folder and runs it in place, so a `node_modules` directory would have to exist there.
