// The knowledge base on disk: document model, decision vocabulary, state and config.
import fs from 'node:fs';
import path from 'node:path';
import { KB_DIR } from './files.mjs';
import { parseFrontmatter, readText, readJson, writeJson, sha1, makeMatcher, exists } from './util.mjs';

export const STUB_MARKER = '<!-- ctx:stub -->';
export const GUIDE_MARKER = '<!-- guide';

/** Topical docs every knowledge base has, in reading order. */
export const TOPICS = [
  { file: 'overview.md', title: 'Overview', summary: 'What the project is, who it serves, its core concepts and current state' },
  { file: 'architecture.md', title: 'Architecture', summary: 'Components, boundaries, runtime topology, key flows, data model, integrations' },
  { file: 'features.md', title: 'Features', summary: 'Catalog of features with their entry points and key files' },
  { file: 'conventions.md', title: 'Conventions', summary: 'How code is written here: structure, naming, patterns, error handling, testing style' },
  { file: 'operations.md', title: 'Operations', summary: 'Setup, run, test, build, deploy, environment variables, CI' },
  { file: 'harness.md', title: 'Harness', summary: 'Agent harness (instructions, skills, hooks, MCP), test harness and developer tooling' },
  { file: 'glossary.md', title: 'Glossary', summary: 'Domain and project vocabulary mapped to code' },
  { file: 'risks.md', title: 'Risks and debt', summary: 'Fragile areas, technical debt, security smells, missing tests' },
  { file: 'open-questions.md', title: 'Open questions', summary: 'What the code cannot answer — for a maintainer to confirm' },
  { file: 'journal.md', title: 'Journal', summary: 'Append-only log of changes to this knowledge base' },
];

export const DECISION_STATUSES = ['inferred', 'confirmed', 'accepted', 'superseded', 'rejected'];
/** Statuses an agent must treat as binding. `inferred` is a hypothesis; the rest are history. */
export const AUTHORITATIVE = new Set(['confirmed', 'accepted']);
export const CONFIDENCES = ['high', 'medium', 'low'];
export const ORIGINS = ['deliberate', 'default', 'legacy', 'constraint', 'unknown'];
export const KINDS = ['architecture', 'data', 'api', 'dependency', 'infra', 'testing', 'security', 'performance', 'convention', 'process', 'product'];

export const DEFAULT_CONFIG = {
  version: 1,
  unit_tokens: 40000,
  bridges: { agents_md: true, claude_md: 'auto' },
  local: false,
  ignore: [],
};

/**
 * True while a doc is still the template it was scaffolded from: the stub marker stands on a line of its own,
 * outside any code fence. Quoting the marker in running text (as docs about ctx itself must) does not count.
 */
export function isStub(text) {
  if (!text || !text.includes(STUB_MARKER)) return false;
  let fence = null;
  for (const line of text.split('\n')) {
    const f = /^\s*(```+|~~~+)/.exec(line);
    if (f) { fence = fence ? (line.trim().startsWith(fence) ? null : fence) : f[1].slice(0, 3); continue; }
    if (!fence && line.trim() === STUB_MARKER) return true;
  }
  return false;
}

export const kbPath = (root, ...p) => path.join(root, KB_DIR, ...p);
export const hasKb = (root) => exists(kbPath(root, 'config.json')) || exists(kbPath(root, 'BRIEF.md'));

const LOCK_STALE_MS = 10_000; // a lock is held for milliseconds; one this old belongs to a process that died

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * Run `fn` holding a named lock under .context/.cache, so that parallel agents cannot interleave a
 * read-modify-write (minting a decision id, updating anchors.json). The lock is a directory: creating one is atomic.
 * A lock left behind is recognised by its own age, never by how long this caller has waited: a waiter that
 * loses patience and deletes the lock would be deleting one that somebody else holds right now.
 */
export function withLock(root, name, fn) {
  const lock = kbPath(root, '.cache', `${name}.lock`);
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  for (;;) {
    try { fs.mkdirSync(lock); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let age;
      try { age = Date.now() - fs.statSync(lock).mtimeMs; } catch { continue; } // released in the meantime
      if (age > LOCK_STALE_MS) {
        // Claim the abandoned lock by renaming it: of several waiters, only one rename succeeds.
        const grave = `${lock}.${process.pid}.${Date.now()}`;
        try { fs.renameSync(lock, grave); fs.rmdirSync(grave); } catch { /* another waiter cleared it first */ }
        continue;
      }
      sleep(25);
    }
  }
  try { return fn(); } finally { try { fs.rmdirSync(lock); } catch { /* already gone */ } }
}

export function docType(rel) {
  if (rel === 'INDEX.md' || rel === 'decisions/README.md') return 'generated';
  if (rel === 'BRIEF.md') return 'brief';
  if (rel.startsWith('modules/')) return 'module';
  if (rel.startsWith('areas/')) return 'area';
  if (/^decisions\/D-\d+/.test(rel)) return 'decision';
  return 'topic';
}

/** Load every markdown doc in the knowledge base with parsed frontmatter. */
export function loadDocs(root) {
  const base = kbPath(root);
  const rels = [];
  const stack = [''];
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try { entries = fs.readdirSync(path.join(base, dir), { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) { if (e.name !== '.cache') stack.push(rel); } else if (e.isFile() && e.name.endsWith('.md')) rels.push(rel);
    }
  }
  return rels.sort().map((rel) => {
    const abs = path.join(base, rel);
    const text = readText(abs) || '';
    const fm = parseFrontmatter(text);
    return {
      rel, abs, text, body: fm.body, bodyLine: fm.bodyLine, fm: fm.data, hasFm: fm.has, fmErrors: fm.errors,
      type: docType(rel), stub: isStub(text),
    };
  });
}

const asArray = (v) => (Array.isArray(v) ? v : typeof v === 'string' && v.trim() ? [v.trim()] : []);

/** Globs a doc is answerable for: `covers` on docs, `affects` on decisions. */
export function docGlobs(doc) {
  return asArray(doc.type === 'decision' ? doc.fm.affects : doc.fm.covers);
}

/** Docs that accumulate entries instead of describing code, so no code change can make them stale. */
export const LOG_DOCS = new Set(['journal.md', 'open-questions.md']);

/**
 * What a doc is checked against for freshness.
 *  - declares `covers` / `affects`  → exactly those files; a change makes it stale
 *  - declares none (the brief, overview, architecture …) → it summarizes the whole repository, so any change
 *    puts it up for review (`whole: true`)
 *  - logs, and decisions without `affects` → nothing (returns null)
 */
export function docScope(doc, analyzable) {
  const own = digestFor(docGlobs(doc), analyzable);
  if (own) return { ...own, whole: false };
  if (LOG_DOCS.has(doc.rel) || doc.type === 'decision' || doc.type === 'module' || doc.type === 'area') return null;
  return { ...digestFor(['**'], analyzable), whole: true };
}

/**
 * Content digest of the analyzable files matched by `globs`. Two digests differ exactly when a covered file
 * was added, removed or edited — which is what makes a doc stale.
 */
export function digestFor(globs, analyzable) {
  const match = makeMatcher(globs);
  if (match.empty) return null;
  const hit = analyzable.filter((f) => match(f.path));
  return {
    digest: sha1(hit.map((f) => `${f.path}\t${f.sha}`).sort().join('\n')),
    count: hit.length,
    paths: hit.map((f) => f.path),
  };
}

export function decisionRecord(doc) {
  const idFromName = /^decisions\/(D-\d+)/.exec(doc.rel);
  return {
    id: doc.fm.id || (idFromName ? idFromName[1] : null),
    title: doc.fm.title || '',
    summary: doc.fm.summary || '',
    status: doc.fm.status || null,
    confidence: doc.fm.confidence || null,
    origin: doc.fm.origin || null,
    kind: doc.fm.kind || null,
    affects: asArray(doc.fm.affects),
    rel: doc.rel,
    stub: doc.stub,
  };
}

export const listDecisions = (docs) => docs.filter((d) => d.type === 'decision').map(decisionRecord);

export function loadState(root) {
  const s = readJson(kbPath(root, 'state.json'), null);
  return s && typeof s === 'object' ? { docs: {}, ...s } : { version: 1, synced_at: null, commit: null, docs: {} };
}

export const saveState = (root, state) => writeJson(kbPath(root, 'state.json'), state);

export function loadConfig(root) {
  const cfg = readJson(kbPath(root, 'config.json'), {}) || {};
  return { ...DEFAULT_CONFIG, ...cfg, bridges: { ...DEFAULT_CONFIG.bridges, ...(cfg.bridges || {}) } };
}

export const saveConfig = (root, cfg) => writeJson(kbPath(root, 'config.json'), cfg);

const jsonName = (t) => { try { return JSON.parse(t).name; } catch { return null; } };
const tomlName = (t) => (/^\s*name\s*=\s*["']([^"']+)["']/m.exec(t) || [])[1];
const ROOT_MANIFESTS = [
  ['package.json', jsonName], ['pyproject.toml', tomlName], ['Cargo.toml', tomlName],
  ['go.mod', (t) => (/^module\s+(\S+)/m.exec(t) || [])[1]], ['composer.json', jsonName],
];

/** What to call a project nobody has named yet: what its own root manifest calls it, else the folder it happens to live in. */
export function defaultName(root) {
  for (const [file, pick] of ROOT_MANIFESTS) {
    const text = readText(path.join(root, file));
    const name = text && pick(text);
    if (typeof name === 'string' && name.trim()) return name.trim().split('/').pop(); // `@scope/pkg`, `github.com/org/mod`
  }
  return path.basename(root);
}

/** The project's name: fixed at init (and editable in config.json) so generated files do not depend on the folder a clone lives in. */
export const projectName = (root) => {
  const cfg = readJson(kbPath(root, 'config.json'), {}) || {};
  return typeof cfg.name === 'string' && cfg.name.trim() ? cfg.name.trim() : defaultName(root);
};

/** Count open and answered checkbox items in open-questions.md. */
export function countQuestions(root) {
  const text = (readText(kbPath(root, 'open-questions.md')) || '').replace(/<!--[\s\S]*?-->/g, '');
  return {
    open: (text.match(/^\s*[-*]\s+\[ \]/gm) || []).length,
    answered: (text.match(/^\s*[-*]\s+\[[xX]\]/gm) || []).length,
  };
}
