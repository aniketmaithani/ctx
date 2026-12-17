// Test helpers: temp directories, a git wrapper immune to the developer's global config, a ctx runner,
// and a small fixture repository with a deliberately eventful history.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const TOOL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CTX = path.join(TOOL, 'bin', 'ctx.mjs');

// Every temp directory is removed when the test process exits.
const created = [];
process.on('exit', () => { for (const dir of created) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ } } });

export function tmpDir(prefix = 'ctx-test-') {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  created.push(dir);
  return dir;
}

// git must behave the same on every machine: no global or system config, no global ignore file. This covers the
// git calls made by the code under test as well, in this process and in the CLIs it spawns.
process.env.GIT_CONFIG_GLOBAL = '/dev/null';
process.env.GIT_CONFIG_NOSYSTEM = '1';
process.env.XDG_CONFIG_HOME = tmpDir('ctx-xdg-');

export function write(root, rel, content) {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
}

export const read = (root, rel) => fs.readFileSync(path.join(root, rel), 'utf8');
export const has = (root, rel) => fs.existsSync(path.join(root, rel));

export function git(cwd, args, env = {}) {
  return execFileSync('git', ['-c', 'user.name=Asha Rao', '-c', 'user.email=asha@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], {
    cwd, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, ...env },
  });
}

export function commit(cwd, message, date) {
  git(cwd, ['add', '-A']);
  const when = `${date}T12:00:00Z`;
  git(cwd, ['commit', '-q', '--allow-empty', '-m', message], { GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when });
  return git(cwd, ['rev-parse', 'HEAD']).trim();
}

/** Run the CLI. Returns { code, stdout, stderr }. */
export function ctx(cwd, args, { env = {}, input } = {}) {
  const r = spawnSync(process.execPath, [CTX, ...args], {
    cwd, encoding: 'utf8', input, env: { ...process.env, NO_COLOR: '1', CTX_CMD: 'ctx', PATH: CLEAN_PATH, ...env },
  });
  return { code: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

/**
 * A PATH with node and the system tools and nothing else: no `ctx`, no `claude`, no `codex`, whatever is installed
 * on this machine (node's own bin directory may hold a linked ctx, so node is reached through a private symlink).
 */
export const NODE_ONLY = (() => {
  const dir = tmpDir('ctx-node-');
  fs.symlinkSync(process.execPath, path.join(dir, 'node'));
  return dir;
})();
export const CLEAN_PATH = [NODE_ONLY, '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(path.delimiter);
export const STUB_AGENT = `${JSON.stringify(process.execPath)} ${JSON.stringify(path.join(TOOL, 'test', 'stub-agent.mjs'))}`;

const pkg = (deps, dev, extra = {}) => JSON.stringify({
  name: 'shop-api', version: '1.2.0', private: true,
  scripts: { start: 'node src/index.js', test: dev.vitest ? 'vitest run' : 'jest', lint: 'eslint src' },
  engines: { node: '>=18' }, dependencies: deps, devDependencies: dev, ...extra,
}, null, 2) + '\n';

/**
 * A small Express-style service whose history contains: a library swap with a stated reason, an approach that
 * was tried and replaced, a reverted commit, a test-runner migration, parallel API versions and a legacy folder.
 * Returns { root, shas } where shas maps a label to the commit that made that change.
 */
export function makeFixture() {
  if (!pristine) pristine = buildFixture();
  return { root: cloneDir(pristine.root), shas: pristine.shas };
}

/** Copy a directory tree (git metadata included) to a fresh temp directory. Much faster than rebuilding history. */
export function cloneDir(src) {
  const dest = tmpDir('ctx-fixture-');
  execFileSync('cp', ['-R', `${src}/.`, dest]);
  return dest;
}

let pristine = null;

function buildFixture() {
  const root = tmpDir('ctx-pristine-');
  const shas = {};
  git(root, ['init', '-q', '-b', 'main']);

  write(root, '.gitignore', 'node_modules/\n');
  write(root, 'README.md', '# shop-api\n\nOrders API for the shop.\n');
  write(root, 'package.json', pkg({ express: '^4.18.2', moment: '^2.29.4', pg: '^8.11.0' }, { jest: '^29.5.0', eslint: '^8.40.0' }));
  write(root, 'package-lock.json', '{"lockfileVersion": 3}\n');
  write(root, '.env.example', 'DATABASE_URL=\nSESSION_SECRET=\nPORT=3000\n');
  write(root, 'logo.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13]));
  write(root, 'src/index.js', [
    "const express = require('express');",
    "const { pool } = require('./db/pool');",
    "const orders = require('./api/v1/orders');",
    '',
    'const app = express();',
    "app.use('/v1/orders', orders(pool));",
    'app.listen(process.env.PORT || 3000);',
    '',
  ].join('\n'));
  write(root, 'src/db/pool.js', [
    "const { Pool } = require('pg');",
    '',
    '// One pool per process: pg opens a connection per client and we must stay under the 20-connection plan limit.',
    'const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });',
    '',
    'module.exports = { pool };',
    '',
  ].join('\n'));
  write(root, 'src/api/v1/orders.js', [
    "const express = require('express');",
    "const moment = require('moment');",
    '',
    'module.exports = (pool) => {',
    '  const router = express.Router();',
    "  router.get('/', async (req, res) => {",
    "    const { rows } = await pool.query('SELECT * FROM orders ORDER BY created_at DESC LIMIT 50');",
    '    res.json(rows.map((r) => ({ ...r, created: moment(r.created_at).format() })));',
    '  });',
    '  return router;',
    '};',
    '',
  ].join('\n'));
  write(root, 'src/legacy/report.js', [
    '// legacy: do not change the column order — the finance export depends on it.',
    "module.exports = (rows) => rows.map((r) => [r.id, r.total, r.created_at].join(',')).join('\\n');",
    '',
  ].join('\n'));
  write(root, 'test/report.test.js', "const report = require('../src/legacy/report');\ntest('csv', () => { expect(report([{ id: 1, total: 2, created_at: 3 }])).toBe('1,2,3'); });\n");
  write(root, 'docs/adr/0001-use-postgres.md', '# ADR 1: Use PostgreSQL\n\nWe need relational integrity for orders.\n');
  write(root, '.github/workflows/ci.yml', 'name: ci\non: [push]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm test\n');
  shas.initial = commit(root, 'Initial commit', '2023-01-10');

  write(root, 'package.json', pkg({ express: '^4.18.2', dayjs: '^1.11.7', pg: '^8.11.0' }, { jest: '^29.5.0', eslint: '^8.40.0' }));
  write(root, 'src/api/v1/orders.js', read(root, 'src/api/v1/orders.js').replace("const moment = require('moment');", "const dayjs = require('dayjs');").replace('moment(r.created_at)', 'dayjs(r.created_at)'));
  shas.dayjs = commit(root, 'Switch from moment to dayjs because moment is in maintenance mode', '2023-03-02');

  write(root, 'package.json', pkg({ express: '^4.18.2', dayjs: '^1.11.7', pg: '^8.11.0', jsonwebtoken: '^9.0.0' }, { jest: '^29.5.0', eslint: '^8.40.0' }));
  write(root, 'src/auth/jwt.js', "const jwt = require('jsonwebtoken');\nmodule.exports = { sign: (u) => jwt.sign({ sub: u.id }, process.env.JWT_SECRET) };\n");
  shas.jwt = commit(root, 'Add JWT auth', '2023-05-20');

  fs.rmSync(path.join(root, 'src/auth/jwt.js'));
  write(root, 'package.json', pkg({ express: '^4.18.2', 'express-session': '^1.17.3', dayjs: '^1.11.7', pg: '^8.11.0' }, { jest: '^29.5.0', eslint: '^8.40.0' }));
  write(root, 'src/auth/session.js', [
    "const session = require('express-session');",
    '',
    '// We use server-side sessions instead of JWT because a banned user must lose access immediately (see #12).',
    'module.exports = () => session({',
    '  secret: process.env.SESSION_SECRET,',
    '  // HACK: resave must stay true until the store supports touch()',
    '  resave: true,',
    '  saveUninitialized: false,',
    '});',
    '',
  ].join('\n'));
  shas.sessions = commit(root, 'Replace JWT with server-side sessions\n\nWe need instant revocation when a user is banned; a JWT cannot be revoked\nwithout a blocklist, which is a session store by another name. See #12.', '2023-06-01');

  write(root, 'package.json', pkg({ express: '^4.18.2', 'express-session': '^1.17.3', dayjs: '^1.11.7', pg: '^8.11.0' }, { vitest: '^0.34.0', eslint: '^8.40.0' }));
  write(root, 'test/report.test.js', "import { test, expect } from 'vitest';\nimport report from '../src/legacy/report';\ntest('csv', () => { expect(report([{ id: 1, total: 2, created_at: 3 }])).toBe('1,2,3'); });\ntest.skip('totals', () => {});\n");
  shas.vitest = commit(root, 'Migrate tests from jest to vitest (#42)', '2023-09-15');

  write(root, 'src/cache.js', "module.exports = new Map();\n");
  shas.cache = commit(root, 'Add in-memory cache for orders', '2024-01-05');
  fs.rmSync(path.join(root, 'src/cache.js'));
  shas.revert = commit(root, 'Revert "Add in-memory cache for orders"\n\nIt served stale totals after refunds.', '2024-01-09');

  write(root, 'src/api/v2/orders.js', read(root, 'src/api/v1/orders.js').replace('LIMIT 50', 'LIMIT $1 OFFSET $2'));
  shas.v2 = commit(root, 'Add v2 orders API with pagination', '2024-03-01');

  // Present in the working tree but never committed: a real secret file and a CLAUDE.md.
  write(root, '.env', 'SESSION_SECRET=do-not-leak-this-value-9f8a7b\nDATABASE_URL=postgres://shop:hunter2hunter2@db.internal/shop\n');
  write(root, 'CLAUDE.md', '# shop-api\n\nRun `npm test` before committing.\n');
  return { root, shas };
}

/** Replace a stub with minimal real content so tests can exercise check/sync/status on written docs. */
export function writeDoc(root, rel, { frontmatter, body }) {
  const fm = Object.entries(frontmatter).map(([k, v]) => `${k}: ${Array.isArray(v) ? JSON.stringify(v) : v}`).join('\n');
  write(root, path.join('.context', rel), `---\n${fm}\n---\n${body}\n`);
}

const TOPIC_BODIES = {
  'overview.md': ['Overview', 'What shop-api is and who uses it', 'An orders API. The app boots in `src/index.js:5`.'],
  'architecture.md': ['Architecture', 'Express app, one pg pool, versioned routers', 'Routers receive the pool: `src/index.js:6`.'],
  'features.md': ['Features', 'List orders (v1), paginated orders (v2)', 'v2 paginates: `src/api/v2/orders.js:7`.'],
  'conventions.md': ['Conventions', 'CommonJS modules, router factories', 'Routers are factories: `src/api/v1/orders.js:4`.'],
  'glossary.md': ['Glossary', 'Vocabulary', 'Order — a row in the orders table.'],
  'risks.md': ['Risks and debt', 'What could hurt', 'The legacy report must keep its column order: `src/legacy/report.js:1`.'],
};

/**
 * Write a small but complete knowledge base for the fixture, the way an agent would after following the playbooks.
 * Requires `ctx init` to have run. Every citation in it resolves.
 */
export function fillKb(root, shas) {
  writeDoc(root, 'modules/_root.md', {
    frontmatter: { title: 'Repository (all files)', summary: 'Orders API: Express app, pg pool, session auth, v1 and v2 order routes', type: 'module', unit: '_root', covers: ['**'], coverage: 'full' },
    body: '# Repository\n\nThe app boots in `src/index.js:5` and mounts the v1 router at `src/index.js:6`.\nSessions are configured in `src/auth/session.js:4-9`.\n\n## Decision clues\n- Sessions replaced JWT in `' + shas.sessions.slice(0, 10) + '`.',
  });
  for (const [file, [title, summary, body]] of Object.entries(TOPIC_BODIES)) {
    writeDoc(root, file, { frontmatter: { title, summary, type: 'topic' }, body: `# ${title}\n\n${body}` });
  }
  writeDoc(root, 'operations.md', {
    frontmatter: { title: 'Operations', summary: 'Install, run, test, CI', type: 'topic', covers: ['package.json', '.github/workflows/**'] },
    body: '# Operations\n\n`npm test` runs vitest, as defined in `package.json:7`.',
  });
  writeDoc(root, 'harness.md', {
    frontmatter: { title: 'Harness', summary: 'Agent instructions and test runner', type: 'topic', covers: ['CLAUDE.md'] },
    body: '# Harness\n\n`CLAUDE.md` tells agents to run the tests before committing.',
  });
  writeDoc(root, 'open-questions.md', {
    frontmatter: { title: 'Open questions', summary: 'What only a maintainer can answer', type: 'topic' },
    body: '# Open questions\n\n## Unanswered\n\n- [ ] **Q-001** (api) Is v1 still called by anyone? — _Related:_ D-0001\n\n## Answered\n\n- [x] **Q-002** (db) Why max 10 connections? The plan allows 20 in total.',
  });
  writeDoc(root, 'BRIEF.md', {
    frontmatter: { title: 'shop-api — brief', summary: 'Always-loaded orientation for agents and newcomers', type: 'brief' },
    body: '# shop-api\n\nOrders API for the shop.\n\n## Commands\n- test: `npm test`\n\n## Rules\n- Keep sessions server-side (D-0001).',
  });
  writeDoc(root, 'decisions/D-0001-use-server-side-sessions.md', {
    frontmatter: {
      id: 'D-0001', title: 'Use server-side sessions instead of JWT', summary: 'Authentication state lives in a server-side session store', type: 'decision',
      status: 'inferred', confidence: 'high', origin: 'deliberate', kind: 'security', affects: ['src/auth/**'], decided: '2023-06', recorded: '2024-03-02',
    },
    body: '# D-0001: Use server-side sessions instead of JWT\n\n## Decision\nSessions are created by express-session: `src/auth/session.js:4`.\n\n## Why\n1. Instant revocation of banned users — stated in the commit and the comment.\n\n## Evidence\n- [stated] `src/auth/session.js:3`\n- [history] `' + shas.sessions.slice(0, 10) + '` replaced jsonwebtoken with express-session\n\n## To confirm\nIs revocation still the driver?',
  });
}
