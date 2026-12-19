// Citation anchoring: a cited line that moves is re-pointed, one that changes is flagged until someone re-reads it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runInit } from '../src/init.mjs';
import { runCheck } from '../src/check.mjs';
import { runSync } from '../src/sync.mjs';
import { computeStatus, isClean, renderStatus, renderHook } from '../src/status.mjs';
import { anchorOf, locate, drift, captureAnchors, reconcileCitations, loadAnchors } from '../src/citations.mjs';
import { loadDocs } from '../src/kb.mjs';
import { makeFixture, cloneDir, fillKb, write, read, has, writeDoc, commit, ctx } from './helpers.mjs';

let template = null;
function ready() {
  if (!template) {
    const fx = makeFixture();
    runInit(fx.root);
    fillKb(fx.root, fx.shas);
    assert.equal(runSync(fx.root).ok, true);
    template = fx;
  }
  return { ...template, root: cloneDir(template.root) };
}
const SESSION = 'src/auth/session.js';
const prepend = (root, rel, text) => write(root, rel, text + read(root, rel));

const FILE = [
  'import { pool } from "./pool.js";',      // 1
  '',                                        // 2
  'export function listOrders(limit) {',     // 3
  '  if (!limit) {',                         // 4
  '    return [];',                          // 5
  '  }',                                     // 6
  '  return pool.query("SELECT 1", [limit]);', // 7
  '}',                                       // 8
  '',                                        // 9
  'export function countOrders() {',         // 10
  '  if (!pool) {',                          // 11
  '    return [];',                          // 12
  '  }',                                     // 13
  '  return pool.query("SELECT count(*)");', // 14
  '}',                                       // 15
];

test('locate: a line is found again after it moves, whatever happened around it', () => {
  const at = (n) => anchorOf(FILE, n);
  assert.deepEqual(locate(FILE, 7, at(7)), { state: 'same', line: 7 });
  const shifted = ['// header', '// more', ...FILE];
  assert.deepEqual(locate(shifted, 7, at(7)), { state: 'moved', line: 9 });
  assert.deepEqual(locate(shifted, 15, at(15)), { state: 'moved', line: 17 }, 'the last line of the old file is now past where it was');
  // Re-indenting is not a change.
  assert.deepEqual(locate(FILE.map((l) => '    ' + l), 7, at(7)), { state: 'same', line: 7 });
  // A neighbour was edited: the line itself still says what it said.
  const neighbour = FILE.slice();
  neighbour[5] = '  } // early exit';
  assert.deepEqual(locate(neighbour, 7, at(7)), { state: 'same', line: 7 });
  // The line itself was edited.
  const edited = FILE.slice();
  edited[6] = '  return pool.query("SELECT 2", [limit]);';
  assert.deepEqual(locate(edited, 7, at(7)), { state: 'changed', line: 7 });
  // Deleted.
  assert.equal(locate(FILE.filter((_, i) => i !== 6), 7, at(7)).state, 'changed');
});

test('locate: lines that say nothing are told apart by their neighbours, or not at all', () => {
  // `    return [];` appears twice (5 and 12); each is identified by what surrounds it.
  const shifted = ['// header', ...FILE];
  assert.deepEqual(locate(shifted, 5, anchorOf(FILE, 5)), { state: 'moved', line: 6 });
  assert.deepEqual(locate(shifted, 12, anchorOf(FILE, 12)), { state: 'moved', line: 13 });
  // Once its neighbours change too, a `}` could be any `}`: that is reported, never guessed.
  const rewritten = FILE.slice();
  rewritten[6] = '  return [];';
  rewritten.splice(0, 0, '// header');
  assert.equal(locate(rewritten, 8, anchorOf(FILE, 8)).state, 'changed');
});

test('drift: a range moves as a whole, and an edit inside it counts as a change', () => {
  const cite = { line: 3, end: 8 };
  const anchor = anchorOf(FILE, 3, 8);
  assert.deepEqual(drift(FILE, cite, anchor), { state: 'same', line: 3, end: 8, renumber: false });
  assert.deepEqual(drift(['// header', ...FILE], cite, anchor), { state: 'moved', line: 4, end: 9, renumber: true });
  const inside = FILE.slice();
  inside[4] = '    return null;';
  assert.deepEqual(drift(inside, cite, anchor), { state: 'changed', line: 3, end: 8, renumber: false }, 'both ends are where they were, the body is not');
  const grown = FILE.slice();
  grown.splice(6, 0, '  log(limit);');
  assert.deepEqual(drift(grown, cite, anchor), { state: 'changed', line: 3, end: 9, renumber: true }, 'changed, and the new extent is known');
  const gone = FILE.slice(8);
  assert.equal(drift(gone, cite, anchor).state, 'changed');
});

test('sync fingerprints every cited line of the live docs, and only those', () => {
  const { root } = ready();
  const anchors = loadAnchors(root);
  assert.deepEqual(Object.keys(anchors['modules/_root.md']).sort(), ['src/auth/session.js', 'src/index.js']);
  assert.deepEqual(Object.keys(anchors['modules/_root.md']['src/index.js']), ['5', '6']);
  // The two ends of the range, everything between them, and the sentence of the doc that cites it.
  assert.match(anchors['modules/_root.md'][SESSION]['4-9'], /^[0-9a-f]{6}\.[0-9a-f]{6} [0-9a-f]{6}\.[0-9a-f]{6} [0-9a-f]{6}@[0-9a-f]{6}$/);
  assert.match(anchors['modules/_root.md']['src/index.js']['5'], /^[0-9a-f]{6}\.[0-9a-f]{6}@[0-9a-f]{6}$/);
  assert.equal(anchors['journal.md'], undefined, 'the journal records the past and is not held to the present');
  assert.equal(anchors['INDEX.md'], undefined);
  const text = read(root, '.context/anchors.json');
  assert.ok(text.split('\n').length > 12, 'one citation per line, so a diff shows which ones were re-anchored');
  const s = computeStatus(root);
  assert.deepEqual([s.totals.citations_moved, s.totals.citations_changed], [0, 0]);
});

test('code moves: status says so, relocate re-points the citations, and nothing needs re-reading', () => {
  const { root } = ready();
  prepend(root, SESSION, '// Session middleware.\n// Owner: platform team.\n');
  let s = computeStatus(root);
  assert.equal(s.totals.citations_moved, 3, 'two docs cite this file: the module doc once, the decision twice');
  assert.equal(s.totals.citations_changed, 0);
  assert.equal(isClean(s), false);
  assert.match(renderStatus(s, { plain: true }), /CITATIONS — cited lines moved or were edited since last sync\n\s+modules\/_root\.md\s+1 moved\n\s+decisions\/D-0001-use-server-side-sessions\.md\s+2 moved/);
  assert.match(renderHook(s), /3 citations pointing at lines that moved or changed/);
  const check = runCheck(root);
  assert.deepEqual(check.errors, []);
  assert.deepEqual(check.moved.map((m) => `${m.doc}: ${m.from} → ${m.to}`).sort(), [
    'decisions/D-0001-use-server-side-sessions.md: src/auth/session.js:3 → src/auth/session.js:5',
    'decisions/D-0001-use-server-side-sessions.md: src/auth/session.js:4 → src/auth/session.js:6',
    'modules/_root.md: src/auth/session.js:4-9 → src/auth/session.js:6-11',
  ]);

  const dry = ctx(root, ['relocate', '--dry-run']);
  assert.match(dry.stdout, /3 citations would be re-pointed in 2 docs/);
  assert.ok(read(root, '.context/modules/_root.md').includes('`src/auth/session.js:4-9`'), '--dry-run changes nothing');

  const r = ctx(root, ['relocate']);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /3 citations re-pointed in 2 docs/);
  assert.match(r.stdout, /MOVED \(3\) — same code, different line; re-pointed/);
  assert.match(r.stdout, /`src\/auth\/session\.js:4-9` → `src\/auth\/session\.js:6-11`/);
  assert.match(r.stdout, /Next: ctx sync/);
  const doc = read(root, '.context/modules/_root.md');
  assert.ok(doc.includes('`src/auth/session.js:6-11`') && !doc.includes('`src/auth/session.js:4-9`'));
  assert.ok(doc.includes('`src/index.js:5`'), 'citations of untouched files are left alone');
  s = computeStatus(root);
  assert.deepEqual([s.totals.citations_moved, s.totals.citations_changed], [0, 0]);
  assert.match(ctx(root, ['relocate']).stdout, /no citation has moved/);

  const sync = runSync(root);
  assert.equal(sync.ok, true, 'nothing was edited, so nothing has to be re-verified');
  assert.equal(isClean(computeStatus(root)), true);
});

test('sync re-points moved citations by itself, including ones that fell off the end of a shorter file', () => {
  const { root } = ready();
  // Drop the first three lines of session.js: `:4-9` now runs past the end of the 6-line file.
  write(root, SESSION, read(root, SESSION).split('\n').slice(3).join('\n'));
  const check = runCheck(root);
  assert.deepEqual(check.errors, [], 'a line the fingerprint can still find is listed as moved, not as an error');
  assert.equal(check.moved.length, 2);
  assert.equal(check.changed.length, 1, 'the cited comment line was one of the two deleted');
  const blocked = runSync(root);
  assert.equal(blocked.ok, false);
  assert.deepEqual(blocked.changed.map((c) => c.token), ['src/auth/session.js:3']);
  assert.equal(blocked.relocated.length, 2, 'the mechanical part is done even when the sync is refused');
  assert.ok(read(root, '.context/modules/_root.md').includes('`src/auth/session.js:1-6`'));
});

test('code changes under a citation: sync refuses until someone says they re-read it', () => {
  const { root } = ready();
  write(root, SESSION, read(root, SESSION).replace('resave: true', 'resave: false'));
  const s = computeStatus(root);
  assert.equal(s.totals.citations_changed, 1, 'the range 4-9 contains the edited line; the single lines 3 and 4 do not');
  const before = read(root, '.context/state.json');

  const refused = ctx(root, ['sync']);
  assert.equal(refused.code, 1);
  assert.match(refused.stdout, /CHANGED \(1\) — the cited code was edited since the last sync/);
  assert.match(refused.stdout, /modules\/_root\.md:\d+\s+`src\/auth\/session\.js:4-9`/);
  assert.match(refused.stdout, /Not synced: 1 citation points at code that was edited since the last sync/);
  assert.match(refused.stdout, /ctx sync --verified/);
  assert.equal(read(root, '.context/state.json'), before, 'nothing was stamped');
  assert.match(ctx(root, ['check']).stdout, /No errors\. 1 citation to bring back in line with the code\./);

  const verified = ctx(root, ['sync', '--verified']);
  assert.equal(verified.code, 0, verified.stdout + verified.stderr);
  assert.match(verified.stdout, /Recorded as re-read: 1 citation whose code had changed/);
  const after = computeStatus(root);
  assert.equal(isClean(after), true, renderStatus(after, { plain: true }));
});

test('relocate --verified vouches for one doc and leaves the others flagged', () => {
  const { root } = ready();
  // One edit to a line that both the module doc (range 4-9) and the decision (line 4) cite. Other lines move as well.
  write(root, SESSION, read(root, SESSION).replace('module.exports = () => session({', 'module.exports = (opts) => session({'));
  prepend(root, SESSION, '// Session middleware.\n');
  prepend(root, 'src/index.js', '// Entry point.\n');
  const flagged = () => { const by = {}; for (const x of reconcileCitations(root, loadDocs(root)).changed) by[x.doc] = (by[x.doc] || 0) + 1; return by; };
  const before = flagged();
  assert.ok(before['modules/_root.md'] >= 1 && before['decisions/D-0001-use-server-side-sessions.md'] >= 1, JSON.stringify(before));

  assert.match(ctx(root, ['relocate', '--verified']).stderr, /takes the docs whose citations you re-read/);
  assert.match(ctx(root, ['relocate', '--verified', 'modules/_root.md', '--dry-run']).stderr, /cannot be combined with --dry-run/);
  assert.match(ctx(root, ['relocate', 'modules/_root.md']).stderr, /doc names are only for --verified/);
  assert.match(ctx(root, ['relocate', '--verified', 'modules/nope.md']).stderr, /no doc "modules\/nope\.md"/);

  // Vouching for one doc must not rewrite the others, moved citations included: another agent may have them open.
  const decisionBefore = read(root, '.context/decisions/D-0001-use-server-side-sessions.md');
  assert.ok(reconcileCitations(root, loadDocs(root)).moved.some((m) => m.doc === 'decisions/D-0001-use-server-side-sessions.md'), 'the decision has a citation that moved');
  const one = ctx(root, ['relocate', '--verified', '.context/modules/_root.md']);
  assert.equal(one.code, 0, one.stderr);
  assert.equal(read(root, '.context/decisions/D-0001-use-server-side-sessions.md'), decisionBefore, 'the other doc was not touched');
  assert.match(read(root, '.context/modules/_root.md'), /boots in `src\/index\.js:6` and mounts the v1 router at `src\/index\.js:7`/, 'the named doc was re-pointed first, then fingerprinted');
  assert.match(one.stdout, /Recorded as re-read: \d+ citations? in modules\/_root\.md\./);
  const after = flagged();
  assert.equal(after['modules/_root.md'], undefined, 'the doc that was vouched for is no longer flagged');
  assert.equal(after['decisions/D-0001-use-server-side-sessions.md'], before['decisions/D-0001-use-server-side-sessions.md'], 'the other doc still is');
  assert.match(ctx(root, ['check', 'modules/_root.md']).stdout, /No problems found\./);
  assert.equal(ctx(root, ['sync']).code, 1, 'and sync still refuses, because of the other doc');
  assert.equal(ctx(root, ['relocate', '--verified', 'decisions']).code, 0, 'a folder of docs works too');
  assert.equal(ctx(root, ['sync']).code, 0);
});

test('revising a module doc starts from citations that point where the code is now', () => {
  const { root } = ready();
  write(root, SESSION, read(root, SESSION).replace('module.exports = () => session({', 'module.exports = (opts) => session({'));
  prepend(root, SESSION, '// Session middleware.\n');
  prepend(root, 'src/index.js', '// Entry point.\n');
  const decision = '.context/decisions/D-0001-use-server-side-sessions.md';
  const decisionBefore = read(root, decision);

  // Printing the playbook for a written doc re-points what only moved, in that doc and no other.
  const out = ctx(root, ['playbook', 'map', '_root']);
  assert.equal(out.code, 0, out.stderr);
  assert.match(out.stdout, /It is \*\*already written\*\*: you are revising it\./);
  assert.match(out.stdout, /`ctx check modules\/_root\.md` lists 1 of its citations as CHANGED/);
  assert.match(out.stdout, /\(\d+ of its citations pointed at code that has only moved; their line numbers were rewritten just now\.\)/);
  assert.match(read(root, '.context/modules/_root.md'), /boots in `src\/index\.js:6` and mounts the v1 router at `src\/index\.js:7`/);
  assert.equal(read(root, decision), decisionBefore, 'the other doc is left for whoever is working on it');
  const left = reconcileCitations(root, loadDocs(root));
  assert.deepEqual(left.moved.filter((m) => m.doc === 'modules/_root.md'), [], 'nothing in this doc is waiting to be moved');
  assert.equal(left.changed.filter((c) => c.doc === 'modules/_root.md').length, 1, 'the edited line is still flagged: that one needs eyes');

  // Asking again changes nothing more, and says nothing about moved citations.
  const docBefore = read(root, '.context/modules/_root.md');
  const again = ctx(root, ['playbook', 'map', '_root']).stdout;
  assert.ok(!/has only moved/.test(again));
  assert.equal(read(root, '.context/modules/_root.md'), docBefore);

  // A unit whose boundaries no longer match what the doc declares: the playbook says which way to correct it.
  write(root, '.context/modules/_root.md', docBefore.replace(/^covers:.*$/m, 'covers: ["*", "src/**", "legacy/**"]'));
  assert.match(ctx(root, ['playbook', 'map', '_root']).stdout, /The unit is not what the doc says it covers: `covers` is \["\*","src\/\*\*","legacy\/\*\*"\], the unit is now \[/);
});

test('a sentence edited since its citation was recorded is flagged, and its numbers are left alone', () => {
  const { root } = ready();
  const doc = '.context/modules/_root.md';
  const OLD = 'The app boots in `src/index.js:5` and mounts the v1 router at `src/index.js:6`.';
  const NEW = 'The app boots in `src/index.js:6` and mounts the v1 router at `src/index.js:7`.';
  // Everything in the file moves down one line, and an agent corrects the sentence by hand before relocating.
  // Its "6" is the boot line now. The record still holds 6 as the router line, which has gone on to 7:
  // moved mechanically, the sentence would end up claiming that the app boots where the router is mounted.
  prepend(root, 'src/index.js', '// Entry point.\n');
  assert.ok(read(root, doc).includes(OLD));
  write(root, doc, read(root, doc).replace(OLD, NEW));

  const r = ctx(root, ['relocate']);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(read(root, doc).includes(NEW), 'the hand-written numbers stand');
  assert.match(read(root, '.context/overview.md'), /The app boots in `src\/index\.js:6`\./, 'an untouched sentence elsewhere is still re-pointed');
  const flagged = reconcileCitations(root, loadDocs(root)).changed.filter((c) => c.doc === 'modules/_root.md');
  assert.deepEqual(flagged.map((c) => [c.token, c.rewritten, c.to]), [['src/index.js:6', true, null]]);
  assert.match(ctx(root, ['check', 'modules/_root.md']).stdout, /`src\/index\.js:6` — this sentence was edited after its citation was last recorded/);

  // It stays flagged, and blocks a sync, until whoever edited the sentence says the doc is right as it stands.
  assert.equal(ctx(root, ['sync']).code, 1);
  assert.ok(read(root, doc).includes(NEW));
  assert.equal(ctx(root, ['relocate', '--verified', 'modules/_root.md']).code, 0);
  assert.equal(ctx(root, ['sync']).code, 0);
  assert.ok(read(root, doc).includes(NEW));

  // From here on the sentence is on record as it reads now, so the next move is mechanical again.
  prepend(root, 'src/index.js', '// One more line.\n');
  assert.equal(ctx(root, ['relocate']).code, 0);
  assert.ok(read(root, doc).includes('The app boots in `src/index.js:7` and mounts the v1 router at `src/index.js:8`.'));
  assert.deepEqual(reconcileCitations(root, loadDocs(root)).changed, []);
});

test('records written before sentences were fingerprinted still work', () => {
  const { root } = ready();
  const file = path.join(root, '.context', 'anchors.json');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/@[0-9a-f,]+"/g, '"'));
  assert.ok(!fs.readFileSync(file, 'utf8').includes('@'));
  prepend(root, 'src/index.js', '// Entry point.\n');
  assert.equal(ctx(root, ['relocate']).code, 0);
  assert.match(read(root, '.context/modules/_root.md'), /boots in `src\/index\.js:6` and mounts the v1 router at `src\/index\.js:7`/);
  assert.match(fs.readFileSync(file, 'utf8'), /@[0-9a-f]{6}"/, 'and the rewrite records the sentences from now on');
});

test('a range that grew is renumbered and still flagged', () => {
  const { root } = ready();
  write(root, SESSION, read(root, SESSION).replace("  resave: true,\n", "  resave: true,\n  rolling: true,\n"));
  const r = reconcileCitations(root, loadDocs(root), { write: true });
  assert.deepEqual(r.moved, []);
  assert.deepEqual(r.changed.map((c) => [c.token, c.to]), [['src/auth/session.js:4-9', 'src/auth/session.js:4-10']]);
  assert.ok(read(root, '.context/modules/_root.md').includes('`src/auth/session.js:4-10`'), 'the citation now spans the whole block again');
  const again = reconcileCitations(root, loadDocs(root));
  assert.deepEqual(again.changed.map((c) => [c.token, c.to]), [['src/auth/session.js:4-10', null]], 'renumbering does not hide that the content changed');
  assert.equal(runSync(root).ok, false);
  assert.equal(runSync(root, { verified: true }).ok, true);
});

test('a doc that cites code it does not cover still notices when that code changes', () => {
  const { root } = ready();
  // operations.md covers package.json and CI only, but cites the pool.
  write(root, '.context/operations.md', read(root, '.context/operations.md') + '\nThe pool size is set in `src/db/pool.js:4`.\n');
  assert.equal(runSync(root).ok, true);
  write(root, 'src/db/pool.js', read(root, 'src/db/pool.js').replace('max: 10', 'max: 5'));
  const s = computeStatus(root);
  const ops = s.docs.find((d) => d.rel === 'operations.md');
  assert.equal(ops.state, 'fresh', 'by `covers` alone this doc would look current');
  assert.deepEqual(ops.citations, { moved: 0, changed: 1 });
  assert.equal(isClean(s), false);
});

test('relocate --since anchors docs that were never synced against an older state of the code', () => {
  const { root, shas } = makeFixture();
  runInit(root);
  fillKb(root, shas);
  commit(root, 'Add project memory', '2024-03-03');
  // The docs were written against that commit; the code has moved on since, and no sync ever ran.
  prepend(root, SESSION, '// Session middleware.\n');
  assert.equal(has(root, '.context/anchors.json'), false);
  assert.match(ctx(root, ['relocate']).stdout, /No fingerprints to compare against/);
  const r = ctx(root, ['relocate', '--since', 'HEAD']);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /3 citations re-pointed in 2 docs/);
  assert.ok(read(root, '.context/modules/_root.md').includes('`src/auth/session.js:5-10`'));
  assert.match(ctx(root, ['relocate', '--since', 'not-a-rev']).stderr, /neither a directory nor a commit/);

  // The same from a directory holding the older copy.
  const old = cloneDir(root);
  prepend(root, SESSION, '// Another line.\n');
  const viaDir = ctx(root, ['relocate', '--since', old]);
  assert.match(viaDir.stdout, /3 citations re-pointed in 2 docs/);
  assert.ok(read(root, '.context/modules/_root.md').includes('`src/auth/session.js:6-11`'));
});

test('editing a doc after a sync leaves it unsynced until the next one', () => {
  const { root } = ready();
  write(root, '.context/BRIEF.md', read(root, '.context/BRIEF.md') + '- Never log session ids.\n');
  write(root, '.context/open-questions.md', read(root, '.context/open-questions.md') + '- [ ] **Q-003** (ops) Who rotates the session secret?\n');
  const s = computeStatus(root);
  assert.equal(s.docs.find((d) => d.rel === 'BRIEF.md').state, 'unsynced', 'the new rule has not reached AGENTS.md yet');
  assert.equal(s.docs.find((d) => d.rel === 'open-questions.md').state, 'unsynced');
  assert.match(renderStatus(s, { plain: true }), /UNSYNCED — written or edited since the last stamp[^\n]*\n\s+BRIEF\.md\n\s+open-questions\.md\n\nNext: ctx sync/);
  assert.ok(!read(root, 'AGENTS.md').includes('Never log session ids'));
  runSync(root);
  assert.ok(read(root, 'AGENTS.md').includes('Never log session ids'));
  assert.equal(isClean(computeStatus(root)), true);
});
