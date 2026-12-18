// Decision records: allocate ids, create from the template, change status, list, and look up by path.
import fs from 'node:fs';
import path from 'node:path';
import { indexFiles } from './files.mjs';
import { loadDocs, listDecisions, docGlobs, kbPath, withLock, DECISION_STATUSES, CONFIDENCES, ORIGINS, KINDS, AUTHORITATIVE } from './kb.mjs';
import { readText, writeText, slugify, today, setFrontmatterField, formatFmValue, fillTemplate, makeMatcher, toPosix, textTable, CtxError, TOOL_ROOT } from './util.mjs';

function oneOf(value, allowed, flag) {
  if (value == null || value === '') return '';
  if (!allowed.includes(value)) throw new CtxError(`--${flag} must be one of: ${allowed.join(', ')} (got "${value}")`);
  return value;
}

/** Create the next decision record from the template. Returns { id, rel }. */
export function newDecision(root, title, opts = {}) {
  if (!title || !String(title).trim()) throw new CtxError('a decision needs a title: ctx decision new "<title>"');
  const status = oneOf(opts.status || 'inferred', DECISION_STATUSES, 'status');
  const confidence = oneOf(opts.confidence, CONFIDENCES, 'confidence');
  const origin = oneOf(opts.origin, ORIGINS, 'origin');
  const kind = oneOf(opts.kind, KINDS, 'kind');
  const tpl = readText(path.join(TOOL_ROOT, 'templates', 'decision.md'));
  if (!tpl) throw new CtxError('decision template is missing from the ctx installation');
  // One at a time: parallel agents must never mint the same decision number.
  return withLock(root, 'decision', () => {
    const dir = kbPath(root, 'decisions');
    fs.mkdirSync(dir, { recursive: true });
    let max = 0;
    for (const name of fs.readdirSync(dir)) {
      const m = /^D-(\d{4,})/.exec(name);
      if (m) max = Math.max(max, Number(m[1]));
    }
    const id = 'D-' + String(max + 1).padStart(4, '0');
    const rel = `decisions/${id}-${slugify(title)}.md`;
    const vars = { id, title: String(title).trim(), title_fm: formatFmValue(String(title).trim()), status, confidence, origin, kind, date: today() };
    writeText(kbPath(root, rel), fillTemplate(tpl, vars, 'template "decision.md"'));
    return { id, rel };
  });
}

function findDecision(root, id) {
  const want = String(id || '').toUpperCase().replace(/^D-?(\d+)$/, (_, n) => 'D-' + n.padStart(4, '0'));
  const doc = loadDocs(root).find((d) => d.type === 'decision' && String(d.fm.id || '').toUpperCase() === want);
  if (!doc) throw new CtxError(`no decision record with id ${want}; see \`ctx decision list\``);
  return doc;
}

/** Change a decision's status and append a dated line to its History section. */
export function setDecisionStatus(root, id, status, { note, by } = {}) {
  oneOf(status, DECISION_STATUSES, 'status');
  if (!status) throw new CtxError(`status must be one of: ${DECISION_STATUSES.join(', ')}`);
  const doc = findDecision(root, id);
  const prev = doc.fm.status || 'unset';
  let text = setFrontmatterField(doc.text, 'status', status);
  if (status === 'superseded' && by) text = setFrontmatterField(text, 'superseded_by', by);
  const entry = `- ${today()}: ${prev} → ${status}${status === 'superseded' && by ? ` by ${by}` : ''}${note ? ` — ${String(note).trim()}` : ''}`;
  const lines = text.replace(/\s+$/, '').split('\n');
  const h = lines.findIndex((l) => /^## History\s*$/.test(l));
  if (h < 0) {
    lines.push('', '## History', entry);
  } else {
    let end = lines.length;
    for (let i = h + 1; i < lines.length; i++) if (/^## /.test(lines[i])) { end = i; break; }
    while (end > h + 1 && !lines[end - 1].trim()) end--;
    lines.splice(end, 0, entry);
  }
  writeText(doc.abs, lines.join('\n') + '\n');
  return { id: doc.fm.id, rel: doc.rel, prev, status };
}

export function renderDecisionList(root, { status } = {}) {
  let list = listDecisions(loadDocs(root));
  if (status) list = list.filter((d) => d.status === status);
  if (!list.length) return status ? `No decisions with status "${status}".` : 'No decisions recorded yet. `ctx playbook decisions` reconstructs them; `ctx decision new "<title>"` adds one.';
  const rows = list.map((d) => [d.id, d.status === 'inferred' ? `inferred·${d.confidence || '?'}` : d.status || '?', d.kind || '', d.title + (d.stub ? ' (not written)' : ''), `.context/${d.rel}`]);
  return textTable([['ID', 'STATUS', 'KIND', 'DECISION', 'FILE'], ...rows]);
}

/**
 * Everything the memory knows about the given paths: the module docs that cover them, the decisions that govern
 * them, and any topical doc that tracks them. Paths may be files, directories, or files that do not exist yet.
 */
export function about(root, inputs) {
  const analyzable = indexFiles(root).files.filter((f) => f.analyzable).map((f) => f.path);
  const docs = loadDocs(root).filter((d) => d.type !== 'generated');
  const out = [];
  for (const raw of inputs) {
    const relTo = (base) => toPosix(path.relative(root, path.resolve(base, raw))).replace(/\/+$/, '');
    const outside = (r) => r === '..' || r.startsWith('../') || path.isAbsolute(r);
    let rel = relTo(process.cwd());
    // Typed from somewhere else (`ctx --root <repo> about src/x.js`): then it is meant relative to the repository.
    if (outside(rel) && !path.isAbsolute(raw)) rel = relTo(root);
    if (outside(rel)) { out.push({ path: raw, error: 'outside this repository' }); continue; }
    if (rel === '') rel = '.';
    const under = rel === '.' ? analyzable : analyzable.filter((p) => p === rel || p.startsWith(rel + '/'));
    const probes = under.length ? under : [rel];
    const hits = { path: rel, modules: [], decisions: [], topics: [] };
    for (const d of docs) {
      const match = makeMatcher(docGlobs(d));
      if (match.empty || !probes.some((p) => match(p))) continue;
      if (d.type === 'module') hits.modules.push({ rel: d.rel, title: d.fm.title || d.rel, summary: d.fm.summary || '', stub: d.stub });
      else if (d.type === 'decision') hits.decisions.push({ id: d.fm.id, status: d.fm.status, confidence: d.fm.confidence, title: d.fm.title || '', rel: d.rel, stub: d.stub });
      else hits.topics.push({ rel: d.rel, title: d.fm.title || d.rel });
    }
    const rank = (d) => (AUTHORITATIVE.has(d.status) ? 0 : d.status === 'inferred' ? 1 : 2);
    hits.decisions.sort((a, b) => rank(a) - rank(b) || String(a.id).localeCompare(String(b.id)));
    out.push(hits);
  }
  return out;
}

export function renderAbout(results) {
  const lines = [];
  for (const r of results) {
    lines.push(r.path);
    if (r.error) { lines.push(`  ${r.error}`, ''); continue; }
    const rows = [];
    for (const m of r.modules) rows.push(['module', `.context/${m.rel}`, m.stub ? '(not written yet)' : m.summary]);
    for (const d of r.decisions) {
      const weight = AUTHORITATIVE.has(d.status) ? `${d.status} — binding` : d.status === 'inferred' ? `inferred, ${d.confidence || '?'} confidence` : d.status;
      rows.push(['decision', `.context/${d.rel}`, `${d.id} [${weight}] ${d.title}`]);
    }
    for (const t of r.topics) rows.push(['topic', `.context/${t.rel}`, t.title]);
    if (!rows.length) lines.push('  no module doc or decision covers this path yet');
    else lines.push(textTable(rows, { indent: '  ' }));
    lines.push('');
  }
  return lines.join('\n').trimEnd();
}
