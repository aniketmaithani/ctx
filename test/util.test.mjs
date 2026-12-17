import { test } from 'node:test';
import assert from 'node:assert/strict';
import { globToRegex, makeMatcher, ignoreMatcher, parseFrontmatter, setFrontmatterField, formatFmValue, fillTemplate, slugify, parseArgs, estimateTokens, plural } from '../src/util.mjs';

test('globs: ** crosses directories, * stays inside one segment', () => {
  assert.ok(globToRegex('src/**').test('src/a/b/c.js'));
  assert.ok(globToRegex('src/**/*.js').test('src/a.js'));
  assert.ok(globToRegex('src/**/*.js').test('src/a/b.js'));
  assert.ok(!globToRegex('src/*.js').test('src/a/b.js'));
  assert.ok(globToRegex('src/*').test('src/a.js'));
  assert.ok(!globToRegex('src/*').test('src/a/b.js'));
  assert.ok(globToRegex('**').test('anything/at/all.txt'));
  assert.ok(globToRegex('*.{js,ts}').test('index.ts'));
  assert.ok(!globToRegex('*.{js,ts}').test('index.py'));
  assert.ok(globToRegex('a.b').test('a.b'));
  assert.ok(!globToRegex('a.b').test('aXb'));
});

test('makeMatcher: a plain path covers itself and everything beneath it', () => {
  const m = makeMatcher(['src/auth', 'package.json']);
  assert.ok(m('src/auth'));
  assert.ok(m('src/auth/session.js'));
  assert.ok(m('package.json'));
  assert.ok(!m('src/authz/x.js'));
  assert.ok(!m('package.json.bak'));
  assert.equal(m.empty, false);
  assert.equal(makeMatcher([]).empty, true);
  assert.equal(makeMatcher(null).empty, true);
  assert.equal(makeMatcher(['', '  ']).empty, true);
  assert.ok(makeMatcher('lib/')('lib/x.js'), 'a single string works, and a trailing slash means the directory');
});

test('ignoreMatcher: gitignore-style anchoring', () => {
  const m = ignoreMatcher(['fixtures', '/dist', 'docs/generated/', '*.snap', '# a comment', '!negation']);
  assert.ok(m('fixtures/a.json'));
  assert.ok(m('test/fixtures/a.json'), 'an unanchored name matches at any depth');
  assert.ok(m('dist/x.js'));
  assert.ok(!m('packages/a/dist/x.js'), 'a leading slash anchors to the root');
  assert.ok(m('docs/generated/api.md'));
  assert.ok(m('src/__snapshots__/a.snap'));
  assert.ok(!m('src/index.js'));
  // `!` re-includes, and the last matching pattern decides.
  const keep = ignoreMatcher(['generated/', '!generated/schema.graphql', '*.min.js', '!vendor.min.js', 'vendor.min.js']);
  assert.ok(keep('generated/types.ts'));
  assert.ok(!keep('generated/schema.graphql'));
  assert.ok(keep('web/app.min.js'));
  assert.ok(keep('web/vendor.min.js'), 'ignored again by the later pattern');
  // A trailing slash names a directory: a file of that name is not ignored.
  const dirs = ignoreMatcher(['build/', '/out/', 'coverage']);
  assert.ok(dirs('build/app.js') && dirs('packages/a/build/app.js'));
  assert.ok(!dirs('build') && !dirs('scripts/build'), 'a file called build stays');
  assert.ok(dirs('out/x.js') && !dirs('out') && !dirs('src/out/x.js'));
  assert.ok(dirs('coverage') && dirs('coverage/lcov.info'), 'without the slash, files and directories both match');
});

test('frontmatter: scalars, inline arrays, block lists, folded text', () => {
  const fm = parseFrontmatter([
    '---',
    'title: "Auth: sessions"',
    'summary: plain text with a colon: inside',
    'covers: ["src/auth/**", "package.json"]',
    'affects:',
    '  - src/a/**',
    '  - "src/b.js"',
    'confidence: high   # a trailing comment',
    'decided: ',
    'note: >',
    '  folded',
    '  text',
    'loose: [src/x/**, lib/y.js]',
    '---',
    '# Body',
    'text',
  ].join('\n'));
  assert.equal(fm.has, true);
  assert.deepEqual(fm.errors, []);
  assert.equal(fm.data.title, 'Auth: sessions');
  assert.equal(fm.data.summary, 'plain text with a colon: inside');
  assert.deepEqual(fm.data.covers, ['src/auth/**', 'package.json']);
  assert.deepEqual(fm.data.affects, ['src/a/**', 'src/b.js']);
  assert.equal(fm.data.confidence, 'high');
  assert.equal(fm.data.decided, null);
  assert.equal(fm.data.note, 'folded text');
  assert.deepEqual(fm.data.loose, ['src/x/**', 'lib/y.js']);
  assert.equal(fm.body, '# Body\ntext');
  assert.equal(fm.bodyLine, 15);
});

test('frontmatter: absent or broken input is reported, not thrown', () => {
  const none = parseFrontmatter('# Just a doc\n');
  assert.equal(none.has, false);
  assert.equal(none.body, '# Just a doc\n');
  const broken = parseFrontmatter('---\ncovers: ["a", \n???\n---\nbody');
  assert.equal(broken.has, true);
  assert.ok(broken.errors.length >= 1);
});

test('setFrontmatterField: replaces in place, appends when missing, keeps the body', () => {
  const doc = '---\nid: D-0001\nstatus: inferred\naffects:\n  - src/a/**\n  - src/b/**\nkind: api\n---\n# Title\n\nBody with status: inferred in prose.\n';
  const a = setFrontmatterField(doc, 'status', 'confirmed');
  assert.match(a, /\nstatus: confirmed\n/);
  assert.ok(a.endsWith('# Title\n\nBody with status: inferred in prose.\n'));
  const b = setFrontmatterField(doc, 'affects', ['src/c/**']);
  assert.match(b, /\naffects: \["src\/c\/\*\*"\]\nkind: api\n/);
  assert.ok(!b.includes('src/a/**'), 'the old block list is gone');
  const c2 = setFrontmatterField(doc, 'superseded_by', 'D-0002');
  assert.equal(parseFrontmatter(c2).data.superseded_by, 'D-0002');
  assert.equal(parseFrontmatter(setFrontmatterField('no frontmatter', 'title', 'X')).data.title, 'X');
  // A block list written without indentation is part of the field too: none of it may be left behind.
  const flush = '---\nid: D-0002\naffects:\n- src/a/**\n- src/b/**\nkind: api\n---\nBody\n- a list item in the body\n';
  const d = setFrontmatterField(flush, 'affects', ['src/c/**']);
  assert.deepEqual(parseFrontmatter(d).data, { id: 'D-0002', affects: ['src/c/**'], kind: 'api' });
  assert.ok(d.endsWith('---\nBody\n- a list item in the body\n'), 'the body is not part of the frontmatter');
});

test('formatFmValue quotes only what YAML would misread, and round-trips', () => {
  assert.equal(formatFmValue('plain title'), 'plain title');
  assert.equal(formatFmValue(['a', 'b']), '["a", "b"]');
  for (const v of ['Auth: sessions', '- leading dash', 'true', 'has # hash', ' padded ', '[x]', '']) {
    const back = parseFrontmatter(`---\nk: ${formatFmValue(v)}\n---\n`).data.k;
    assert.equal(back == null ? '' : back, v, `round-trip of ${JSON.stringify(v)}`);
  }
});

test('slugify', () => {
  assert.equal(slugify('Use server-side sessions instead of JWT!'), 'use-server-side-sessions-instead-of-jwt');
  assert.equal(slugify('  Ünïcödé & symbols / slashes  '), 'unicode-symbols-slashes');
  assert.equal(slugify('!!!'), 'untitled');
  assert.ok(slugify('x'.repeat(200)).length <= 48);
});

test('parseArgs: booleans, values, negation, positionals', () => {
  const a = parseArgs(['decision', 'new', 'A title', '--kind', 'api', '--json', '--no-bridge', '--unit-tokens=20000', '--agent-cmd', 'cat', '-y', '--', '--literal'], ['json', 'bridge', 'yes']);
  assert.deepEqual(a._, ['decision', 'new', 'A title', '--literal']);
  assert.equal(a.kind, 'api');
  assert.equal(a.json, true);
  assert.equal(a.bridge, false);
  assert.equal(a.unit_tokens, '20000');
  assert.equal(a.agent_cmd, 'cat');
  assert.equal(a.yes, true);
  assert.equal(parseArgs(['--note'], []).note, true, 'a value flag with nothing after it is just set');
});

test('small formatters', () => {
  assert.equal(estimateTokens(4000), 1000);
  assert.equal(plural(1, 'file'), '1 file');
  assert.equal(plural(2, 'file'), '2 files');
  assert.equal(plural(2, 'anomaly', 'anomalies'), '2 anomalies');
});

test('frontmatter values survive a round trip, quotes and backslashes included', () => {
  for (const v of ['Use "soft" deletes', 'C:\\temp\\cache is: gone', '"quoted" from the start', 'say \\"hi\\"', "it's: fine", ' padded ', 'tab\there: yes', 'plain']) {
    const text = setFrontmatterField('---\ntitle: x\n---\nbody\n', 'title', v);
    assert.equal(parseFrontmatter(text).data.title, v, JSON.stringify(v));
    assert.deepEqual(parseFrontmatter(text).errors, []);
  }
  assert.deepEqual(parseFrontmatter(`---\ncovers: ${formatFmValue(['src/a "b"/**', 'x\\y'])}\n---\n`).data.covers, ['src/a "b"/**', 'x\\y']);
  // Hand-written values that are not JSON strings are still read as written.
  assert.equal(parseFrontmatter('---\ntitle: "C:\\dir"\nsummary: \'it\'\'s here\'\n---\n').data.title, 'C:\\dir');
  assert.equal(parseFrontmatter("---\nsummary: 'it''s here'\n---\n").data.summary, "it's here");
});

test('fillTemplate refuses a placeholder it has no value for', () => {
  assert.equal(fillTemplate('a {{x}} b {{y}}', { x: 1, y: '' }), 'a 1 b ');
  assert.throws(() => fillTemplate('a {{x}} {{typo}}', { x: 1 }, 'template "t.md"'), /template "t\.md" has no value for \{\{typo\}\}/);
});
