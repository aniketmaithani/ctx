import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { runInit } from '../src/init.mjs';
import { runCheck, parseCitation } from '../src/check.mjs';
import { runSync } from '../src/sync.mjs';
import { computeStatus, isClean, isBlank, renderStatus, renderHook } from '../src/status.mjs';
import { writeBridges, inlineBrief, upsertBlock, removeBlock, BEGIN, END } from '../src/bridge.mjs';
import { newDecision, setDecisionStatus, about, renderAbout, renderDecisionList } from '../src/decisions.mjs';
import { loadDocs, loadState, loadConfig, saveConfig, countQuestions, listDecisions } from '../src/kb.mjs';
import { parseFrontmatter } from '../src/util.mjs';
import { renderPlaybook } from '../src/playbooks.mjs';
import { makeFixture, cloneDir, fillKb, write, read, has, writeDoc, commit, tmpDir, ctx, CTX } from './helpers.mjs';

/** A fixture whose knowledge base is written and synced. Built once, then copied for each test. */
let readyTemplate = null;
function ready() {
  if (!readyTemplate) {
    const fx = makeFixture();
    runInit(fx.root);
    fillKb(fx.root, fx.shas);
    const sync = runSync(fx.root);
    assert.equal(sync.ok, true, JSON.stringify(sync.check && sync.check.errors));
    readyTemplate = { ...fx, sync };
  }
  return { ...readyTemplate, root: cloneDir(readyTemplate.root) };
}
const docState = (s, rel) => s.docs.find((d) => d.rel === rel).state;
const messages = (list) => list.map((f) => `${f.doc}: ${f.msg}`).join('\n');

// ---------- init ----------

test('init scaffolds the whole knowledge base and touches nothing else', () => {
  const { root } = makeFixture();
  const before = read(root, 'CLAUDE.md');
  const r = runInit(root);
  assert.equal(r.fresh, true);
  for (const f of ['BRIEF.md', 'INDEX.md', 'overview.md', 'architecture.md', 'features.md', 'conventions.md', 'operations.md', 'harness.md', 'glossary.md', 'risks.md', 'open-questions.md', 'journal.md', 'modules/_root.md', 'decisions/README.md', 'config.json', '.gitignore', '.cache/scan.json', '.cache/signals.json']) {
    assert.ok(has(root, `.context/${f}`), `.context/${f} should exist`);
  }
  assert.equal(read(root, '.context/.gitignore').includes('.cache/'), true);
  assert.equal(read(root, 'CLAUDE.md'), before, 'init must not touch CLAUDE.md');
  assert.equal(has(root, 'AGENTS.md'), false, 'no bridge until there is a brief worth loading');
  const s = computeStatus(root);
  assert.equal(isBlank(s), true);
  assert.match(renderStatus(s, { plain: true }), /ctx playbook init/);
  assert.match(renderHook(s), /not written yet/);
  assert.deepEqual(runCheck(root).errors, [], 'a freshly scaffolded knowledge base passes check');
});

test('init is idempotent and never overwrites a written doc', () => {
  const { root, shas } = makeFixture();
  runInit(root);
  fillKb(root, shas);
  const mine = read(root, '.context/overview.md');
  fs.rmSync(path.join(root, '.context/glossary.md'));
  const again = runInit(root);
  assert.equal(again.fresh, false);
  assert.deepEqual(again.created, ['glossary.md'], 'only the missing doc is re-scaffolded');
  assert.equal(read(root, '.context/overview.md'), mine);
});

test('init adds a stub only for code that no module doc covers yet', () => {
  const root = tmpDir();
  for (const d of ['api', 'web']) for (let i = 0; i < 4; i++) write(root, `${d}/f${i}.js`, `// ${d} ${i}\n` + 'export const x = 1;\n'.repeat(120));
  const r = runInit(root, { unitTokens: 3000 });
  assert.deepEqual(r.scan.units.map((u) => u.id), ['api', 'web']);
  writeDoc(root, 'modules/api.md', { frontmatter: { title: 'api', summary: 'API', type: 'module', unit: 'api', covers: ['api/**', 'jobs/**'] }, body: '# api' });
  for (let i = 0; i < 4; i++) write(root, `jobs/j${i}.js`, 'export const j = 1;\n'.repeat(120));
  for (let i = 0; i < 4; i++) write(root, `cli/c${i}.js`, 'export const c = 1;\n'.repeat(120));
  const again = runInit(root);
  assert.deepEqual(again.created, ['modules/cli.md'], 'jobs/ is already covered by modules/api.md; only cli/ is new');
  assert.equal(loadConfig(root).unit_tokens, 3000, 'the unit size chosen at init is remembered');
});

test('init --local keeps the memory out of version control for this clone', () => {
  const { root, shas } = makeFixture();
  const r = runInit(root, { local: true });
  assert.equal(r.excluded, true);
  const exclude = read(root, '.git/info/exclude');
  assert.match(exclude, /^\.context\/$/m);
  assert.match(exclude, /^CLAUDE\.local\.md$/m);
  fillKb(root, shas);
  const sync = runSync(root);
  assert.equal(sync.ok, true);
  assert.equal(has(root, 'AGENTS.md'), false, 'local mode never creates tracked files');
  assert.ok(!read(root, 'CLAUDE.md').includes(BEGIN));
  assert.match(read(root, 'CLAUDE.local.md'), /@\.context\/BRIEF\.md/);
});

// ---------- check ----------

test('parseCitation tells paths from everything else in backticks', () => {
  assert.deepEqual(parseCitation('src/a.js:12'), { path: 'src/a.js', line: 12, end: null, isDir: false, hasSlash: true, hasExt: true });
  assert.equal(parseCitation('src/a.js:12-30').end, 30);
  assert.equal(parseCitation('./src/a.js').path, 'src/a.js');
  assert.equal(parseCitation('src/auth/').isDir, true);
  for (const notPath of ['npm test', 'git log --oneline', 'createSession()', '--force', 'src/**/*.js', 'https://example.com/a.js', '@scope/pkg', '~/.claude', 'KEY=value', 'a, b', 'path:line', '$HOME/x', 'Foo<Bar>']) {
    assert.equal(parseCitation(notPath), null, notPath);
  }
});

test('check passes a knowledge base whose citations all resolve', () => {
  const { root, shas } = makeFixture();
  runInit(root);
  fillKb(root, shas);
  const r = runCheck(root);
  assert.deepEqual(r.errors, [], messages(r.errors));
  assert.deepEqual(r.warnings, [], messages(r.warnings));
  assert.ok(r.stats.citations >= 10);
  assert.equal(r.stats.citations, r.stats.citations_ok);
  assert.equal(r.stats.commits, 2);
  assert.equal(r.stats.commits_ok, 2);
});

test('check catches claims that point at nothing', () => {
  const { root, shas } = makeFixture();
  runInit(root);
  fillKb(root, shas);
  writeDoc(root, 'architecture.md', {
    frontmatter: { title: 'Architecture', summary: 'x', type: 'topic' },
    body: [
      '# Architecture',
      'Requests are validated in `src/middleware/validate.js:14`.',          // error: no such file
      'The pool is created at `src/db/pool.js:400`.',                        // error: past the end of the file
      'Routes live in `src/routes/` and `src/api/v1/`.',                     // warning + ok
      'History: `deadbeef1234` introduced it.',                              // error: not a commit
      'See [the overview](overview.md) and [a missing doc](nope.md).',       // error: broken link
      'The limit is set in `pool.js:4`, and in `sesion.js:2`.',              // errors: a bare file name cannot be verified
      'Backwards: `src/db/pool.js:5-2`.',                                    // error: not a range
      '```',
      'ignored inside a fence: `src/also/missing.js:1`',
      '```',
      'Not citations: `npm test`, `createPool()`, `src/**/*.js`, `express-session`, `db.internal:5432`, `localhost:3000`.',
    ].join('\n'),
  });
  const r = runCheck(root);
  const errs = messages(r.errors);
  const warns = messages(r.warnings);
  assert.match(errs, /architecture\.md: `src\/middleware\/validate\.js:14` — file not found/);
  assert.match(errs, /architecture\.md: `src\/db\/pool\.js:400` — the file has 6 lines/, 'a line that does not exist is an error, not a warning');
  assert.match(errs, /architecture\.md: `deadbeef1234` — not a commit in this repository/, 'a made-up commit is an error in any doc');
  assert.match(errs, /architecture\.md: broken link → nope\.md/);
  assert.match(errs, /`pool\.js:4` — cite the path from the repository root so it can be verified \(src\/db\/pool\.js\)/);
  assert.match(errs, /`sesion\.js:2` — file not found/, 'a mistyped bare file name is caught too');
  assert.match(errs, /`src\/db\/pool\.js:5-2` — not a valid line range/);
  assert.equal(r.errors.length, 7, errs);
  assert.match(warns, /`src\/routes\/` — path not found/);
  assert.equal(r.warnings.length, 1, warns);
  assert.equal(r.errors.find((e) => /validate/.test(e.msg)).line, 7, 'findings carry the line of the doc they were found on');
});

test('check leaves the past alone: the journal and retired decisions may cite code that is gone', () => {
  const { root, shas } = makeFixture();
  runInit(root);
  fillKb(root, shas);
  writeDoc(root, 'journal.md', { frontmatter: { title: 'Journal', summary: 'log', type: 'topic' }, body: '# Journal\n\n## 2023-05-20\n- JWT signing lived in `src/auth/jwt.js:2` (commit `' + shas.jwt.slice(0, 10) + '`).' });
  const old = { id: 'D-0002', title: 'Sign tokens with JWT', summary: 's', type: 'decision', origin: 'default', kind: 'security', affects: ['src/auth/**'] };
  const body = '# D-0002\n\n## Evidence\n- [code] `src/auth/jwt.js:2`\n- [history] `0123456789abcdef`';
  writeDoc(root, 'decisions/D-0002-sign-tokens-with-jwt.md', { frontmatter: { ...old, status: 'superseded', superseded_by: 'D-0001' }, body });
  let r = runCheck(root);
  assert.deepEqual(messages(r.errors), 'decisions/D-0002-sign-tokens-with-jwt.md: `0123456789abcdef` — not a commit in this repository; if it was never meant as one, take it out of backticks', 'history is checked against git; deleted files are not held against it');
  writeDoc(root, 'decisions/D-0002-sign-tokens-with-jwt.md', { frontmatter: { ...old, status: 'inferred', confidence: 'low' }, body });
  r = runCheck(root);
  assert.match(messages(r.errors), /D-0002-sign-tokens-with-jwt\.md: `src\/auth\/jwt\.js:2` — file not found/, 'the same citation in a live record is an error');
});

test('check holds decision records to a higher standard', () => {
  const { root, shas } = makeFixture();
  runInit(root);
  fillKb(root, shas);
  const base = { title: 'T', summary: 's', type: 'decision', origin: 'unknown', kind: 'api', affects: ['src/api/**'] };
  writeDoc(root, 'decisions/D-0002-fake-commit.md', { frontmatter: { ...base, id: 'D-0002', status: 'inferred', confidence: 'medium' }, body: '# D-0002\n\n## Evidence\n- [history] `abcdef1234567` did it, see `src/api/v1/orders.js:4`' });
  writeDoc(root, 'decisions/D-0003-high-without-evidence.md', { frontmatter: { ...base, id: 'D-0003', status: 'inferred', confidence: 'high' }, body: '# D-0003\n\n## Evidence\nIt is obviously for scalability.' });
  writeDoc(root, 'decisions/D-0004-bad-fields.md', { frontmatter: { ...base, id: 'D-0009', status: 'probably', confidence: 'certain' }, body: '# D-0004\n\n## Evidence\n- `src/api/v2/orders.js:7`' });
  writeDoc(root, 'decisions/D-0005-no-confidence.md', { frontmatter: { ...base, id: 'D-0005', status: 'inferred' }, body: '# D-0005\n\n## Evidence\n- `src/api/v2/orders.js:7`' });
  writeDoc(root, 'decisions/D-0006-accepted.md', { frontmatter: { ...base, id: 'D-0006', status: 'accepted', affects: [] }, body: '# D-0006\n\nDecided with the user today.' });
  const r = runCheck(root);
  const errs = messages(r.errors);
  assert.match(errs, /D-0002-fake-commit\.md: `abcdef1234567` — not a commit/);
  assert.match(errs, /D-0003-high-without-evidence\.md: `confidence: high` with no cited evidence/);
  assert.match(errs, /D-0004-bad-fields\.md: `id` D-0009 does not match the file name/);
  assert.match(errs, /D-0004-bad-fields\.md: `status` must be one of/);
  assert.match(errs, /D-0005-no-confidence\.md: an inferred decision needs `confidence`/);
  assert.ok(!/D-0006/.test(errs), 'an accepted decision needs neither confidence nor citations');
  const warns = messages(r.warnings);
  assert.match(warns, /D-0006-accepted\.md: `affects` is empty/);
  assert.match(warns, /D-0006-accepted\.md: no "## Evidence" section/);
  assert.ok(!/D-0001/.test(errs + warns), 'the well-formed record stays clean');
});

test('check refuses secrets and flags leftovers', () => {
  const { root, shas } = makeFixture();
  runInit(root);
  fillKb(root, shas);
  writeDoc(root, 'operations.md', {
    frontmatter: { title: 'Operations', summary: 's', type: 'topic', covers: ['package.json'] },
    body: '# Operations\n\nConnect with postgres://shop:hunter2hunter2@db.internal/shop\n\nAWS key AKIAIOSFODNN7EXAMPLE\n\nSet `DATABASE_URL` and `SESSION_SECRET` (names only are fine).\n\n<!-- guide: leftover -->',
  });
  writeDoc(root, 'modules/_root.md', { frontmatter: { title: 'Root', type: 'module', unit: '_root' }, body: '# Root' });
  // A secret in the frontmatter would be copied into the index by sync; one inside a code block is still a leak.
  writeDoc(root, 'glossary.md', { frontmatter: { title: 'Glossary', summary: 'token: "ghp_0123456789abcdefghijklmnopqrstuvwxyzAB"', type: 'topic' }, body: '# Glossary\n\n```\n-----BEGIN RSA PRIVATE KEY-----\n```\nSlack: xoxb-1234567890-abcdefghij. Key: sk-abcdefghijklmnopqrstuvwx.' });
  const r = runCheck(root);
  const errs = messages(r.errors);
  assert.match(errs, /operations\.md: possible URL with an embedded password/);
  assert.match(errs, /operations\.md: possible AWS access key id/);
  assert.match(errs, /modules\/_root\.md: `covers` is empty/);
  assert.match(errs, /glossary\.md: possible GitHub token/);
  assert.match(errs, /glossary\.md: possible private key/);
  assert.match(errs, /glossary\.md: possible Slack token/);
  assert.match(errs, /glossary\.md: possible API secret key/);
  assert.equal(r.errors.find((e) => /GitHub token/.test(e.msg)).line, 3, 'found in the frontmatter');
  const warns = messages(r.warnings);
  assert.match(warns, /operations\.md: 1 leftover template guide comment/);
  assert.match(warns, /modules\/_root\.md: frontmatter has no `summary`/);
  assert.match(warns, /modules\/_root\.md: `coverage` should say how much of the unit was read: full \| partial/);
});

test('a doc may talk about the markers without being mistaken for a template', () => {
  const { root, shas } = makeFixture();
  runInit(root);
  fillKb(root, shas);
  writeDoc(root, 'conventions.md', {
    frontmatter: { title: 'Conventions', summary: 'How docs are written here', type: 'topic' },
    body: '# Conventions\n\nA stub carries `<!-- ctx:stub -->` on its own line and `<!-- guide: … -->` comments in each section.\n\n```md\n<!-- ctx:stub -->\n<!-- guide: an example -->\n```',
  });
  const doc = loadDocs(root).find((d) => d.rel === 'conventions.md');
  assert.equal(doc.stub, false, 'quoting the marker, inline or in a code block, does not make a doc a stub');
  assert.ok(!/conventions\.md/.test(messages(runCheck(root).warnings)), 'and the quoted guide comment is not a leftover');
  write(root, '.context/conventions.md', read(root, '.context/conventions.md').replace('# Conventions', '<!-- ctx:stub -->\n# Conventions'));
  assert.equal(loadDocs(root).find((d) => d.rel === 'conventions.md').stub, true);
});

test('check warns when the brief outgrows its budget and refuses when it outgrows the limit', () => {
  const { root, shas } = makeFixture();
  runInit(root);
  fillKb(root, shas);
  const brief = (n) => writeDoc(root, 'BRIEF.md', { frontmatter: { title: 'b', type: 'brief' }, body: '# b\n' + '- a rule\n'.repeat(n).trimEnd() });
  brief(125); // 4 lines of frontmatter + title + 125 = 130: exactly on budget
  let r = runCheck(root);
  assert.ok(!/BRIEF/.test(messages(r.warnings) + messages(r.errors)), 'a trailing newline is not counted as a line');
  brief(126);
  r = runCheck(root);
  assert.match(messages(r.warnings), /BRIEF\.md: the brief is loaded into every session — keep it within 130 lines \/ 7000 bytes \(now 131 lines/);
  brief(196);
  assert.match(messages(runCheck(root).errors), /BRIEF\.md: the brief is loaded into every session and is over the limit of 200 lines \/ 12000 bytes \(now 201 lines/);
  writeDoc(root, 'BRIEF.md', { frontmatter: { title: 'b', type: 'brief' }, body: '# b\n' + ('x'.repeat(99) + '\n').repeat(75) });
  assert.match(messages(runCheck(root).warnings), /BRIEF\.md: .*keep it within/, 'the byte budget counts on its own');
});

// ---------- sync + status ----------

test('sync stamps the baseline, regenerates the indexes and wires the brief into the agent files', () => {
  const { root, sync } = ready();
  assert.equal(sync.stamped, 13, 'module + 8 topical + brief + decision, and the two logs');
  const state = loadState(root);
  assert.match(state.commit, /^[0-9a-f]{40}$/);
  assert.equal(state.docs['modules/_root.md'].files, 14);
  assert.equal(state.docs['decisions/D-0001-use-server-side-sessions.md'].files, 1);
  assert.equal(state.docs['BRIEF.md'].whole, true);
  assert.deepEqual(Object.keys(state.docs['journal.md']), ['text'], 'a log tracks no code, but its own text is stamped');

  const index = read(root, '.context/INDEX.md');
  assert.match(index, /\| `_root` \| Orders API: Express app.*\| D-0001 \| \[modules\/_root\.md\]/);
  assert.match(index, /1 records: 0 binding \(confirmed or accepted\), 1 inferred/);
  assert.match(index, /1 open, 1 answered/);
  const log = read(root, '.context/decisions/README.md');
  assert.match(log, /\| \[D-0001\]\(D-0001-use-server-side-sessions\.md\) \| Use server-side sessions instead of JWT \| inferred \| high \| deliberate \| security \| `src\/auth\/\*\*` \|/);

  // AGENTS.md is created with the brief inlined; the existing CLAUDE.md gains an import and keeps its own text.
  const agents = read(root, 'AGENTS.md');
  assert.ok(agents.startsWith(BEGIN) && agents.trimEnd().endsWith(END));
  assert.match(agents, /## Project memory/);
  assert.match(agents, /### Rules\n- Keep sessions server-side \(D-0001\)\./, 'brief headings are demoted one level inside AGENTS.md');
  assert.ok(!agents.includes('# shop-api\n'), 'the brief title is dropped');
  const claude = read(root, 'CLAUDE.md');
  assert.ok(claude.startsWith('# shop-api\n\nRun `npm test` before committing.\n'));
  assert.match(claude, /@\.context\/BRIEF\.md/);
  assert.deepEqual(sync.bridges.map((b) => `${b.file}: ${b.action}`), ['AGENTS.md: created', 'CLAUDE.md: block added']);

  const s = computeStatus(root);
  assert.equal(isClean(s), true, renderStatus(s, { plain: true }));
  assert.equal(s.totals.fresh, s.totals.docs);
  assert.match(renderHook(s), /in sync with the code: 12 docs, 1 decision record \(0 binding\)/);
  assert.deepEqual(runCheck(root).errors, [], 'the generated indexes and bridges pass check too');
});

test('sync is stable: running it again changes nothing and nothing looks stale', () => {
  const { root } = ready();
  const agents = read(root, 'AGENTS.md');
  const again = runSync(root);
  assert.deepEqual(again.bridges.map((b) => b.action), ['unchanged', 'unchanged']);
  assert.equal(read(root, 'AGENTS.md'), agents);
  assert.equal(isClean(computeStatus(root)), true, 'writing the bridge block must not make harness.md (which covers CLAUDE.md) stale');
});

test('sync refuses to stamp a knowledge base that fails check, unless forced', () => {
  const { root } = ready();
  const before = loadState(root).synced_at;
  writeDoc(root, 'features.md', { frontmatter: { title: 'Features', summary: 's', type: 'topic' }, body: '# Features\n\nExports are built in `src/export/csv.js:10`.' });
  const r = runSync(root);
  assert.equal(r.ok, false);
  assert.match(messages(r.check.errors), /file not found/);
  assert.equal(loadState(root).synced_at, before, 'state is untouched');
  assert.equal(runSync(root, { force: true }).ok, true);
});

test('status: editing code marks exactly the docs that cover it', () => {
  const { root } = ready();
  write(root, 'src/auth/session.js', read(root, 'src/auth/session.js').replace('resave: true', 'resave: false'));
  const s = computeStatus(root);
  assert.equal(docState(s, 'modules/_root.md'), 'stale');
  assert.deepEqual(s.docs.find((d) => d.rel === 'modules/_root.md').changed, ['src/auth/session.js']);
  assert.equal(docState(s, 'operations.md'), 'fresh', 'covers package.json and CI only');
  assert.equal(docState(s, 'harness.md'), 'fresh');
  for (const whole of ['BRIEF.md', 'overview.md', 'architecture.md', 'features.md', 'conventions.md', 'glossary.md', 'risks.md']) assert.equal(docState(s, whole), 'review', whole);
  assert.equal(docState(s, 'journal.md'), 'fresh');
  assert.equal(docState(s, 'open-questions.md'), 'fresh');
  const d = s.decisions.find((x) => x.id === 'D-0001');
  assert.equal(d.state, 'stale');
  assert.equal(s.totals.decisions_to_recheck, 1);
  assert.deepEqual(s.changed_files, ['src/auth/session.js']);
  assert.equal(isClean(s), false);

  const text = renderStatus(s, { plain: true });
  assert.match(text, /STALE — covered code changed since last sync\n\s+modules\/_root\.md\s+1 file changed: src\/auth\/session\.js/);
  assert.match(text, /TO REVIEW — whole-repo docs; 1 file changed/);
  assert.match(text, /DECISIONS TO RE-CHECK[^\n]*\n\s+D-0001\s+\[inferred\]/);
  assert.match(text, /ctx playbook refresh/);
  const hook = renderHook(s);
  assert.match(hook, /1 stale: modules\/_root\.md/);
  assert.match(hook, /1 decision\(s\) to re-check/);

  // Reverting the edit makes everything fresh again without a sync: freshness is content, not timestamps.
  write(root, 'src/auth/session.js', read(root, 'src/auth/session.js').replace('resave: false', 'resave: true'));
  assert.equal(isClean(computeStatus(root)), true);
});

test('status: a change outside a decision\'s scope does not flag it', () => {
  const { root } = ready();
  write(root, 'package.json', read(root, 'package.json').replace('"1.2.0"', '"1.3.0"'));
  const s = computeStatus(root);
  assert.equal(docState(s, 'operations.md'), 'stale');
  assert.equal(s.decisions.find((x) => x.id === 'D-0001').state, 'fresh');
  assert.equal(s.totals.decisions_to_recheck, 0);
});

test('status: new, deleted and uncovered code', () => {
  const { root } = ready();
  // Narrow the module doc to src/**, then sync: the rest of the repository is now undocumented.
  const doc = read(root, '.context/modules/_root.md').replace('covers: ["**"]', 'covers: ["src/**"]');
  write(root, '.context/modules/_root.md', doc);
  runSync(root);
  let s = computeStatus(root);
  assert.equal(s.undocumented.length, 1);
  assert.equal(s.undocumented[0].id, '_root');
  assert.equal(s.undocumented[0].doc_exists, true);
  assert.ok(s.undocumented[0].sample.includes('.env.example'));
  assert.ok(!s.undocumented[0].sample.includes('AGENTS.md'), 'an AGENTS.md that holds only the ctx block is generated output, not code to document');
  assert.equal(s.uncovered_files, 8);
  assert.match(renderStatus(s, { plain: true }), /UNDOCUMENTED — code no module doc covers/);
  assert.equal(isClean(s), false);

  write(root, 'src/payments/stripe.js', 'module.exports = {};\n');
  fs.rmSync(path.join(root, 'src/legacy/report.js'));
  s = computeStatus(root);
  assert.equal(docState(s, 'modules/_root.md'), 'stale');
  assert.deepEqual(s.docs.find((d) => d.rel === 'modules/_root.md').changed, ['src/legacy/report.js', 'src/payments/stripe.js'], 'an added and a deleted file both count as changes');
});

test('status: falls back to git when the local baseline is missing (a fresh clone)', () => {
  const { root } = ready();
  commit(root, 'Add project memory', '2024-03-03');
  fs.rmSync(path.join(root, '.context/.cache'), { recursive: true });
  assert.equal(isClean(computeStatus(root)), true, 'digests live in the committed state.json, so a clone needs no cache');
  write(root, 'src/db/pool.js', read(root, 'src/db/pool.js').replace('max: 10', 'max: 5'));
  const s = computeStatus(root);
  assert.equal(docState(s, 'modules/_root.md'), 'stale');
  assert.ok(s.docs.find((d) => d.rel === 'modules/_root.md').changed.includes('src/db/pool.js'), 'changed files come from git diff against the synced commit');
  assert.equal(s.behind, 1);
});

test('sync says so when it stamps a doc whose code changed but whose text did not', () => {
  const { root } = ready();
  write(root, 'package.json', read(root, 'package.json').replace('"1.2.0"', '"1.3.0"'));
  const r = runSync(root);
  assert.deepEqual(r.unedited.sort(), ['modules/_root.md', 'operations.md']);
  write(root, 'package.json', read(root, 'package.json').replace('"1.3.0"', '"1.4.0"'));
  write(root, '.context/operations.md', read(root, '.context/operations.md') + '\nVersion bumped to 1.4.0.\n');
  assert.deepEqual(runSync(root).unedited, ['modules/_root.md'], 'an edited doc is not reported');
});

test('questions are counted from checkboxes, ignoring the template guide', () => {
  const { root, shas } = makeFixture();
  runInit(root);
  assert.deepEqual(countQuestions(root), { open: 0, answered: 0 });
  fillKb(root, shas);
  assert.deepEqual(countQuestions(root), { open: 1, answered: 1 });
});

// ---------- bridges ----------

test('bridge block: insert, replace in place, remove — the rest of the file is never disturbed', () => {
  const own = '# My rules\n\nAlways run the tests.\n';
  const one = upsertBlock(own, `${BEGIN}\nv1\n${END}`);
  assert.equal(one, `# My rules\n\nAlways run the tests.\n\n${BEGIN}\nv1\n${END}\n`);
  const moved = `intro\n\n${BEGIN}\nv1\n${END}\n\noutro\n`;
  assert.equal(upsertBlock(moved, `${BEGIN}\nv2\n${END}`), `intro\n\n${BEGIN}\nv2\n${END}\n\noutro\n`);
  assert.equal(removeBlock(one), own);
  assert.equal(removeBlock(`${BEGIN}\nv1\n${END}\n`), '');
  assert.equal(removeBlock(own), own);
});

test('inlineBrief demotes headings, drops the title and comments, leaves code fences alone', () => {
  const out = inlineBrief('---\ntitle: x\n---\n# Title\n\nIntro.\n\n<!-- note -->\n## Commands\n```sh\n# not a heading\nnpm test\n```\n### Deep\n');
  assert.equal(out, 'Intro.\n\n### Commands\n```sh\n# not a heading\nnpm test\n```\n#### Deep');
});

test('bridges follow the configured policy', () => {
  const { root } = ready();
  // CLAUDE.md that imports AGENTS.md needs no block of its own.
  write(root, 'CLAUDE.md', '# shop-api\n\n@AGENTS.md\n');
  let r = writeBridges(root);
  assert.ok(!read(root, 'CLAUDE.md').includes(BEGIN));
  assert.ok(read(root, 'AGENTS.md').includes(BEGIN));

  // Turning the AGENTS.md bridge off removes the block (and the file, if ctx created it and nothing else is in it).
  const cfg = loadConfig(root);
  saveConfig(root, { ...cfg, bridges: { agents_md: false, claude_md: true } });
  r = writeBridges(root);
  assert.equal(has(root, 'AGENTS.md'), false);
  assert.match(read(root, 'CLAUDE.md'), /@\.context\/BRIEF\.md/);

  r = writeBridges(root, { remove: true });
  assert.deepEqual(r.map((b) => `${b.file}: ${b.action}`), ['CLAUDE.md: removed block']);
  assert.equal(read(root, 'CLAUDE.md'), '# shop-api\n\n@AGENTS.md\n');
});

test('without a CLAUDE.md, only AGENTS.md is written (Claude Code reads it natively)', () => {
  const { root, shas } = makeFixture();
  fs.rmSync(path.join(root, 'CLAUDE.md'));
  runInit(root);
  fillKb(root, shas);
  writeDoc(root, 'harness.md', { frontmatter: { title: 'Harness', summary: 'No agent harness', type: 'topic' }, body: '# Harness\n\nNone.' });
  const r = runSync(root);
  assert.equal(r.ok, true);
  assert.deepEqual(r.bridges.map((b) => `${b.file}: ${b.action}`), ['AGENTS.md: created']);
  assert.equal(has(root, 'CLAUDE.md'), false);
});

// ---------- decisions ----------

test('decision ids are allocated in sequence and the template is filled in', () => {
  const { root } = makeFixture();
  runInit(root);
  const a = newDecision(root, 'Keep v1 and v2 side by side: why?', { kind: 'api', confidence: 'low', origin: 'legacy' });
  const b = newDecision(root, 'Adopt vitest', { status: 'accepted', kind: 'testing' });
  assert.equal(a.id, 'D-0001');
  assert.equal(b.id, 'D-0002');
  assert.equal(a.rel, 'decisions/D-0001-keep-v1-and-v2-side-by-side-why.md');
  const fm = parseFrontmatter(read(root, `.context/${a.rel}`));
  assert.deepEqual(fm.errors, []);
  assert.equal(fm.data.title, 'Keep v1 and v2 side by side: why?', 'a title with a colon survives the frontmatter');
  assert.equal(fm.data.status, 'inferred');
  assert.equal(fm.data.confidence, 'low');
  assert.equal(fm.data.origin, 'legacy');
  assert.match(fm.data.recorded, /^\d{4}-\d\d-\d\d$/);
  assert.equal(parseFrontmatter(read(root, `.context/${b.rel}`)).data.status, 'accepted');
  assert.throws(() => newDecision(root, 'x', { kind: 'vibes' }), /--kind must be one of/);
  assert.throws(() => newDecision(root, '   '), /needs a title/);
  const list = listDecisions(loadDocs(root));
  assert.deepEqual(list.map((d) => [d.id, d.stub]), [['D-0001', true], ['D-0002', true]]);
  assert.deepEqual(runCheck(root).errors, [], 'unwritten decision stubs do not fail check');

  // A lock left behind by a process that died is recognised by its age and cleared; the next id follows on.
  const lock = path.join(root, '.context', '.cache', 'decision.lock');
  fs.mkdirSync(lock);
  const longAgo = new Date(Date.now() - 60_000);
  fs.utimesSync(lock, longAgo, longAgo);
  assert.equal(newDecision(root, 'After a crash').id, 'D-0003');
  assert.equal(fs.existsSync(lock), false);
});

test('a lock that someone holds right now is not taken from them', () => {
  const { root } = makeFixture();
  runInit(root);
  const lock = path.join(root, '.context', '.cache', 'decision.lock');
  fs.mkdirSync(lock);
  const blocked = spawnSync(process.execPath, [CTX, 'decision', 'new', 'Blocked'], { cwd: root, encoding: 'utf8', timeout: 1500 });
  assert.equal(blocked.status, null, 'still waiting when the test gave up on it');
  assert.equal(fs.existsSync(lock), true, 'and the lock it was waiting for is untouched');
  assert.equal(listDecisions(loadDocs(root)).length, 0);
  fs.rmdirSync(lock);
  assert.equal(ctx(root, ['decision', 'new', 'Unblocked']).code, 0);
});

test('confirming a decision makes it binding and leaves a trail', () => {
  const { root } = ready();
  const r = setDecisionStatus(root, 'd-1', 'confirmed', { note: 'Asha: yes, revocation was the reason' });
  assert.deepEqual([r.id, r.prev, r.status], ['D-0001', 'inferred', 'confirmed']);
  const text = read(root, '.context/decisions/D-0001-use-server-side-sessions.md');
  assert.equal(parseFrontmatter(text).data.status, 'confirmed');
  assert.match(text, /## History\n- \d{4}-\d\d-\d\d: inferred → confirmed — Asha: yes, revocation was the reason\n$/);
  assert.match(renderDecisionList(root), /D-0001\s+confirmed\s+security/);
  runSync(root);
  assert.match(read(root, '.context/INDEX.md'), /1 records: 1 binding/);
  assert.match(renderAbout(about(root, [path.join(root, 'src/auth/session.js')])), /D-0001 \[confirmed — binding\]/);

  const b = newDecision(root, 'Move to passkeys', { status: 'accepted', kind: 'security' });
  setDecisionStatus(root, 'D-0001', 'superseded', { by: b.id });
  const after = read(root, '.context/decisions/D-0001-use-server-side-sessions.md');
  assert.equal(parseFrontmatter(after).data.superseded_by, 'D-0002');
  assert.match(after, /confirmed → superseded by D-0002\n$/);
  assert.throws(() => setDecisionStatus(root, 'D-0099', 'confirmed'), /no decision record with id D-0099/);
  assert.throws(() => setDecisionStatus(root, 'D-0001', 'maybe'), /--status must be one of/);
});

test('about: what the memory knows about a path', () => {
  const { root } = ready();
  const cwd = process.cwd();
  process.chdir(root);
  try {
    const [file, dir, other, fresh, outside] = about(root, ['src/auth/session.js', 'src/auth', 'package.json', 'src/auth/passkeys.js', '../elsewhere']);
    assert.deepEqual(file.modules.map((m) => m.rel), ['modules/_root.md']);
    assert.deepEqual(file.decisions.map((d) => d.id), ['D-0001']);
    assert.deepEqual(dir.decisions.map((d) => d.id), ['D-0001'], 'a directory is governed by decisions on anything inside it');
    assert.deepEqual(other.decisions, []);
    assert.deepEqual(other.topics.map((t) => t.rel), ['operations.md']);
    assert.deepEqual(fresh.decisions.map((d) => d.id), ['D-0001'], 'a file that does not exist yet is still governed by the decisions for its location');
    assert.equal(outside.error, 'outside this repository');
    assert.match(renderAbout([file]), /decision\s+\.context\/decisions\/D-0001-use-server-side-sessions\.md\s+D-0001 \[inferred, high confidence\]/);
  } finally {
    process.chdir(cwd);
  }
  // Asked from another directory (`ctx --root <repo> about src/auth`), a relative path means "inside that repository".
  const elsewhere = ctx(tmpDir(), ['--root', root, 'about', 'src/auth/session.js', '/etc/hosts']);
  assert.match(elsewhere.stdout, /^src\/auth\/session\.js\n\s+module\s+\.context\/modules\/_root\.md/);
  assert.match(elsewhere.stdout, /\/etc\/hosts\n\s+outside this repository/);
});

// ---------- regressions found by mapping this repository with its own playbooks ----------

test('a decision created without a confidence passes check while it is a stub, and not once it is written', () => {
  const { root, shas } = makeFixture();
  runInit(root);
  fillKb(root, shas);
  const d = newDecision(root, 'Keep v1 and v2 side by side', { kind: 'api' });
  assert.deepEqual(messages(runCheck(root).errors), '', 'the default `ctx decision new` must not block sync');
  assert.equal(runSync(root).ok, true);
  let s = computeStatus(root);
  assert.equal(s.totals.decision_stubs, 1);
  assert.match(renderHook(s), /1 decision record not written/, 'the session hook names the problem instead of printing an empty line');

  // Written, but the author never said how sure they are.
  const file = `.context/${d.rel}`;
  write(root, file, read(root, file).replace('<!-- ctx:stub -->\n', '').replace('affects: []', 'affects: ["src/api/**"]'));
  assert.match(messages(runCheck(root).errors), /an inferred decision needs `confidence`/);
  write(root, file, read(root, file).replace('confidence: ', 'confidence: sure'));
  assert.match(messages(runCheck(root).errors), /an inferred decision needs `confidence`: high \| medium \| low/, 'a wrong value fails too');

  write(root, file, read(root, file).replace('confidence: sure', 'confidence: low').replace('## Evidence\n', '## Evidence\n- [code] `src/api/v2/orders.js:7`\n'));
  s = computeStatus(root);
  assert.equal(s.decisions.find((x) => x.id === d.id).state, 'unsynced');
  assert.equal(isClean(s), false, 'a decision that was written but never stamped is not "in sync"');
  assert.match(renderStatus(s, { plain: true }), /UNSYNCED[^\n]*\n\s+decisions\/D-0002-keep-v1-and-v2-side-by-side\.md/);
  assert.equal(runSync(root).ok, true);
  assert.equal(isClean(computeStatus(root)), true);
});

test('a decision that governs nothing is still stamped, so status can tell new from synced', () => {
  const { root } = ready();
  writeDoc(root, 'decisions/D-0002-ship-on-fridays.md', { frontmatter: { id: 'D-0002', title: 'Ship on Fridays', summary: 's', type: 'decision', status: 'accepted', kind: 'process', affects: [] }, body: '# D-0002\n\n## Evidence\n- [stated] decided with the team.' });
  assert.equal(computeStatus(root).decisions.find((d) => d.id === 'D-0002').state, 'unsynced');
  runSync(root);
  assert.equal(computeStatus(root).decisions.find((d) => d.id === 'D-0002').state, 'untracked');
});

test('scaffolding leaves no placeholder behind, whatever the project is called', () => {
  const root = tmpDir();
  write(root, 'main.py', 'print("hi")\n');
  runInit(root);
  saveConfig(root, { ...loadConfig(root), name: 'acme: the "shop" api' });
  fs.rmSync(path.join(root, '.context/BRIEF.md'));
  runInit(root); // re-creates only what is missing, with the configured name
  for (const d of loadDocs(root)) {
    assert.ok(!/\{\{\w+\}\}/.test(d.text), `${d.rel} still has a placeholder`);
    assert.deepEqual(d.fmErrors, [], d.rel);
  }
  const brief = loadDocs(root).find((d) => d.rel === 'BRIEF.md');
  assert.equal(brief.fm.title, 'acme: the "shop" api — brief', 'a name with a colon and quotes survives the frontmatter');
  const dec = newDecision(root, 'Say "no" to \\ paths: always', {});
  assert.equal(loadDocs(root).find((d) => d.rel === dec.rel).fm.title, 'Say "no" to \\ paths: always');
});

test('bridges: a personal CLAUDE.local.md without a CLAUDE.md gets the import, because Claude Code then skips AGENTS.md', () => {
  const { root } = ready();
  fs.rmSync(path.join(root, 'CLAUDE.md'));
  write(root, 'CLAUDE.local.md', '# Mine\n\nPrefer small commits.\n');
  let r = writeBridges(root);
  const local = read(root, 'CLAUDE.local.md');
  assert.ok(local.startsWith('# Mine\n\nPrefer small commits.\n'));
  assert.match(local, /@\.context\/BRIEF\.md/);
  assert.equal(has(root, 'CLAUDE.md'), false, 'no tracked file is created for it');
  // With a CLAUDE.md present again, the block moves there and leaves the personal file as it was.
  write(root, 'CLAUDE.md', '# shop-api\n');
  r = writeBridges(root);
  assert.equal(read(root, 'CLAUDE.local.md'), '# Mine\n\nPrefer small commits.\n');
  assert.match(read(root, 'CLAUDE.md'), /@\.context\/BRIEF\.md/);
  assert.ok(r.some((b) => b.file === 'CLAUDE.local.md' && b.action === 'removed block'));
});

test('status from git alone names changed code only — not the knowledge base, ignored files or secrets', () => {
  const { root } = ready();
  commit(root, 'Add project memory', '2024-03-03');
  fs.rmSync(path.join(root, '.context/.cache'), { recursive: true });
  write(root, 'src/db/pool.js', read(root, 'src/db/pool.js').replace('max: 10', 'max: 5'));
  // Everything below is something git reports as changed or new, and none of it is code an agent reads:
  write(root, '.env', 'SESSION_SECRET=changed\n');                                  // a secret (untracked, not ignored)
  write(root, 'package-lock.json', '{"lockfileVersion": 3, "changed": true}\n');    // a tracked lock file
  write(root, 'node_modules/left-pad/index.js', 'module.exports = 1;\n');           // ignored by .gitignore
  write(root, '.context/glossary.md', read(root, '.context/glossary.md') + '\nPool — the pg connection pool.\n');
  const s = computeStatus(root);
  assert.deepEqual(s.changed_files, ['src/db/pool.js']);
  assert.deepEqual(s.docs.find((d) => d.rel === 'modules/_root.md').changed, ['src/db/pool.js']);
});

test('the map playbook knows whether it is writing a doc or revising one, and scales the effort to the unit', () => {
  const { root, shas } = makeFixture();
  runInit(root);
  const fresh = renderPlaybook(root, 'map', ['_root'], { ctxCmd: 'ctx' });
  assert.match(fresh, /It exists as a stub: fill in its sections, then delete the stub marker\./);
  assert.match(fresh, /About 28 tool calls and a doc of roughly 60–120 lines is the right scale for this unit/);
  assert.match(fresh, /It is the only file you change/);
  assert.match(fresh, /`ctx status` no longer lists `modules\/_root\.md` under NOT WRITTEN/);
  fillKb(root, shas);
  assert.match(renderPlaybook(root, 'map', ['_root'], { ctxCmd: 'ctx' }), /It is \*\*already written\*\*: you are revising it\./);
  assert.match(renderPlaybook(root, 'init', [], { ctxCmd: 'ctx' }), /at most 3 at a time/, 'the same default as `ctx analyze`');
  assert.match(renderPlaybook(root, 'decisions', [], { ctxCmd: 'ctx' }), /git shortlog -sn HEAD -- <paths>/, 'without a revision, shortlog reads stdin and prints nothing in an agent shell');
});
