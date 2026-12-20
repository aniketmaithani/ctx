import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { partitionUnits, keepDocumentedUnits, planAreas, runScan, summarizeScan, stackLine } from '../src/scan.mjs';
import { makeMatcher } from '../src/util.mjs';
import { makeFixture, write, tmpDir, has, ctx } from './helpers.mjs';

const file = (path, tokens) => ({ path, bytes: tokens * 4, lines: tokens, kind: 'source', analyzable: true });

function assertPartition(files, units) {
  const analyzable = files.filter((f) => f.analyzable).map((f) => f.path).sort();
  const assigned = units.flatMap((u) => u.files).sort();
  assert.deepEqual(assigned, analyzable, 'every analyzable file belongs to exactly one unit');
  for (const u of units) {
    const match = makeMatcher(u.covers);
    for (const p of u.files) assert.ok(match(p), `${u.id}: covers ${JSON.stringify(u.covers)} must match its own file ${p}`);
    for (const other of units) {
      if (other === u) continue;
      for (const p of other.files) assert.ok(!match(p), `${u.id}: covers must not claim ${p}, which belongs to ${other.id}`);
    }
  }
}

test('a small repository is a single unit', () => {
  const files = [file('index.js', 100), file('src/a.js', 200), file('src/b/c.js', 300)];
  const units = partitionUnits(files, 40_000);
  assert.equal(units.length, 1);
  assert.equal(units[0].id, '_root');
  assert.deepEqual(units[0].covers, ['**']);
  assert.equal(units[0].doc, 'modules/_root.md');
  assert.equal(units[0].tokens, 600);
  assertPartition(files, units);
});

test('an over-budget directory splits into its children; loose files and tiny directories become _rest', () => {
  const files = [
    file('README.md', 200), file('package.json', 100),
    file('src/index.js', 300),
    file('src/api/a.js', 6000), file('src/api/b.js', 5000),
    file('src/db/pool.js', 7000),
    file('src/util/tiny.js', 150),
    file('test/a.test.js', 9000),
    file('docs/guide.md', 400),
  ];
  const units = partitionUnits(files, 10_000);
  const ids = units.map((u) => u.id);
  assert.deepEqual(ids, ['_root', 'src/_rest', 'src/api', 'src/db', 'test']);
  const by = Object.fromEntries(units.map((u) => [u.id, u]));
  assert.deepEqual(by['src/_rest'].files, ['src/index.js', 'src/util/tiny.js']);
  assert.deepEqual(by['src/_rest'].covers, ['src/*', 'src/util/**']);
  assert.deepEqual(by._root.files, ['README.md', 'docs/guide.md', 'package.json']);
  assert.deepEqual(by['src/api'].covers, ['src/api/**']);
  assert.equal(by['src/api'].doc, 'modules/src/api.md');
  assertPartition(files, units);
});

test('a flat directory too big for one sitting is cut into parts that fit', () => {
  const files = [];
  for (let i = 0; i < 30; i++) files.push(file(`handlers/h${String(i).padStart(2, '0')}.js`, 1000));
  const units = partitionUnits(files, 8000);
  assert.ok(units.length >= 4, `expected several parts, got ${units.length}`);
  for (const u of units) {
    assert.match(u.id, /^handlers\/_part-\d\d$/);
    assert.ok(u.tokens <= 8000, `${u.id} holds ${u.tokens} tokens`);
    assert.ok(!u.oversized);
  }
  assertPartition(files, units);
});

test('a single file larger than the budget is flagged, not hidden', () => {
  const files = [file('src/huge.js', 50_000), file('src/small.js', 100), file('lib/x.js', 100)];
  const units = partitionUnits(files, 10_000);
  const huge = units.find((u) => u.files.includes('src/huge.js'));
  assert.equal(huge.oversized, true);
  assertPartition(files, units);
});

test('non-analyzable files take no part in the partition', () => {
  const files = [file('a.js', 10), { path: 'logo.png', bytes: 9_999_999, lines: 0, kind: 'binary', analyzable: false }];
  const units = partitionUnits(files, 1000);
  assert.deepEqual(units[0].files, ['a.js']);
  assert.equal(units[0].tokens, 10);
});

test('scan: detects stack, harness, existing ADRs, entry points and env names on the fixture', () => {
  const { root } = makeFixture();
  const scan = runScan(root);
  assert.equal(scan.is_git, true);
  assert.equal(scan.git.commits, 8);
  assert.equal(scan.git.first, '2023-01-10');
  assert.equal(scan.git.last, '2024-03-01');
  assert.equal(scan.languages[0].lang, 'JavaScript');

  const stack = stackLine(scan).join(' | ');
  for (const expected of ['Express', 'PostgreSQL', 'Vitest', 'ESLint', 'GitHub Actions', 'npm']) assert.ok(stack.includes(expected), `stack should mention ${expected}: ${stack}`);
  assert.ok(!stack.includes('Jest'), 'jest was removed from the manifest and must not be reported');

  assert.deepEqual(scan.adrs, ['docs/adr/0001-use-postgres.md']);
  assert.ok(scan.entry_points.some((e) => e.path === 'src/index.js'));
  assert.ok(scan.harness.agent.some((h) => h.path === 'CLAUDE.md' && h.tool === 'Claude Code'));
  assert.deepEqual(scan.env.map((e) => e.name), ['DATABASE_URL', 'PORT', 'SESSION_SECRET']);
  assert.deepEqual(scan.skipped.secret, ['.env']);
  assert.equal(scan.totals.kinds.secret, 1);
  assert.equal(scan.manifests[0].name, 'shop-api');

  const text = summarizeScan(scan);
  assert.match(text, /Secret files — never open, never quote\*\*: `\.env`/);
  assert.ok(!text.includes('do-not-leak') && !JSON.stringify(scan).includes('do-not-leak'));
  assert.equal(has(root, '.context'), false, 'a scan alone must not create the knowledge base');
});

test('scan: a repository that is not under git still scans, and says history is unavailable', () => {
  const root = tmpDir();
  write(root, 'main.py', 'import os\nprint(os.environ["API_TOKEN"])\n');
  write(root, 'requirements.txt', 'flask==3.0.0\nsqlalchemy>=2\n');
  const scan = runScan(root);
  assert.equal(scan.is_git, false);
  assert.equal(scan.git, null);
  assert.equal(scan.languages[0].lang, 'Python');
  assert.ok(stackLine(scan).join(' ').includes('Flask'));
  assert.deepEqual(scan.env.map((e) => e.name), ['API_TOKEN']);
  assert.match(summarizeScan(scan), /not a git repository/);
});

test('directories of empty files and tiny directories always land in a unit', () => {
  const files = [
    file('pkg/core/a.py', 30000), file('pkg/core/b.py', 30000),
    { path: 'pkg/__init__.py', bytes: 0, lines: 0, kind: 'source', analyzable: true },
    { path: 'pkg/plugins/__init__.py', bytes: 0, lines: 0, kind: 'source', analyzable: true },
    file('pkg/util/x.py', 100),
    file('setup.py', 200),
  ];
  const units = partitionUnits(files, 40000);
  assertPartition(files, units);
  const rest = units.find((u) => u.id === 'pkg/_rest');
  assert.deepEqual(rest.files, ['pkg/__init__.py', 'pkg/plugins/__init__.py', 'pkg/util/x.py'], 'empty files are still files someone will open');

  // A tiny directory joins the rest even when the rest is already large: the rest is cut into parts, not left with a 60-token unit beside it.
  const big = [...Array.from({ length: 12 }, (_, i) => file(`test/case${String(i).padStart(2, '0')}.js`, 8000)), file('test/fixtures/a.json', 60), file('test/deep/one.js', 30000), file('test/deep/two.js', 30000)];
  const parts = partitionUnits(big, 40000);
  assertPartition(big, parts);
  assert.ok(!parts.some((u) => u.id === 'test/fixtures'), parts.map((u) => u.id).join(', '));
  assert.ok(parts.filter((u) => u.id.startsWith('test/_rest-')).length >= 2);
});

test('scan: fixtures and examples do not count as the project\'s own stack', () => {
  const root = tmpDir();
  write(root, 'package.json', '{ "name": "lib", "dependencies": { "express": "^4.0.0" } }\n');
  write(root, 'index.js', 'module.exports = 1;\n');
  write(root, 'test/fixtures/app/Dockerfile', 'FROM node:18\n');
  write(root, 'examples/k8s/deploy.yaml', 'kind: Deployment\n');
  write(root, 'test/fixtures/app/package.json', '{ "dependencies": { "next": "13.0.0" } }\n');
  const stack = stackLine(runScan(root)).join(' | ');
  assert.match(stack, /Express/);
  assert.ok(!/Docker|Kubernetes|Next/.test(stack), stack);
  write(root, 'Dockerfile', 'FROM node:18\n');
  assert.match(stackLine(runScan(root)).join(' | '), /Docker/);
});

test('ctx playbook map finds a unit that lives under the repository\'s own modules/ directory', () => {
  const root = tmpDir();
  write(root, 'package.json', '{ "name": "mono" }\n');
  for (const m of ['billing', 'auth']) for (let i = 0; i < 4; i++) write(root, `modules/${m}/part${i}.js`, 'export const value = 1; // filler line\n'.repeat(64));
  for (let i = 0; i < 4; i++) write(root, `auth/part${i}.js`, 'export const other = 2; // filler line\n'.repeat(64));
  assert.equal(ctx(root, ['init', '--unit-tokens', '2000']).code, 0);
  const units = JSON.parse(ctx(root, ['scan', '--json']).stdout).units.map((u) => u.id);
  assert.deepEqual(units, ['_root', 'auth', 'modules/auth', 'modules/billing']);
  assert.match(ctx(root, ['playbook', 'map', 'modules/billing']).stdout, /document unit `modules\/billing`/);
  assert.match(ctx(root, ['playbook', 'map', 'modules/auth']).stdout, /document unit `modules\/auth`/, 'not the unrelated top-level auth unit');
  assert.match(ctx(root, ['playbook', 'map', 'auth']).stdout, /document unit `auth`/);
  assert.match(ctx(root, ['playbook', 'map', '.context/modules/modules/billing.md']).stdout, /document unit `modules\/billing`/, 'a doc path works too');
  assert.match(ctx(root, ['playbook', 'map', 'modules/auth.md']).stdout, /document unit `auth`/, 'modules/<unit>.md is the doc of the unit');
});

test('a cached scan is not trusted once files have been added or removed', () => {
  const root = tmpDir();
  write(root, 'package.json', '{ "name": "x" }\n');
  write(root, 'src/a.js', 'export const a = 1;\n');
  assert.equal(ctx(root, ['init']).code, 0);
  assert.match(ctx(root, ['playbook', 'map', '_root']).stdout, /\| `src\/a\.js` \|/);
  write(root, 'src/b.js', 'export const b = 2;\n');
  const map = ctx(root, ['playbook', 'map', '_root']).stdout;
  assert.match(map, /\| `src\/b\.js` \|/, 'the unit\'s file list includes a file created after the last scan');
  assert.match(map, /\*\*Size\*\*: 3 files to read/);
  // An edit to a file that was already there counts too: the table shows its size as it is now.
  write(root, 'src/a.js', 'export const a = 1;\n' + '// more\n'.repeat(40));
  assert.match(ctx(root, ['playbook', 'map', '_root']).stdout, /\| `src\/a\.js` \| 41 \|/);
});

test('a project is named after its root manifest, and after its folder only when there is none', () => {
  const scoped = tmpDir('ctx-checkout-');
  write(scoped, 'package.json', '{ "name": "@acme/orders-api" }\n');
  assert.equal(runScan(scoped, { write: false }).name, 'orders-api');
  const bare = tmpDir('ctx-bare-');
  write(bare, 'main.go', 'package main\n');
  assert.equal(runScan(bare, { write: false }).name, path.basename(bare));
  write(bare, 'go.mod', 'module github.com/acme/ledger\n\ngo 1.22\n');
  assert.equal(runScan(bare, { write: false }).name, 'ledger');
  // Once initialised the name is fixed in config.json, whatever the manifest says later.
  assert.equal(ctx(bare, ['init']).code, 0);
  write(bare, 'go.mod', 'module github.com/acme/renamed\n\ngo 1.22\n');
  assert.equal(runScan(bare, { write: false }).name, 'ledger');
});

test('a written module doc keeps its unit when the code under it outgrows the budget', () => {
  const root = tmpDir();
  write(root, 'package.json', '{ "name": "grower" }\n');
  write(root, 'lib/a.js', '// filler line\n'.repeat(450));
  for (const n of ['b', 'c']) write(root, `lib/${n}.js`, `export const ${n} = 1;\n`);
  for (const n of ['x', 'y']) write(root, `web/${n}.js`, '// filler\n'.repeat(400));
  assert.equal(ctx(root, ['init', '--unit-tokens', '2000']).code, 0);
  assert.deepEqual(runScan(root, { write: false }).units.map((u) => u.id), ['_root', 'lib', 'web']);
  assert.match(ctx(root, ['about', 'lib/a.js']).stdout, /modules\/lib\.md\s+\(not written yet\)/);

  // The directory grows past what one sitting holds. While its doc is a stub, the partition is free to cut it up.
  for (const n of ['a', 'b', 'c']) write(root, `lib/${n}.js`, '// filler line\n'.repeat(280));
  assert.deepEqual(runScan(root, { write: false }).units.map((u) => u.id), ['_root', 'lib/_part-01', 'lib/_part-02', 'lib/_part-03', 'web']);

  // Once it is written, the doc is the unit: same id, same doc, flagged as more than one sitting.
  const doc = '.context/modules/lib.md';
  write(root, doc, '---\ntitle: lib\nsummary: The library\ntype: module\nunit: lib\ncovers: ["lib/**"]\ncoverage: full\n---\n# lib\n\nSee `lib/a.js:1`.\n');
  const scan = runScan(root, { write: false });
  assert.deepEqual(scan.units.map((u) => u.id), ['_root', 'lib', 'web']);
  const lib = scan.units.find((u) => u.id === 'lib');
  assert.equal(lib.doc, 'modules/lib.md');
  assert.equal(lib.file_count, 3);
  assert.equal(lib.oversized, true);
  assert.equal(scan.files.find((f) => f.path === 'lib/b.js').unit, 'lib');
  const map = ctx(root, ['playbook', 'map', 'lib']);
  assert.equal(map.code, 0, map.stderr);
  assert.match(map.stdout, /It is \*\*already written\*\*: you are revising it/);
  assert.match(map.stdout, /larger than one sitting/);
  assert.equal(ctx(root, ['init']).stdout.includes('added'), false, 'and no stubs are scaffolded for the parts');
  assert.equal(has(root, '.context/modules/lib/_part-01.md'), false);

  // The helper alone: units proposed wholly inside a written doc give way to it; the others stay.
  const files = [{ path: 'lib/a.js', bytes: 400, lines: 10, kind: 'source', analyzable: true }, { path: 'web/x.js', bytes: 400, lines: 10, kind: 'source', analyzable: true }];
  const proposed = [{ id: 'lib/_part-01', doc: 'modules/lib/_part-01.md', files: ['lib/a.js'] }, { id: 'web', doc: 'modules/web.md', files: ['web/x.js'] }];
  const docs = [{ rel: 'modules/lib.md', type: 'module', stub: false, fm: { unit: 'lib', covers: ['lib/**'] } }];
  assert.deepEqual(keepDocumentedUnits(proposed, files, docs).map((u) => u.id), ['lib', 'web']);
  assert.deepEqual(keepDocumentedUnits(proposed, files, [{ ...docs[0], stub: true }]).map((u) => u.id), ['lib/_part-01', 'web']);
});

test('the clues a playbook prints are mined again once the files have changed', () => {
  const root = tmpDir();
  write(root, 'package.json', '{ "name": "clues" }\n');
  write(root, 'src/pool.js', 'const max = 10;\n// We cap the pool at 10 because the database plan allows 20 connections.\nexport default max;\n');
  assert.equal(ctx(root, ['init']).code, 0);
  assert.match(ctx(root, ['playbook', 'map', '_root']).stdout, /`src\/pool\.js:2`/);
  write(root, 'src/pool.js', '// Connection settings.\n// (see the runbook)\n' + 'const max = 10;\n// We cap the pool at 10 because the database plan allows 20 connections.\nexport default max;\n');
  const again = ctx(root, ['playbook', 'map', '_root']).stdout;
  assert.match(again, /`src\/pool\.js:4`/, 'the comment is cited where it is now');
  assert.ok(!/`src\/pool\.js:2`/.test(again));
});

test('small sibling directories share a unit instead of each costing a session', () => {
  const files = [
    file('README.md', 500), file('core/engine.js', 30_000),
    file('a/x.js', 5000), file('b/x.js', 6000), file('c/x.js', 8000), file('d/x.js', 9000), // small: up to a quarter of the budget
    file('e/x.js', 15_000), // big enough for a unit of its own
    file('t/x.js', 1000), // tiny: joins the loose files
  ];
  const units = partitionUnits(files, 40_000);
  assertPartition(files, units);
  const byId = Object.fromEntries(units.map((u) => [u.id, u]));
  assert.deepEqual(Object.keys(byId).sort(), ['_pack-a', '_root', 'core', 'e']);
  assert.deepEqual(byId['_pack-a'].covers, ['a/**', 'b/**', 'c/**', 'd/**']);
  assert.deepEqual(byId._root.files, ['README.md', 't/x.js']);

  // A pack is cut at the budget, in name order, and named after its first directory; a lone small directory keeps its own name.
  const more = partitionUnits([...files, file('f/x.js', 9000), file('g/x.js', 9000)], 40_000);
  assert.deepEqual(more.filter((u) => u.id.startsWith('_pack')).map((u) => u.covers), [['a/**', 'b/**', 'c/**', 'd/**', 'f/**']]);
  assert.ok(more.some((u) => u.id === 'g'), 'the one small directory left over is a unit under its own name');
  const nested = partitionUnits([file('src/big.js', 45_000), file('src/one/x.js', 5000), file('src/two/x.js', 5000), file('lib/x.js', 1000)], 40_000);
  assert.ok(nested.some((u) => u.id === 'src/_pack-one' && u.covers.join() === 'src/one/**,src/two/**'), JSON.stringify(nested.map((u) => u.id)));
});

test('past a threshold of units, areas group them by path so the synthesis reads one doc per area', () => {
  const u = (id) => ({ id, doc: `modules/${id}.md`, covers: [`${id}/**`] });
  const ids = ['_root', 'docs', 'src/a/1', 'src/a/2', 'src/a/3', 'src/a/4', 'src/b/1', 'src/b/2', 'src/c', 'tests/1', 'tests/2', 'tests/3'];
  const units = ids.map(u);
  assert.deepEqual(planAreas(units, { after: 12, size: 5 }), [], 'at or under the threshold there are no areas');

  const areas = planAreas(units, { after: 5, size: 5 });
  const members = Object.fromEntries(areas.map((a) => [a.id, a.units]));
  assert.deepEqual(members, {
    _rest: ['_root', 'docs'], // top-level odds and ends
    'src/_rest': ['src/b/1', 'src/b/2', 'src/c'], // src was too big: split one level down; src/b alone was too small
    'src/a': ['src/a/1', 'src/a/2', 'src/a/3', 'src/a/4'],
    tests: ['tests/1', 'tests/2', 'tests/3'],
  });
  assert.deepEqual(areas.flatMap((a) => a.units).sort(), [...ids].sort(), 'every unit is in exactly one area');
  const a = areas.find((x) => x.id === 'src/a');
  assert.equal(a.doc, 'areas/src/a.md');
  assert.deepEqual(a.docs, ['modules/src/a/1.md', 'modules/src/a/2.md', 'modules/src/a/3.md', 'modules/src/a/4.md']);
  assert.deepEqual(a.covers, ['src/a/1/**', 'src/a/2/**', 'src/a/3/**', 'src/a/4/**']);

  // A leftover pool too small to be an area moves up a level instead of becoming an area of one or two.
  const fewer = planAreas(units.filter((x) => x.id !== 'src/c'), { after: 5, size: 5 });
  assert.deepEqual(fewer.find((x) => x.id === '_rest').units, ['_root', 'docs', 'src/b/1', 'src/b/2']);
  assert.ok(!fewer.some((x) => x.id === 'src/_rest'));
  // A pool larger than an area may be is cut into parts.
  assert.deepEqual(planAreas(units.filter((x) => x.id !== 'src/c'), { after: 5, size: 2 }).filter((x) => x.id.startsWith('_rest')).map((x) => x.id), ['_rest-01', '_rest-02']);
});
