// Shared helpers: hashing, fs, git, glob matching, frontmatter, argument parsing, terminal output.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** Directory this tool is installed in (the folder holding bin/, src/, playbooks/, templates/). */
export const TOOL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const TOOL_VERSION = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(TOOL_ROOT, 'package.json'), 'utf8')).version; } catch { return '0.0.0'; }
})();

export const sha1 = (data) => crypto.createHash('sha1').update(data).digest('hex');
export const toPosix = (p) => p.split(path.sep).join('/');
/** YYYY-MM-DD in local time: dates written into docs should match the calendar of whoever is reading them. */
export const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => localDate();
export const nowIso = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
export const estimateTokens = (bytes) => Math.ceil(bytes / 4);
export const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------- fs ----------

export function exists(p) {
  try { fs.accessSync(p); return true; } catch { return false; }
}

export function readText(p) {
  try { return fs.readFileSync(p, 'utf8'); } catch { return null; }
}

export function readJson(p, fallback = null) {
  const text = readText(p);
  if (text == null) return fallback;
  try { return JSON.parse(text); } catch { return fallback; }
}

export function writeText(p, content) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
}

export function writeJson(p, obj) {
  writeText(p, JSON.stringify(obj, null, 2) + '\n');
}

// ---------- git ----------

/** Run git in `root`. Returns stdout, or null when the command fails (not a repo, unknown ref, git missing). */
export function git(root, args, { input } = {}) {
  try {
    // quotePath off: paths with non-ASCII characters come back as written, not C-quoted and escaped.
    return execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
      cwd: root,
      encoding: 'utf8',
      input,
      maxBuffer: 1024 * 1024 * 1024,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
}

export function isGitRepo(root) {
  const out = git(root, ['rev-parse', '--is-inside-work-tree']);
  return out != null && out.trim() === 'true';
}

export function gitHead(root) {
  const out = git(root, ['rev-parse', '--verify', '--quiet', 'HEAD']);
  return out ? out.trim() : null;
}

// ---------- globs ----------

/**
 * Convert a path glob to an anchored RegExp over posix repo-relative paths.
 * Supports `**` (any depth), `*` (within a segment), `?`, and `{a,b}` alternation.
 */
export function globToRegex(glob) {
  let g = glob.trim().replace(/^\.\//, '');
  if (g.endsWith('/')) g += '**';
  let re = '';
  for (let i = 0; i < g.length; i++) {
    const ch = g[i];
    if (ch === '*') {
      if (g[i + 1] === '*') {
        if (g[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
      } else {
        re += '[^/]*';
      }
    } else if (ch === '?') {
      re += '[^/]';
    } else if (ch === '{') {
      const end = g.indexOf('}', i);
      if (end > i) {
        re += '(?:' + g.slice(i + 1, end).split(',').map((s) => escapeRe(s.trim())).join('|') + ')';
        i = end;
      } else {
        re += '\\{';
      }
    } else {
      re += escapeRe(ch);
    }
  }
  return new RegExp('^' + re + '$');
}

/**
 * Build a predicate from `covers` / `affects` style globs.
 * A pattern with no glob characters matches that exact path and everything beneath it,
 * so `src/auth` and `src/auth/**` mean the same thing.
 */
export function makeMatcher(globs) {
  const regexes = [];
  for (const raw of Array.isArray(globs) ? globs : globs ? [globs] : []) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const g = raw.trim().replace(/^\.\//, '');
    if (!/[*?{]/.test(g)) {
      const base = g.replace(/\/+$/, '');
      regexes.push(new RegExp('^' + escapeRe(base) + '(?:/.*)?$'));
    } else {
      regexes.push(globToRegex(g));
    }
  }
  const fn = (p) => regexes.some((r) => r.test(p));
  fn.empty = regexes.length === 0;
  return fn;
}

/**
 * gitignore-flavoured matcher for .contextignore: `*`, `**`, `?`, a trailing `/` (a directory, never a file of
 * that name), a leading `/` to anchor at the root, and `!` to re-include. As in gitignore, the last pattern that
 * matches a path decides. Brackets are literal.
 */
export function ignoreMatcher(patterns) {
  const rules = [];
  for (let p of patterns || []) {
    p = String(p).trim();
    if (!p || p.startsWith('#')) continue;
    const negate = p.startsWith('!');
    if (negate) p = p.slice(1).trim();
    const anchored = p.startsWith('/') || p.replace(/\/$/, '').includes('/');
    const dirOnly = p.endsWith('/'); // only paths are ever tested here, so "a directory" means "something beneath it"
    p = p.replace(/^\//, '').replace(/\/$/, '');
    if (!p) continue;
    const body = globToRegex(p).source.slice(1, -1);
    rules.push({ negate, re: new RegExp((anchored ? '^' : '(?:^|.*/)') + body + (dirOnly ? '/.*$' : '(?:/.*)?$')) });
  }
  return (p) => {
    let ignored = false;
    for (const r of rules) if (r.re.test(p)) ignored = !r.negate;
    return ignored;
  };
}

// ---------- frontmatter ----------

function scalar(raw) {
  let v = raw.trim();
  if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) {
    // Written by formatFmValue as a JSON string; hand-written values with odd escapes fall back to the raw text.
    try { const parsed = JSON.parse(v); if (typeof parsed === 'string') return parsed; } catch { /* not JSON-escaped */ }
    return v.slice(1, -1);
  }
  if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) return v.slice(1, -1).replace(/''/g, "'");
  v = v.replace(/\s+#.*$/, '').trim(); // trailing YAML comment on an unquoted value
  if (v === '' || v === 'null' || v === '~') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return v;
}

function parseInlineArray(v) {
  const end = v.lastIndexOf(']');
  if (end < 0) return null;
  const text = v.slice(0, end + 1);
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed.map((x) => (typeof x === 'string' ? x : String(x)));
  } catch { /* fall through to the lenient reader */ }
  const inner = text.slice(1, -1);
  const out = [];
  let cur = '';
  let quote = null;
  for (const ch of inner) {
    if (quote) {
      if (ch === quote) quote = null; else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === ',') {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/**
 * Parse the YAML subset ctx uses: `key: value`, inline arrays, block lists, folded scalars.
 * Returns { has, data, body, errors, bodyLine } where bodyLine is the 1-based line the body starts on.
 */
export function parseFrontmatter(text) {
  const out = { has: false, data: {}, body: text, errors: [], bodyLine: 1 };
  const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!m) return out;
  out.has = true;
  out.body = text.slice(m[0].length);
  out.bodyLine = m[0].split('\n').length;
  const lines = m[1].split(/\r?\n/);
  let key = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const item = /^\s*-\s+(.*)$/.exec(line);
    if (item && key && (out.data[key] == null || Array.isArray(out.data[key]))) {
      if (!Array.isArray(out.data[key])) out.data[key] = [];
      const v = scalar(item[1]);
      if (v != null) out.data[key].push(String(v));
      continue;
    }
    const kv = /^([A-Za-z_][\w-]*):(?:\s+(.*))?$/.exec(line);
    if (kv) {
      key = kv[1];
      const v = (kv[2] || '').trim();
      if (v === '') { out.data[key] = null; continue; }
      if (/^[|>][+-]?$/.test(v)) {
        const buf = [];
        while (i + 1 < lines.length && (/^\s+/.test(lines[i + 1]) || lines[i + 1].trim() === '')) buf.push(lines[++i].trim());
        out.data[key] = buf.join(v.startsWith('|') ? '\n' : ' ').trim();
        continue;
      }
      if (v.startsWith('[')) {
        const arr = parseInlineArray(v);
        if (arr) { out.data[key] = arr; continue; }
        out.errors.push(`frontmatter line ${i + 2}: unterminated array for "${key}"`);
        out.data[key] = [];
        continue;
      }
      out.data[key] = scalar(v);
      continue;
    }
    if (/^\s+\S/.test(line) && key && typeof out.data[key] === 'string') {
      out.data[key] += ' ' + line.trim(); // continuation of a plain multi-line scalar
      continue;
    }
    out.errors.push(`frontmatter line ${i + 2}: cannot parse "${line.trim()}"`);
  }
  return out;
}

export function formatFmValue(v) {
  if (Array.isArray(v)) return '[' + v.map((x) => JSON.stringify(String(x))).join(', ') + ']';
  if (v == null) return '';
  const s = String(v);
  if (s === '' || /^[\s"'[\]{}#&*!|>%@`-]/.test(s) || /:\s|\s#/.test(s) || /^(true|false|null|~)$/i.test(s) || s !== s.trim()) {
    return JSON.stringify(s);
  }
  return s;
}

/** Set one frontmatter field in place, leaving every other line of the document untouched. */
export function setFrontmatterField(text, key, value) {
  const line = `${key}: ${formatFmValue(value)}`.trimEnd();
  const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!m) return `---\n${line}\n---\n${text}`;
  const lines = m[1].split(/\r?\n/);
  const idx = lines.findIndex((l) => new RegExp('^' + escapeRe(key) + ':(\\s|$)').test(l));
  if (idx >= 0) {
    let end = idx + 1;
    // The old value may continue below the key: indented lines, or list items with or without indentation.
    while (end < lines.length && /^(\s+\S|-(\s|$))/.test(lines[end])) end++;
    lines.splice(idx, end - idx, line);
  } else {
    lines.push(line);
  }
  return `---\n${lines.join('\n')}\n---\n${text.slice(m[0].length)}`;
}

/**
 * Replace `{{name}}` placeholders. A placeholder with no value is a bug in the caller or a typo in the template,
 * so it throws instead of quietly rendering an empty string.
 */
export function fillTemplate(text, vars, label = 'template') {
  return text.replace(/\{\{(\w+)\}\}/g, (_, k) => {
    if (!(k in vars)) throw new CtxError(`${label} has no value for {{${k}}}`);
    return String(vars[k] ?? '');
  });
}

export function slugify(title, max = 48) {
  const s = String(title)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-');
  return (s.slice(0, max).replace(/-+$/, '')) || 'untitled';
}

// ---------- CLI plumbing ----------

/**
 * Minimal argv parser. `bools` names flags that take no value; every other `--flag` consumes the next token
 * (or uses `--flag=value`). Returns { _: positionals, ...flags } with dashes in names converted to underscores.
 */
export function parseArgs(argv, bools = []) {
  const boolSet = new Set(bools);
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { out._.push(...argv.slice(i + 1)); break; }
    if (a.startsWith('--') && a.length > 2) {
      const eq = a.indexOf('=');
      const name = (eq > 0 ? a.slice(2, eq) : a.slice(2));
      const key = name.replace(/-/g, '_');
      if (eq > 0) { out[key] = a.slice(eq + 1); continue; }
      if (name.startsWith('no-') && boolSet.has(name.slice(3))) { out[name.slice(3).replace(/-/g, '_')] = false; continue; }
      if (boolSet.has(name)) { out[key] = true; continue; }
      const next = argv[i + 1];
      if (next !== undefined && !(next.startsWith('--') && next.length > 2)) { out[key] = next; i++; } else { out[key] = true; }
      continue;
    }
    if (a === '-h') { out.help = true; continue; }
    if (a === '-v' || a === '-V') { out.version = true; continue; }
    if (a === '-y') { out.yes = true; continue; }
    out._.push(a);
  }
  return out;
}

const colorOn = () => Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const wrap = (open, close) => (s) => (colorOn() ? `\x1b[${open}m${s}\x1b[${close}m` : String(s));
export const c = {
  bold: wrap(1, 22),
  dim: wrap(2, 22),
  red: wrap(31, 39),
  green: wrap(32, 39),
  yellow: wrap(33, 39),
  cyan: wrap(36, 39),
};

export const fmtNum = (n) => Number(n || 0).toLocaleString('en-US');

export function fmtTokens(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M';
  if (n >= 1e3) return Math.round(n / 1e3) + 'k';
  return String(n);
}

export function plural(n, word, pluralWord) {
  return `${fmtNum(n)} ${n === 1 ? word : pluralWord || word + 's'}`;
}

/** Render rows as an aligned plain-text table (for terminals and playbooks). */
export function textTable(rows, { indent = '' } = {}) {
  if (!rows.length) return '';
  const widths = [];
  for (const row of rows) row.forEach((cell, i) => { widths[i] = Math.max(widths[i] || 0, String(cell ?? '').length); });
  return rows
    .map((row) => indent + row.map((cell, i) => (i === row.length - 1 ? String(cell ?? '') : String(cell ?? '').padEnd(widths[i]))).join('  ').trimEnd())
    .join('\n');
}

/** Render rows as a markdown table. First row is the header. */
export function mdTable(rows) {
  if (rows.length < 1) return '';
  const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  const [head, ...body] = rows;
  return [
    '| ' + head.map(esc).join(' | ') + ' |',
    '|' + head.map(() => '---').join('|') + '|',
    ...body.map((r) => '| ' + r.map(esc).join(' | ') + ' |'),
  ].join('\n');
}

export class CtxError extends Error {}
