// Decision signals: the raw evidence an agent uses to reconstruct why the code is the way it is.
// Mined deterministically from git history, comments and structural anomalies; interpretation is the agent's job.
import { git, gitHead, readJson, writeJson, exists, nowIso, plural } from './util.mjs';
import { KB_DIR } from './files.mjs';
import { cachePath } from './scan.mjs';
import path from 'node:path';

const MAX_COMMITS = 5000;

const STRONG = /\b(migrat\w*|switch(?:ed|ing)?(?: back| over)? to|replac\w*|in favou?r of|instead of|because|revert\w*|roll(?:ed)? ?back|rewrit\w*|rewrote|deprecat\w*|breaking|no longer|get rid of|workaround|work around|moved? (?:to|from|away)|port(?:ed|ing)? to|convert\w* to|adopt\w*|introduc\w*|decid\w*|trade-?off|temporar\w*|hotfix)\b/i;
const WEAK = /\b(refactor\w*|restructur\w*|reorgani[sz]\w*|remov\w*|delet\w*|drop\w*|upgrad\w*|downgrad\w*|pin(?:ned)?|perf(?:ormance)?|optimi[sz]\w*|security|vulnerab\w*|cve-\d+|simplif\w*|extract\w*|split\w*|consolidat\w*|renam\w*|clean ?up|disabl\w*|enabl\w*|cach\w*|retr(?:y|ies)|timeout|race|deadlock|memory leak|flaky)\b/i;
const BOT_NOISE = /^(build|chore)\(deps[^)]*\)|^bump .+ from .+ to |^update dependency |^merge (branch|remote-tracking branch) /i;

/** Score how likely a commit is to carry a decision. Returns { score, why }. */
export function scoreCommit({ subject, body = '', files = 0 }) {
  if (BOT_NOISE.test(subject)) return { score: 0, why: [] };
  const why = [];
  let score = 0;
  const s = STRONG.exec(subject);
  if (s) { score += 4; why.push(s[0].toLowerCase()); }
  const b = !s && STRONG.exec(body);
  if (b) { score += 2; why.push(b[0].toLowerCase()); }
  const w = WEAK.exec(subject);
  if (w) { score += 1; if (!s) why.push(w[0].toLowerCase()); }
  if (files >= 30) { score += 2; why.push(`${files} files`); } else if (files >= 12) { score += 1; }
  if (body.length > 400) { score += 2; why.push('long explanation'); } else if (body.length > 120) { score += 1; }
  if (/#\d+|\b[A-Z]{2,}-\d+\b/.test(subject + ' ' + body)) { score += 1; why.push('issue/PR ref'); }
  return { score, why };
}

function parseLog(out) {
  const commits = [];
  for (const rec of (out || '').split('\x1e')) {
    if (!rec.trim()) continue;
    const parts = rec.split('\x1f');
    if (parts.length < 5) continue;
    const [sha, date, author, subject, body, tail = ''] = parts;
    commits.push({ sha: sha.trim(), date, author, subject, body: body.trim(), files: tail.split('\n').map((s) => s.trim()).filter(Boolean) });
  }
  return commits;
}

const LOG_FORMAT = '--pretty=format:%x1e%H%x1f%ad%x1f%an%x1f%s%x1f%b%x1f';
const DEEP_DIRS = new Set(['src', 'app', 'apps', 'packages', 'lib', 'libs', 'services', 'internal', 'pkg', 'cmd', 'modules', 'components', 'server', 'client', 'backend', 'frontend', 'api', 'core']);

function dirKey(p) {
  const s = p.split('/');
  if (s.length === 1) return '(root files)';
  return DEEP_DIRS.has(s[0]) && s.length > 2 ? `${s[0]}/${s[1]}` : s[0];
}

const short = (sha) => sha.slice(0, 10);
const quarter = (date) => `${date.slice(0, 4)}-Q${Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1}`;

// ---------- dependency timeline ----------

const MANIFEST_SPECS = [
  'package.json', 'requirements*.txt', 'pyproject.toml', 'Pipfile', 'go.mod', 'Cargo.toml', 'Gemfile', 'composer.json',
  'pom.xml', 'build.gradle', 'build.gradle.kts', 'Dockerfile',
].map((n) => `:(glob)**/${n}`).concat([':(exclude,glob)**/node_modules/**', ':(exclude,glob)**/vendor/**']);

const NPM_META = new Set(['name', 'version', 'description', 'main', 'module', 'types', 'typings', 'license', 'author', 'type', 'homepage', 'url', 'node', 'npm', 'yarn', 'pnpm', 'packageManager', 'repository', 'bugs', 'funding', 'bin', 'browser', 'unpkg', 'jsdelivr', 'exports', 'import', 'require', 'default']);
const TOML_META = new Set(['version', 'edition', 'python', 'rust-version', 'requires-python', 'target-version', 'line-length', 'resolver', 'name']);
// A dependency spec, as opposed to a script ("next dev") or a setting that happens to sit in the same file.
const VERSION_TOKEN = /^(?:[~^<>=v]*\d[\w.+-]*|\*|x|\|\||-)$/i;
const VERSIONISH = { test: (v) => /^(?:latest|next|canary|beta|alpha|rc|\*)$/.test(v) || /^(?:npm:|github:|git[+:]|file:|link:|workspace:|catalog:|https?:)\S*$/.test(v) || v.trim().split(/\s+/).every((t) => VERSION_TOKEN.test(t)) };

export function depFromLine(file, line) {
  const base = file.slice(file.lastIndexOf('/') + 1);
  let m;
  if (base === 'package.json' || base === 'composer.json') {
    m = /^\s*"((?:@[\w.-]+\/)?[\w.-]+(?:\/[\w.-]+)?)"\s*:\s*"([^"]+)"/.exec(line);
    if (!m || NPM_META.has(m[1]) || !VERSIONISH.test(m[2])) return null;
    return { name: m[1], spec: m[2] };
  }
  if (/^requirements.*\.txt$/.test(base)) {
    const t = line.trim();
    if (!t || t.startsWith('#') || t.startsWith('-')) return null;
    m = /^([A-Za-z0-9][\w.-]*)\s*(.*)$/.exec(t);
    return m ? { name: m[1].toLowerCase(), spec: m[2].replace(/\s+#.*$/, '').trim() } : null;
  }
  if (base === 'go.mod') {
    m = /^\s*(?:require\s+)?([\w.-]+\/[\w./-]+)\s+(v\S+)/.exec(line);
    return m ? { name: m[1], spec: m[2] } : null;
  }
  if (base === 'Gemfile') {
    m = /gem\s+['"]([^'"]+)['"](?:\s*,\s*['"]([^'"]+)['"])?/.exec(line);
    return m ? { name: m[1], spec: m[2] || '' } : null;
  }
  if (base === 'Dockerfile') {
    m = /^\s*FROM\s+(\S+)/i.exec(line);
    if (!m) return null;
    const [image, tag = ''] = m[1].split(':');
    return { name: `base image ${image}`, spec: tag };
  }
  if (base === 'Cargo.toml' || base === 'pyproject.toml' || base === 'Pipfile') {
    m = /^\s*([A-Za-z0-9][\w.-]*)\s*=\s*["']([~^<>=*]*\d[^"']*|\*)["']/.exec(line) || /^\s*([A-Za-z0-9][\w.-]*)\s*=\s*\{.*\b(?:version|git|path)\s*=/.exec(line);
    if (m) return TOML_META.has(m[1]) ? null : { name: m[1].toLowerCase(), spec: (m[2] || '').slice(0, 40) };
    m = /^\s*["']([A-Za-z0-9][\w.-]*)(?:\[[^\]]*\])?\s*((?:[~^<>=!]=?|@)[^"']*)["'],?\s*$/.exec(line);
    return m ? { name: m[1].toLowerCase(), spec: m[2].trim() } : null;
  }
  m = /['"]([\w.-]+:[\w.-]+)(?::([^'"]*))?['"]/.exec(line) || /<artifactId>([^<]+)<\/artifactId>/.exec(line);
  return m ? { name: m[1], spec: m[2] || '' } : null;
}

const MAX_MANIFEST_COMMITS = 3000;
const MAX_DEP_EVENTS = 400;

function mineManifestHistory(root) {
  const out = git(root, ['log', `-n${MAX_MANIFEST_COMMITS}`, '-p', '-U0', '--no-merges', '--date=short', '--pretty=format:%x1e%H%x1f%ad%x1f%s%x1f', '--', ...MANIFEST_SPECS]);
  const changes = [];
  for (const rec of (out || '').split('\x1e')) {
    if (!rec.trim()) continue;
    const [sha, date, subject, diff = ''] = rec.split('\x1f');
    let file = null;
    const perFile = new Map();
    for (const line of diff.split('\n')) {
      if (line.startsWith('+++ ')) { file = line.slice(4).replace(/^b\//, ''); continue; }
      if (line.startsWith('--- ')) { if (line !== '--- /dev/null') file = line.slice(4).replace(/^a\//, ''); continue; }
      if (!file || file === '/dev/null' || line.length < 2 || (line[0] !== '+' && line[0] !== '-')) continue;
      const dep = depFromLine(file, line.slice(1));
      if (!dep) continue;
      const bucket = perFile.get(file) || { added: new Map(), removed: new Map() };
      (line[0] === '+' ? bucket.added : bucket.removed).set(dep.name, dep.spec);
      perFile.set(file, bucket);
    }
    for (const [f, { added, removed }] of perFile) {
      const bumped = [...added.keys()].filter((n) => removed.has(n));
      const add = [...added].filter(([n]) => !removed.has(n)).map(([n, v]) => (v ? `${n}@${v}` : n));
      const rem = [...removed.keys()].filter((n) => !added.has(n));
      if (!add.length && !rem.length) continue;
      changes.push({ sha: short(sha.trim()), date, subject, file: f, added: add.slice(0, 40), removed: rem.slice(0, 40), bumped: bumped.length });
    }
  }
  return changes.slice(0, MAX_DEP_EVENTS).reverse(); // git lists newest first: keep the most recent, oldest first
}

// ---------- git ----------

function mineGit(root, scan) {
  if (!scan.git || !scan.git.head) return { available: false, reason: scan.git ? 'no commits yet' : 'not a git repository' };
  const commits = parseLog(git(root, ['log', `-n${MAX_COMMITS}`, '--date=short', '--name-only', LOG_FORMAT]));
  if (!commits.length) return { available: false, reason: 'git log returned nothing' };
  const present = new Set(scan.files.filter((f) => f.analyzable).map((f) => f.path));
  const presentKeys = new Set([...present].map(dirKey));

  const authors = new Map();
  const activity = new Map();
  const churn = new Map();
  const dirs = new Map();
  const scored = [];
  const reverts = [];
  for (const cm of commits) {
    const a = authors.get(cm.author) || { name: cm.author, commits: 0, first: cm.date, last: cm.date };
    a.commits++; a.first = cm.date;
    authors.set(cm.author, a);
    activity.set(quarter(cm.date), (activity.get(quarter(cm.date)) || 0) + 1);
    const keys = new Set();
    for (const f of cm.files) {
      if (present.has(f)) churn.set(f, (churn.get(f) || 0) + 1);
      keys.add(dirKey(f));
    }
    for (const k of keys) {
      const d = dirs.get(k) || { dir: k, first: cm.date, last: cm.date, commits: 0 };
      d.commits++; d.first = cm.date;
      dirs.set(k, d);
    }
    if (/^revert\b/i.test(cm.subject)) reverts.push({ sha: short(cm.sha), date: cm.date, subject: cm.subject });
    const { score, why } = scoreCommit({ subject: cm.subject, body: cm.body, files: cm.files.length });
    if (score >= 3) scored.push({ sha: short(cm.sha), date: cm.date, author: cm.author, subject: cm.subject, body: cm.body.slice(0, 600), files: cm.files.length, score, why });
  }
  scored.sort((x, y) => y.score - x.score || (x.date < y.date ? 1 : -1));
  const decisionCommits = scored.slice(0, 150).sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
  const large = commits
    .filter((cm) => cm.files.length >= 25)
    .sort((x, y) => y.files.length - x.files.length)
    .slice(0, 15)
    .map((cm) => ({ sha: short(cm.sha), date: cm.date, subject: cm.subject, files: cm.files.length }));

  return {
    available: true,
    truncated: commits.length >= MAX_COMMITS,
    shallow: Boolean(scan.git.shallow),
    commits_analyzed: commits.length,
    first: { sha: short(commits[commits.length - 1].sha), date: commits[commits.length - 1].date, subject: commits[commits.length - 1].subject },
    last: { sha: short(commits[0].sha), date: commits[0].date, subject: commits[0].subject },
    contributors: [...authors.values()].sort((x, y) => y.commits - x.commits).slice(0, 12),
    activity: [...activity].map(([period, n]) => ({ period, commits: n })).sort((x, y) => (x.period < y.period ? -1 : 1)).slice(-40),
    decision_commits: decisionCommits,
    reverts: reverts.slice(0, 40).reverse(),
    large_commits: large,
    dependency_changes: mineManifestHistory(root),
    churn: [...churn].map(([p, n]) => ({ path: p, commits: n })).sort((x, y) => y.commits - x.commits).slice(0, 40),
    dir_timeline: [...dirs.values()]
      .map((d) => ({ ...d, gone: !presentKeys.has(d.dir) }))
      .sort((x, y) => (x.first < y.first ? -1 : x.first > y.first ? 1 : 0))
      .slice(0, 80),
  };
}

// ---------- anomalies: things that beg the question "why?" ----------

const OVERLAPS = {
  js: [
    ['HTTP client', ['axios', 'node-fetch', 'got', 'superagent', 'ky', 'request', 'undici']],
    ['date library', ['moment', 'dayjs', 'date-fns', 'luxon']],
    ['test runner', ['jest', 'vitest', 'mocha', 'ava', 'jasmine']],
    ['utility belt', ['lodash', 'underscore', 'ramda']],
    ['client state', ['redux', '@reduxjs/toolkit', 'zustand', 'mobx', 'recoil', 'jotai']],
    ['data access', ['prisma', 'typeorm', 'sequelize', 'drizzle-orm', 'knex', 'mongoose', 'kysely']],
    ['HTTP server', ['express', 'fastify', 'koa', 'hono', '@nestjs/core']],
    ['schema validation', ['yup', 'zod', 'joi', 'ajv', 'valibot']],
    ['styling', ['styled-components', '@emotion/react', 'tailwindcss', 'sass', 'less']],
    ['bundler', ['webpack', 'vite', 'rollup', 'esbuild', 'parcel']],
    ['E2E testing', ['cypress', '@playwright/test', 'puppeteer']],
    ['formatter/linter', ['eslint', '@biomejs/biome']],
  ],
  py: [
    ['HTTP client', ['requests', 'httpx', 'aiohttp', 'urllib3']],
    ['web framework', ['flask', 'fastapi', 'django', 'tornado']],
    ['test runner', ['pytest', 'nose', 'nose2']],
    ['task queue', ['celery', 'rq', 'dramatiq']],
    ['formatter/linter', ['black', 'ruff', 'flake8', 'pylint']],
    ['dataframes', ['pandas', 'polars']],
  ],
};

const LEGACY_DIR = /^(legacy|old|deprecated|backup|bak|archived?|unused|obsolete|compat|shims?|polyfills?|experimental|sandbox|scratch|playground|tmp|temp|_old|v\d+)$/i;

function findAnomalies(scan, raw) {
  const out = [];
  const add = (type, detail, paths = []) => out.push({ type, detail, paths: paths.slice(0, 12) });
  for (const [eco, groups] of Object.entries(OVERLAPS)) {
    const deps = raw.depsByEco[eco];
    if (!deps) continue;
    for (const [purpose, names] of groups) {
      const hit = names.filter((n) => deps.has(n));
      if (hit.length >= 2) add('overlapping-dependencies', `${purpose}: ${hit.join(', ')} are all declared — migration in progress, different layers, or accident?`);
    }
  }
  for (const m of raw.manifests) {
    if (m.overrides && m.overrides.length) add('dependency-overrides', `\`${m.path}\` forces versions of ${m.overrides.slice(0, 12).join(', ')}`, [m.path]);
    const odd = Object.entries(m.specs || {}).filter(([, v]) => /^(github:|git[+:]|file:|link:|https?:)/.test(String(v)));
    if (odd.length) add('non-registry-dependencies', `\`${m.path}\` pulls ${odd.map(([n, v]) => `${n} from ${String(v).slice(0, 60)}`).join('; ')}`, [m.path]);
    const pinned = Object.entries(m.specs || {}).filter(([, v]) => /^\d/.test(String(v)));
    const total = Object.keys(m.specs || {}).length;
    if (pinned.length && total >= 6 && pinned.length <= Math.max(2, total * 0.25)) add('pinned-dependencies', `\`${m.path}\` pins exact versions for ${pinned.map(([n, v]) => `${n}@${v}`).slice(0, 10).join(', ')} while the rest float`, [m.path]);
    if (m.engines) add('engine-constraint', `\`${m.path}\` declares engines ${JSON.stringify(m.engines)}`, [m.path]);
  }
  const paths = scan.files.map((f) => f.path);
  const patches = paths.filter((p) => /(^|\/)patches\/.+\.patch$/.test(p));
  if (patches.length) add('patched-dependencies', `${plural(patches.length, 'patch file')} modify third-party code`, patches);
  const rootLocks = scan.files.filter((f) => f.kind === 'lock' && !f.path.includes('/')).map((f) => f.path);
  const jsLocks = rootLocks.filter((p) => /^(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?)$/.test(p));
  if (jsLocks.length > 1) add('multiple-lockfiles', `${jsLocks.join(' and ')} coexist — which package manager is authoritative?`, jsLocks);

  const legacy = new Set();
  const versioned = new Map();
  for (const p of paths) {
    const segs = p.split('/');
    for (let i = 0; i < segs.length - 1; i++) {
      if (!LEGACY_DIR.test(segs[i])) continue;
      const dir = segs.slice(0, i + 1).join('/');
      legacy.add(dir);
      if (/^v\d+$/i.test(segs[i])) {
        const parent = segs.slice(0, i).join('/') || '.';
        versioned.set(parent, (versioned.get(parent) || new Set()).add(segs[i]));
      }
    }
  }
  const named = [...legacy].filter((d) => !/(^|\/)v\d+$/i.test(d));
  if (named.length) add('legacy-named-directories', `directories whose names suggest history or compatibility layers: ${named.slice(0, 15).join(', ')}`, named);
  for (const [parent, vs] of versioned) if (vs.size > 1) add('parallel-versions', `\`${parent}\` holds ${[...vs].sort().join(' and ')} side by side`, [parent]);

  const src = scan.files.filter((f) => f.kind === 'source');
  const js = src.filter((f) => f.lang === 'JavaScript').length;
  const ts = src.filter((f) => f.lang === 'TypeScript').length;
  if (js >= 5 && ts >= 5) add('mixed-js-ts', `${js} JavaScript and ${ts} TypeScript source files — incremental migration, or two worlds?`);

  const sup = raw.index.extra.suppressions;
  const heavy = Object.entries(sup).filter(([, s]) => s.count >= 5).sort((a, b) => b[1].count - a[1].count);
  if (heavy.length) {
    add('lint-type-suppressions', heavy.map(([label, s]) => `${label} ×${s.count}`).join(', ') + ' — where are the rules being fought, and why?',
      heavy.flatMap(([, s]) => Object.entries(s.files).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([p]) => p)));
  }
  const skips = raw.index.extra.skippedTests;
  if (skips.length) add('skipped-or-focused-tests', `${plural(skips.reduce((n, s) => n + s.count, 0), 'skipped/focused test marker')} in ${plural(skips.length, 'file')}`, skips.sort((a, b) => b.count - a.count).map((s) => s.path));
  const big = src.filter((f) => f.lines >= 800).sort((a, b) => b.lines - a.lines).slice(0, 10);
  if (big.length) add('very-large-source-files', big.map((f) => `${f.path} (${f.lines} lines)`).join(', '), big.map((f) => f.path));

  const tests = scan.totals.kinds.test || 0;
  const absent = [];
  if (src.length >= 10 && tests === 0) absent.push('no automated tests');
  else if (src.length >= 30 && tests / src.length < 0.05) absent.push(`very few tests (${tests} test files for ${src.length} source files)`);
  if (!scan.stack.ci) absent.push('no CI configuration');
  if (!scan.stack.lint && src.length >= 10) absent.push('no linter/formatter configuration');
  if (js >= 10 && ts === 0 && !(scan.stack.build || []).includes('TypeScript')) absent.push('JavaScript without type checking');
  if (!scan.files.some((f) => /^readme/i.test(f.path))) absent.push('no README');
  if (scan.stack.data && !(scan.stack.data || []).includes('schema migrations') && !(scan.stack.data || []).includes('Alembic')) absent.push('a datastore is used but no migrations directory was found');
  if (!scan.stack.infra) absent.push('no deployment/infra definition in the repo');
  if (absent.length) add('conspicuous-absences', absent.join('; ') + ' — deliberate, deferred, or handled elsewhere?');
  return out;
}

// ---------- public API ----------

/** Mine all signals for a scan produced by runScan (needs its non-serialized `raw`). */
export function mineSignals(root, scan, { write = true } = {}) {
  const raw = scan.raw;
  const extra = raw.index.extra;
  const comments = [...extra.comments].sort((a, b) => b.score - a.score || a.path.localeCompare(b.path) || a.line - b.line).slice(0, 400);
  const signals = {
    version: 1,
    generated_at: nowIso(),
    source: signalsSource(root, scan),
    git: mineGit(root, scan),
    comments,
    comment_totals: { rationale: extra.comments.length, todo: extra.todos },
    suppressions: Object.fromEntries(Object.entries(extra.suppressions).map(([k, v]) => [k, v.count])),
    skipped_tests: extra.skippedTests,
    anomalies: findAnomalies(scan, raw),
  };
  if (write && exists(path.join(root, KB_DIR))) writeJson(cachePath(root, 'signals.json'), signals);
  return signals;
}

/** What a set of signals was mined from: this list of files at these sizes, and this point in history. */
const signalsSource = (root, scan) => `${scan.paths_digest}@${gitHead(root) || ''}`;

/**
 * The cached signals, or null when there are none. Given a scan, also null when they were mined from another
 * state of the tree or of the history: their line numbers and commit lists would mislead whoever reads them.
 */
export function loadSignals(root, scan) {
  const cached = readJson(cachePath(root, 'signals.json'));
  if (!cached || (scan && cached.source !== signalsSource(root, scan))) return null;
  return cached;
}

export function signalCounts(signals) {
  const g = signals.git || {};
  return {
    decision_commits: (g.decision_commits || []).length,
    reverts: (g.reverts || []).length,
    dependency_changes: (g.dependency_changes || []).length,
    comments: signals.comments.length,
    anomalies: signals.anomalies.length,
  };
}

/** Markdown digest of the signals for the decisions playbook. */
export function summarizeSignals(signals) {
  const lines = [];
  const g = signals.git || {};
  if (!g.available) {
    lines.push(`**Git history: unavailable** (${g.reason || 'unknown'}). Every "why" must rest on code, comments, configuration and documents alone — expect lower confidence, and say so.`);
  } else {
    lines.push(`**History**: ${plural(g.commits_analyzed, 'commit')} analysed${g.truncated ? ' (most recent only — older history exists)' : ''}${g.shallow ? ' — SHALLOW CLONE, early history missing' : ''}; first \`${g.first.sha}\` ${g.first.date}, latest \`${g.last.sha}\` ${g.last.date}.`);
    if (g.contributors.length) lines.push(`**Contributors** (who could confirm a hypothesis): ${g.contributors.slice(0, 8).map((a) => `${a.name} (${a.commits}, ${a.first.slice(0, 7)}→${a.last.slice(0, 7)})`).join('; ')}`);
    if (g.dir_timeline.length) {
      lines.push('', '**When each area appeared** (first → last commit touching it):');
      for (const d of g.dir_timeline.slice(0, 30)) lines.push(`- \`${d.dir}\` ${d.first} → ${d.last} · ${plural(d.commits, 'commit')}${d.gone ? ' · **no longer exists**' : ''}`);
    }
    if (g.decision_commits.length) {
      lines.push('', `**Decision-flavoured commits** (top ${Math.min(30, g.decision_commits.length)} of ${g.decision_commits.length} by signal strength, oldest first):`);
      const top = [...g.decision_commits].sort((a, b) => b.score - a.score).slice(0, 30).sort((a, b) => (a.date < b.date ? -1 : 1));
      for (const cm of top) lines.push(`- \`${cm.sha}\` ${cm.date} ${cm.author}: ${cm.subject}${cm.files ? ` [${plural(cm.files, 'file')}]` : ''}${cm.body ? ` — ${cm.body.replace(/\s+/g, ' ').slice(0, 160)}` : ''}`);
    }
    if (g.reverts.length) {
      lines.push('', '**Reverts** (something was tried and backed out):');
      for (const r of g.reverts.slice(0, 15)) lines.push(`- \`${r.sha}\` ${r.date} ${r.subject}`);
    }
    if (g.dependency_changes.length) {
      // Removals are the rarest and most telling events (something was replaced or abandoned), so they are always
      // shown; around them, the earliest changes (the founding stack) and the most recent ones.
      const all = g.dependency_changes;
      const keep = new Set();
      all.forEach((d, i) => { if (i < 8 || i >= all.length - 24 || d.removed.length) keep.add(i); });
      const shown = [...keep].sort((a, b) => a - b).slice(-60);
      lines.push('', `**Dependency timeline** (adds/removes, oldest first, ${shown.length} of ${all.length} changes; a removal next to an addition usually marks a replacement):`);
      let last = -1;
      for (const i of shown) {
        const d = all[i];
        if (last >= 0 && i > last + 1) lines.push(`- … ${plural(i - last - 1, 'change')} that only added dependencies`);
        last = i;
        const parts = [];
        if (d.added.length) parts.push('+' + d.added.slice(0, 8).join(' +') + (d.added.length > 8 ? ` (+${d.added.length - 8} more)` : ''));
        if (d.removed.length) parts.push('−' + d.removed.slice(0, 8).join(' −') + (d.removed.length > 8 ? ` (−${d.removed.length - 8} more)` : ''));
        lines.push(`- \`${d.sha}\` ${d.date} \`${d.file}\` ${parts.join('  ')} — "${d.subject.slice(0, 80)}"`);
      }
    }
    if (g.large_commits.length) {
      lines.push('', '**Largest commits** (restructurings, migrations, imports):');
      for (const cm of g.large_commits.slice(0, 10)) lines.push(`- \`${cm.sha}\` ${cm.date} ${cm.subject} [${plural(cm.files, 'file')}]`);
    }
    if (g.churn.length) lines.push('', `**Most-changed files** (where the design is still moving): ${g.churn.slice(0, 15).map((x) => `\`${x.path}\` ×${x.commits}`).join(', ')}`);
  }
  if (signals.anomalies.length) {
    lines.push('', '**Anomalies** (each one is a question the code raises):');
    for (const a of signals.anomalies) lines.push(`- _${a.type}_: ${a.detail}`);
  }
  if (signals.comments.length) {
    const todo = (signals.comment_totals && signals.comment_totals.todo) || 0;
    lines.push('', `**Rationale comments**: ${plural(signals.comments.length, 'line')} where the authors explain, warn or apologise${todo ? ` (${plural(todo, 'plain TODO')} not listed)` : ''}. Strongest:`);
    for (const cm of [...signals.comments].sort((a, b) => b.score - a.score).slice(0, 25)) lines.push(`- \`${cm.path}:${cm.line}\` ${cm.text}`);
  }
  lines.push('', 'Full data: `.context/.cache/signals.json` (`git.decision_commits`, `git.dependency_changes`, `git.dir_timeline`, `comments`, `anomalies`).');
  return lines.join('\n');
}

const pathspec = (glob) => (glob === '**' ? '.' : `:(glob)${glob}`);
const UNIT_LOG = 1000;

/** History and clues for one unit, computed on demand for the map playbook. */
export function unitHistory(root, unit, signals) {
  const lines = [];
  const comments = signals ? signals.comments.filter((cm) => unit.files.includes(cm.path)) : [];
  const specs = unit.covers.map(pathspec);
  const out = git(root, ['log', `-n${UNIT_LOG}`, '--date=short', '--name-only', LOG_FORMAT, '--', ...specs]);
  const commits = parseLog(out);
  if (!commits.length) {
    lines.push('- No git history for these paths (untracked files, or not a git repository).');
  } else {
    const authors = new Map();
    for (const cm of commits) authors.set(cm.author, (authors.get(cm.author) || 0) + 1);
    const first = commits[commits.length - 1];
    const capped = commits.length >= UNIT_LOG;
    lines.push(capped
      ? `- More than ${UNIT_LOG} commits touch this unit; these notes use the latest ${UNIT_LOG}, back to \`${short(first.sha)}\` ${first.date}. Latest: \`${short(commits[0].sha)}\` ${commits[0].date}. Ask git for anything older.`
      : `- ${plural(commits.length, 'commit')} touch this unit: first \`${short(first.sha)}\` ${first.date} "${first.subject.slice(0, 80)}", latest \`${short(commits[0].sha)}\` ${commits[0].date}.`);
    lines.push(`- Main authors: ${[...authors].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, c]) => `${n} (${c})`).join(', ')}`);
    const scored = commits
      .map((cm) => ({ cm, ...scoreCommit({ subject: cm.subject, body: cm.body, files: cm.files.length }) }))
      .filter((x) => x.score >= 3)
      .sort((a, b) => b.score - a.score)
      .slice(0, 12)
      .sort((a, b) => (a.cm.date < b.cm.date ? -1 : 1));
    if (scored.length) {
      lines.push('- Commits here that look like decisions (read the full message with `git show --stat <sha>`):');
      for (const { cm } of scored) lines.push(`  - \`${short(cm.sha)}\` ${cm.date} ${cm.subject.slice(0, 110)}`);
    }
  }
  if (comments.length) {
    lines.push('- Comments in this unit where the authors explain, warn or apologise:');
    for (const cm of comments.slice(0, 20)) lines.push(`  - \`${cm.path}:${cm.line}\` ${cm.text.slice(0, 160)}`);
  }
  if (signals) {
    const hits = signals.anomalies.filter((a) => a.paths.some((p) => unit.files.includes(p) || unit.files.some((f) => f.startsWith(p + '/'))));
    if (hits.length) {
      lines.push('- Anomalies touching this unit:');
      for (const a of hits) lines.push(`  - _${a.type}_: ${a.detail}`);
    }
  }
  return lines.join('\n');
}
