// Citations: the `path:line` references that tie a doc's claims to the code.
//
// A line number is the most fragile thing in the knowledge base: any edit above it makes it point at the wrong
// line, and nothing looks broken. So `ctx sync` records a fingerprint of every cited line (anchors.json).
// From then on a citation is either where it was, has *moved* (same text, different line: `ctx relocate` fixes
// the number mechanically) or has *changed* (the text itself differs: someone has to re-read it and stand by
// the claim again).
//
// The record also holds a fingerprint of each sentence that cites the line. A number is rewritten only inside a
// sentence nobody has touched since: once an agent has edited one, the number in it may be the agent's own
// correction, and "moving" it again would point a claim that was just checked at the wrong line.
import fs from 'node:fs';
import path from 'node:path';
import { KB_DIR } from './files.mjs';
import { kbPath, withLock } from './kb.mjs';
import { exists, git, sha1, readJson, writeText, CtxError } from './util.mjs';

/**
 * Interpret a backticked token as a file citation: `path`, `path:LINE` or `path:START-END`.
 * Returns null for anything that is clearly not a path (commands, globs, URLs, identifiers).
 */
export function parseCitation(token) {
  let t = token.trim();
  if (!t || /\s/.test(t) || /^[-@~/#$<]/.test(t)) return null;
  if (/[<>|$*?{}=,;'"\\!&^%]/.test(t) || t.includes('://')) return null;
  if (/[()]/.test(t) && !t.includes('/')) return null; // a call such as `createSession()`; route groups like `app/(shop)/page.tsx` stay
  let line = null;
  let end = null;
  const m = /^(.+?):(\d+)(?:-(\d+))?$/.exec(t);
  if (m) { t = m[1]; line = Number(m[2]); end = m[3] ? Number(m[3]) : null; }
  if (t.includes(':')) return null;
  t = t.replace(/^\.\//, '');
  const isDir = t.endsWith('/');
  if (isDir) t = t.replace(/\/+$/, '');
  if (!t) return null;
  const last = t.slice(t.lastIndexOf('/') + 1);
  return { path: t, line, end, isDir, hasSlash: t.includes('/'), hasExt: /\.[A-Za-z][A-Za-z0-9]{0,9}$/.test(last) };
}

/** The repository-relative path a citation refers to, or null. Docs may also cite other docs by KB-relative path. */
export function resolveCitation(root, docRel, cite) {
  const candidates = [cite.path, `${KB_DIR}/${cite.path}`, path.posix.join(KB_DIR, path.posix.dirname(docRel), cite.path)];
  return candidates.find((p) => exists(path.join(root, p))) || null;
}

/**
 * Docs that record the past rather than describe the present: the journal, and decisions that no longer apply.
 * The code they cite is allowed to have moved on, so their file citations are neither verified nor anchored.
 */
export const isHistorical = (doc) => doc.rel === 'journal.md' || (doc.type === 'decision' && (doc.fm.status === 'superseded' || doc.fm.status === 'rejected'));

const FENCE = /^\s*(```+|~~~+)/;

/** Walk the lines of a doc's body that are outside code fences: fn(text, bodyIndex). */
export function proseLines(body, fn) {
  const lines = body.split('\n');
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const f = FENCE.exec(lines[i]);
    if (f) { fence = fence ? (lines[i].trim().startsWith(fence) ? null : fence) : f[1].slice(0, 3); continue; }
    if (!fence) fn(lines[i], i);
  }
}

const toLines = (text) => {
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
};

/** rel → lines of that file in the working tree (read once per run), or null if unreadable. */
export function lineReader(root) {
  const cache = new Map();
  return (rel) => {
    if (!cache.has(rel)) {
      let lines = null;
      try { lines = toLines(fs.readFileSync(path.join(root, rel), 'utf8')); } catch { lines = null; }
      cache.set(rel, lines);
    }
    return cache.get(rel);
  };
}

/** The same, for the repository as it was: `from` is a directory holding an older copy, or a git revision. */
export function snapshotReader(root, from) {
  let dir = null;
  try { if (fs.statSync(path.resolve(from)).isDirectory()) dir = path.resolve(from); } catch { /* not a directory: try it as a revision */ }
  if (dir) return lineReader(dir);
  const rev = (git(root, ['rev-parse', '--verify', '--quiet', `${from}^{commit}`]) || '').trim();
  if (!rev) throw new CtxError(`--from ${from}: neither a directory nor a commit in this repository`);
  const cache = new Map();
  return (rel) => {
    if (!cache.has(rel)) {
      const text = git(root, ['show', `${rev}:${rel}`]);
      cache.set(rel, text == null ? null : toLines(text));
    }
    return cache.get(rel);
  };
}

// ---------- fingerprints ----------

const norm = (s) => (s || '').trim().replace(/\s+/g, ' '); // re-indenting or re-spacing a line does not change it
const fp = (s) => sha1(s).slice(0, 6);
const OWN = new WeakMap(); // lines array → fingerprint of each line, computed once

function owns(lines) {
  let list = OWN.get(lines);
  if (!list) { list = lines.map((l) => fp(norm(l))); OWN.set(lines, list); }
  return list;
}
const win = (lines, n) => fp(`${norm(lines[n - 2])}\n${norm(lines[n - 1])}\n${norm(lines[n])}`);
const span = (lines, a, b) => fp(lines.slice(a - 1, b).map(norm).join('\n'));
/** A line such as `}` or `return x;` says nothing about where it is: it needs its neighbours to be told apart. */
const distinctive = (lines, n) => { const s = norm(lines[n - 1]); return s.length >= 12 && /[A-Za-z0-9]{3}/.test(s); };

/** Fingerprint of line n: the line itself, then the line together with its two neighbours. */
export const anchorFor = (lines, n) => `${owns(lines)[n - 1]}.${win(lines, n)}`;

/** Anchor for a citation: one line, or the two ends of a range plus everything between them. */
export const anchorOf = (lines, line, end) => (end != null ? `${anchorFor(lines, line)} ${anchorFor(lines, end)} ${span(lines, line, end)}` : anchorFor(lines, line));

/**
 * Where the line an anchor was taken from is now: { state: 'same' | 'moved' | 'changed', line }.
 * `near` is where it is expected (for the end of a range whose start has already been found).
 */
export function locate(lines, n, anchor, near = n) {
  const [o, w] = String(anchor).split('.');
  const own = owns(lines);
  if (n >= 1 && n <= lines.length && own[n - 1] === o && win(lines, n) === w) return { state: 'same', line: n };
  const candidates = [];
  for (let i = 0; i < own.length; i++) if (own[i] === o) candidates.push(i + 1);
  const exact = candidates.filter((i) => win(lines, i) === w);
  let hit = null;
  if (exact.length) {
    hit = exact.reduce((best, i) => (Math.abs(i - near) < Math.abs(best - near) ? i : best));
  } else {
    // The neighbours changed. The line alone still identifies itself if it says something and there is no doubt which one it is.
    hit = [near, n].find((i) => candidates.includes(i) && distinctive(lines, i)) ?? null;
    if (hit == null && candidates.length === 1 && distinctive(lines, candidates[0])) hit = candidates[0];
  }
  if (hit == null) return { state: 'changed', line: n };
  return { state: hit === n ? 'same' : 'moved', line: hit };
}

/**
 * The same question for a whole citation: { state, line, end, renumber }.
 * A range whose ends are both found but whose content differs is `changed`; `renumber` says its ends moved too.
 */
export function drift(lines, cite, anchor) {
  const [a, b, body] = String(anchor).split(' ');
  const start = locate(lines, cite.line, a);
  if (cite.end == null || !b) return { state: start.state, line: start.line, end: null, renumber: start.state === 'moved' };
  const lost = { state: 'changed', line: cite.line, end: cite.end, renumber: false };
  if (start.state === 'changed') return lost;
  const stop = locate(lines, cite.end, b, start.line + (cite.end - cite.line));
  if (stop.state === 'changed' || stop.line < start.line) return lost;
  const renumber = start.line !== cite.line || stop.line !== cite.end;
  const edited = body && span(lines, start.line, stop.line) !== body;
  return { state: edited ? 'changed' : renumber ? 'moved' : 'same', line: start.line, end: stop.line, renumber };
}

const rangeKey = (line, end) => (end != null ? `${line}-${end}` : String(line));

/** Fingerprint of a line of a doc, as it reads with its citations in it. */
const sentenceOf = (text) => fp(norm(text));
/** A record is `<anchor>@<sentence>,<sentence>…`: the cited code, then every doc line that cited it at the time. */
const splitRecord = (record) => {
  const s = String(record);
  const i = s.indexOf('@');
  return i < 0 ? [s, null] : [s.slice(0, i), s.slice(i + 1).split(',').filter(Boolean)]; // null: written before sentences were recorded
};
const joinRecord = (anchor, sentences) => `${anchor}@${[...sentences].sort().join(',')}`;
/** { file: { key: { anchor, sentences: Set, kept? } } } → what anchors.json stores for one doc. */
const pack = (files) => Object.fromEntries(Object.entries(files).map(([file, keys]) => [
  file, Object.fromEntries(Object.entries(keys).map(([key, s]) => [key, s.anchor == null ? s.kept : joinRecord(s.anchor, s.sentences)])),
]));
const slotOf = (files, file, key) => {
  const keys = files[file] || (files[file] = {});
  return keys[key] || (keys[key] = { anchor: null, sentences: new Set(), kept: null });
};
const within = (lines, line, end) => line >= 1 && (end ?? line) <= lines.length && (end == null || end >= line);

// ---------- anchors.json ----------

/** { [doc]: { [file]: { [line or range]: record } } } */
export function loadAnchors(root) {
  const a = readJson(kbPath(root, 'anchors.json'), null);
  return a && typeof a === 'object' && a.docs && typeof a.docs === 'object' ? a.docs : {};
}

export function saveAnchors(root, anchors) {
  const sorted = {};
  const byLine = ([x], [y]) => parseInt(x, 10) - parseInt(y, 10) || (x < y ? -1 : x > y ? 1 : 0);
  for (const rel of Object.keys(anchors).sort()) {
    const files = {};
    for (const file of Object.keys(anchors[rel]).sort()) {
      const entries = Object.entries(anchors[rel][file]).sort(byLine);
      if (entries.length) files[file] = Object.fromEntries(entries);
    }
    if (Object.keys(files).length) sorted[rel] = files;
  }
  // One citation per line, in a stable order: a diff of this file shows exactly which citations were re-anchored.
  writeText(kbPath(root, 'anchors.json'), JSON.stringify({ version: 1, docs: sorted }, null, 1) + '\n');
}

/** Every line citation in a doc that points into a repository file (not into another doc). */
function lineCitations(root, doc, fn) {
  proseLines(doc.body, (text, row) => {
    for (const m of text.matchAll(/`([^`\n]+)`/g)) {
      const cite = parseCitation(m[1]);
      if (!cite || cite.line == null) continue;
      const found = resolveCitation(root, doc.rel, cite);
      if (!found || found.startsWith(`${KB_DIR}/`)) continue;
      fn({ cite, found, key: rangeKey(cite.line, cite.end), row, col: m.index + 1, token: m[1], text });
    }
  });
}

const anchored = (doc) => doc.type !== 'generated' && !doc.stub && !isHistorical(doc);

/**
 * Fingerprint every cited line. `read` supplies the file contents: the working tree by default (what `ctx sync`
 * records), or an older copy when asserting "the docs were right as of then".
 */
export function captureAnchors(root, docs, { read = lineReader(root) } = {}) {
  const out = {};
  for (const d of docs) {
    if (!anchored(d)) continue;
    const files = {};
    lineCitations(root, d, ({ cite, found, key, text }) => {
      const lines = read(found);
      if (!lines || !within(lines, cite.line, cite.end)) return;
      const slot = slotOf(files, found, key);
      slot.anchor = anchorOf(lines, cite.line, cite.end);
      slot.sentences.add(sentenceOf(text));
    });
    out[d.rel] = pack(files);
  }
  return out;
}

/**
 * Compare every anchored citation with the code as it stands.
 * With `write`, a citation whose lines only moved gets its numbers rewritten in the doc and is re-anchored; one
 * whose lines changed keeps its old anchor, so it stays flagged until someone vouches for it (`acceptCitations` for
 * one doc, `ctx sync --verified` for all of them). A citation that disagrees with its record inside a sentence that
 * was edited since is flagged too (`rewritten`), and never renumbered: see the top of this file.
 * Returns { moved: [{ doc, line, from, to }], changed: [{ doc, line, token, to, rewritten? }], docs: number rewritten }.
 */
export function reconcileCitations(root, docs, { write = false, anchors } = {}) {
  const run = () => reconcile(root, docs, write, anchors || loadAnchors(root));
  return write ? withLock(root, 'anchors', run) : run(); // anchors.json is shared by every agent working here
}

function reconcile(root, docs, write, anchors) {
  const read = lineReader(root);
  const moved = [];
  const changed = [];
  const next = { ...anchors };
  let rewritten = 0;
  for (const d of docs) {
    const known = anchors[d.rel];
    if (!anchored(d) || !known) continue;
    const kept = [];  // records left exactly as they are: { found, key, record }
    const taken = []; // records this pass writes: { found, key, anchor, row }
    const edits = new Map(); // body row → [{ col, len, text }]
    lineCitations(root, d, ({ cite, found, key, row, col, token, text }) => {
      const record = known[found] && known[found][key];
      const lines = read(found);
      if (!record || !lines) return;
      const [anchor, sentences] = splitRecord(record);
      const r = drift(lines, cite, anchor);
      const at = d.bodyLine + row;
      if (r.state !== 'same' && sentences && !sentences.includes(sentenceOf(text))) {
        changed.push({ doc: d.rel, line: at, token, to: null, rewritten: true });
        kept.push({ found, key, record });
        return;
      }
      const to = r.renumber ? token.replace(/:\d+(?:-\d+)?$/, `:${rangeKey(r.line, r.end)}`) : null;
      if (r.state === 'changed') changed.push({ doc: d.rel, line: at, token, to });
      else if (r.state === 'moved') moved.push({ doc: d.rel, line: at, from: token, to });
      taken.push({ found, key: rangeKey(r.line, r.end), anchor: r.state === 'changed' ? anchor : anchorOf(lines, r.line, r.end), row });
      if (to) {
        const list = edits.get(row) || [];
        list.push({ col, len: token.length, text: to });
        edits.set(row, list);
      }
    });
    if (!write) continue;
    const all = d.text.split('\n');
    for (const [row, list] of edits) {
      const at = d.bodyLine - 1 + row;
      for (const e of list.sort((x, y) => y.col - x.col)) all[at] = all[at].slice(0, e.col) + e.text + all[at].slice(e.col + e.len);
    }
    const files = {};
    for (const k of kept) slotOf(files, k.found, k.key).kept = k.record;
    for (const t of taken) {
      const slot = slotOf(files, t.found, t.key);
      slot.anchor = t.anchor;
      slot.sentences.add(sentenceOf(all[d.bodyLine - 1 + t.row])); // the sentence as it reads after its numbers were rewritten
    }
    next[d.rel] = pack(files);
    if (!edits.size) continue;
    writeText(d.abs, all.join('\n'));
    rewritten++;
  }
  if (write && (rewritten || Object.keys(anchors).length)) saveAnchors(root, next);
  return { moved, changed, docs: rewritten };
}

/**
 * Record that the citations of the docs named in `rels` have been re-read: they are fingerprinted as the code
 * stands now, and every other doc's anchors are left as they were. This is the per-doc form of
 * `ctx sync --verified`, for an agent that revised one doc while others are still being worked on.
 * Returns the number of citations anchored.
 */
export function acceptCitations(root, docs, rels) {
  const fresh = captureAnchors(root, docs.filter((d) => rels.includes(d.rel)));
  return withLock(root, 'anchors', () => {
    const anchors = loadAnchors(root);
    let n = 0;
    for (const rel of Object.keys(fresh)) {
      anchors[rel] = fresh[rel];
      for (const file of Object.values(fresh[rel])) n += Object.keys(file).length;
    }
    saveAnchors(root, anchors);
    return n;
  });
}
