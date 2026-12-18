import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreCommit, mineSignals, summarizeSignals, signalCounts, unitHistory, depFromLine } from '../src/signals.mjs';
import { runScan } from '../src/scan.mjs';
import { makeFixture, write, tmpDir } from './helpers.mjs';

test('scoreCommit: decisions score high, routine work and bots score nothing', () => {
  assert.ok(scoreCommit({ subject: 'Switch from moment to dayjs because moment is in maintenance mode', files: 2 }).score >= 4);
  assert.ok(scoreCommit({ subject: 'Replace JWT with server-side sessions', body: 'x'.repeat(150), files: 3 }).score >= 5);
  assert.ok(scoreCommit({ subject: 'Revert "Add cache"' }).score >= 4);
  assert.ok(scoreCommit({ subject: 'Fix typo', body: 'We did this instead of patching upstream, see #12' }).score >= 3, 'a reason in the body counts');
  assert.equal(scoreCommit({ subject: 'Fix typo in README' }).score, 0);
  assert.equal(scoreCommit({ subject: 'Add orders endpoint' }).score, 0);
  assert.equal(scoreCommit({ subject: 'build(deps): bump lodash from 4.17.20 to 4.17.21', files: 2 }).score, 0);
  assert.equal(scoreCommit({ subject: 'Bump express from 4.18.1 to 4.18.2' }).score, 0);
  assert.equal(scoreCommit({ subject: "Merge branch 'main' into feature/x" }).score, 0);
  assert.ok(scoreCommit({ subject: 'Reorganize packages', files: 45 }).why.includes('45 files'));
});

test('mineSignals: recovers the decision trail of the fixture history', () => {
  const { root, shas } = makeFixture();
  const scan = runScan(root);
  const signals = mineSignals(root, scan);
  const g = signals.git;
  assert.equal(g.available, true);
  assert.equal(g.commits_analyzed, 8);

  const flagged = g.decision_commits.map((c) => c.subject);
  assert.ok(flagged.some((s) => s.startsWith('Switch from moment to dayjs')));
  assert.ok(flagged.some((s) => s.startsWith('Replace JWT with server-side sessions')));
  assert.ok(flagged.some((s) => s.startsWith('Migrate tests from jest to vitest')));
  assert.ok(!flagged.includes('Initial commit'));
  assert.ok(!flagged.includes('Add JWT auth'));
  const sessions = g.decision_commits.find((c) => c.subject.startsWith('Replace JWT'));
  assert.ok(shas.sessions.startsWith(sessions.sha));
  assert.match(sessions.body, /instant revocation/);

  assert.equal(g.reverts.length, 1);
  assert.match(g.reverts[0].subject, /^Revert "Add in-memory cache/);

  const dep = (sha) => g.dependency_changes.find((d) => sha.startsWith(d.sha));
  assert.deepEqual(dep(shas.dayjs).removed, ['moment']);
  assert.ok(dep(shas.dayjs).added.some((a) => a.startsWith('dayjs')));
  assert.deepEqual(dep(shas.sessions).removed, ['jsonwebtoken']);
  assert.ok(dep(shas.sessions).added.some((a) => a.startsWith('express-session')));
  assert.deepEqual(dep(shas.vitest).removed, ['jest']);

  assert.equal(g.contributors[0].name, 'Asha Rao');
  assert.equal(g.contributors[0].commits, 8);
  assert.ok(g.dir_timeline.some((d) => d.dir === 'src/auth' && d.first === '2023-05-20'));

  const kinds = signals.anomalies.map((a) => a.type);
  for (const k of ['parallel-versions', 'legacy-named-directories', 'skipped-or-focused-tests', 'conspicuous-absences']) assert.ok(kinds.includes(k), `anomaly ${k} expected, got ${kinds.join(', ')}`);
  assert.ok(signals.comments.some((c) => c.path === 'src/auth/session.js' && c.line === 3));

  const counts = signalCounts(signals);
  assert.equal(counts.reverts, 1);
  assert.ok(counts.decision_commits >= 3 && counts.dependency_changes >= 4 && counts.comments >= 3);

  const text = summarizeSignals(signals);
  assert.ok(text.includes(shas.sessions.slice(0, 10)), 'the digest cites commits by hash so they can be verified');
  assert.match(text, /−jsonwebtoken/);
  assert.match(text, /a banned user must lose access immediately/);
});

test('unitHistory: narrows history, comments and anomalies to one unit', () => {
  const { root, shas } = makeFixture();
  const scan = runScan(root);
  const signals = mineSignals(root, scan);
  const unit = { id: 'src/auth', covers: ['src/auth/**'], files: ['src/auth/session.js'] };
  const text = unitHistory(root, unit, signals);
  assert.ok(text.includes(shas.sessions.slice(0, 10)));
  assert.match(text, /src\/auth\/session\.js:3/);
  assert.ok(!text.includes('src/legacy/report.js'), 'comments from other units stay out');
  assert.ok(!text.includes('moment to dayjs'), 'commits that never touched the unit stay out');
});

test('mineSignals: no git, no history — but comments and anomalies still work', () => {
  const root = tmpDir();
  write(root, 'package.json', JSON.stringify({ name: 'x', dependencies: { axios: '1.6.0', 'node-fetch': '^3.0.0', lodash: '4.17.21' }, overrides: { semver: '7.5.4' } }));
  write(root, 'src/a.js', '// NOTE: we cannot use fetch here because the proxy strips headers\n// eslint-disable-next-line no-console\nconsole.log(1);\n');
  const scan = runScan(root);
  const signals = mineSignals(root, scan);
  assert.equal(signals.git.available, false);
  assert.ok(signals.comments.length >= 1);
  const kinds = signals.anomalies.map((a) => a.type);
  assert.ok(signals.anomalies.some((a) => a.type === 'overlapping-dependencies' && /axios, node-fetch/.test(a.detail)), `two HTTP clients should be flagged: ${kinds.join(', ')}`);
  assert.ok(kinds.includes('dependency-overrides'), `overrides should be flagged: ${kinds.join(', ')}`);
  assert.match(summarizeSignals(signals), /Git history: unavailable/);
});

test('dependency timeline: scripts and settings in a manifest are not dependencies', () => {
  const dep = (line) => depFromLine('package.json', line);
  assert.deepEqual(dep('    "express": "^4.18.2",'), { name: 'express', spec: '^4.18.2' });
  assert.deepEqual(dep('    "@scope/pkg": "npm:other@1.2.3"'), { name: '@scope/pkg', spec: 'npm:other@1.2.3' });
  assert.deepEqual(dep('    "react": ">=17.0.0 <19"'), { name: 'react', spec: '>=17.0.0 <19' });
  assert.deepEqual(dep('    "left-pad": "1.x || 2.x"'), { name: 'left-pad', spec: '1.x || 2.x' });
  assert.deepEqual(dep('    "ui": "workspace:*"'), { name: 'ui', spec: 'workspace:*' });
  assert.deepEqual(dep('    "nightly": "next"'), { name: 'nightly', spec: 'next' });
  for (const line of ['    "dev": "next dev",', '    "test": "node --test test/*.test.mjs",', '    "build": "vite build",', '  "repository": "github:acme/shop",', '  "version": "1.2.0",', '  "start": "node src/index.js"']) {
    assert.equal(dep(line), null, line);
  }
});
