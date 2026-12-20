// Mechanical validation of the knowledge base: schema, citations, links, leftovers, leaked secrets.
// It proves that what the docs point at exists — not that the docs are right. The `finalize` playbook covers the rest.
import fs from 'node:fs';
import path from 'node:path';
import { indexFiles } from './files.mjs';
import { loadDocs, GUIDE_MARKER, TOPICS, DECISION_STATUSES, CONFIDENCES, ORIGINS, KINDS, docGlobs, hasKb } from './kb.mjs';
import { parseCitation, resolveCitation, proseLines, isHistorical, reconcileCitations } from './citations.mjs';
import { git, gitHead, isGitRepo, exists, makeMatcher, c, plural } from './util.mjs';

export { parseCitation };

// The brief is loaded into every session. Past the budget `check` warns; past the limit it refuses.
export const BRIEF_BUDGET = { lines: 130, bytes: 7000 };
export const BRIEF_LIMIT = { lines: 200, bytes: 12000 };
const COVERAGE = ['full', 'partial'];

const SECRET_PATTERNS = [
  [/AKIA[0-9A-Z]{16}/, 'AWS access key id'],
  [/\bsk-[A-Za-z0-9_-]{20,}/, 'API secret key'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, 'GitHub token'],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}/, 'Slack token'],
  [/-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/, 'private key'],
  [/\b(?:password|passwd|secret|token|api[_-]?key)\b\s*[:=]\s*["'][^"'\s<>{}$]{12,}["']/i, 'hard-coded credential'],
  [/\b[a-z][a-z0-9+.-]*:\/\/[^\s:@/`]+:[^\s:@/<>{}$*`]{6,}@[^\s/`]+/i, 'URL with an embedded password'],
];

const isCommitish = (t) => /^[0-9a-f]{7,40}$/.test(t) && /\d/.test(t) && /[a-f]/.test(t);

function lineCounter(root, index) {
  const known = new Map(index.files.filter((f) => f.sha).map((f) => [f.path, f.lines]));
  return (rel) => {
    if (known.has(rel)) return known.get(rel);
    try {
      const text = fs.readFileSync(path.join(root, rel), 'utf8');
      const n = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
      known.set(rel, n);
      return n;
    } catch { return null; }
  };
}

/** Validate the knowledge base. Returns { errors, warnings, stats }, each finding as { doc, line, msg }. */
export function runCheck(root) {
  const errors = [];
  const warnings = [];
  const stats = { docs: 0, stubs: 0, citations: 0, citations_ok: 0, commits: 0, commits_ok: 0, links: 0, commit_check: 'on' };
  if (!hasKb(root)) {
    errors.push({ doc: '.context/', line: 0, msg: 'no knowledge base here — run `ctx init`' });
    return { errors, warnings, moved: [], changed: [], stats };
  }
  const index = indexFiles(root);
  const analyzable = index.files.filter((f) => f.analyzable);
  const linesOf = lineCounter(root, index);
  const docs = loadDocs(root);
  // Citations whose lines moved or were edited since the last sync. Reported apart from errors and warnings:
  // `ctx relocate` settles the first kind, re-reading and `ctx sync --verified` the second.
  const { moved, changed } = reconcileCitations(root, docs);
  const renumbered = new Set([...moved, ...changed].filter((x) => x.to).map((x) => `${x.doc}:${x.line}:${x.from || x.token}`));
  const byBase = new Map();
  const extensions = new Set();
  for (const f of index.files) {
    const base = f.path.slice(f.path.lastIndexOf('/') + 1);
    if (!byBase.has(base)) byBase.set(base, []);
    byBase.get(base).push(f.path);
    if (base.includes('.')) extensions.add(base.slice(base.lastIndexOf('.')));
  }
  const rels = new Set(docs.map((d) => d.rel));
  const err = (doc, line, msg) => errors.push({ doc, line, msg });
  const warn = (doc, line, msg) => warnings.push({ doc, line, msg });

  for (const required of ['BRIEF.md', ...TOPICS.map((t) => t.file)]) {
    if (!rels.has(required)) err(required, 0, 'missing — run `ctx init` to scaffold it');
  }

  const commitRefs = [];
  const decisionIds = new Map();
  for (const d of docs) {
    if (d.type === 'generated') continue;
    stats.docs++;
    if (d.stub) stats.stubs++;
    if (!d.hasFm) err(d.rel, 1, 'no frontmatter block (expected `---` … `---` at the top)');
    for (const e of d.fmErrors) err(d.rel, 1, e);
    if (!d.stub) {
      if (!d.fm.title) warn(d.rel, 1, 'frontmatter has no `title`');
      if (!d.fm.summary && d.type !== 'brief') warn(d.rel, 1, 'frontmatter has no `summary` — the index will show a blank line for this doc');
    }

    const globs = docGlobs(d);
    if (d.type === 'module') {
      if (!globs.length) err(d.rel, 1, '`covers` is empty — a module doc must say which paths it describes');
      else if (!analyzable.some((f) => makeMatcher(globs)(f.path))) warn(d.rel, 1, `\`covers\` matches no files (${globs.join(', ')}) — was the code moved or deleted?`);
      if (!d.stub && !COVERAGE.includes(d.fm.coverage)) warn(d.rel, 1, `\`coverage\` should say how much of the unit was read: ${COVERAGE.join(' | ')} (found ${JSON.stringify(d.fm.coverage)})`);
    }
    if (d.type === 'area') {
      if (!globs.length) err(d.rel, 1, '`covers` is empty — an area doc must say which paths its modules describe');
      else if (!analyzable.some((f) => makeMatcher(globs)(f.path))) warn(d.rel, 1, `\`covers\` matches no files (${globs.join(', ')}) — was the code moved or deleted?`);
    }

    let citations = 0;
    if (d.type === 'decision') {
      const fromName = /^decisions\/(D-\d+)/.exec(d.rel);
      const id = d.fm.id;
      if (!id || !/^D-\d{4,}$/.test(String(id))) err(d.rel, 1, `\`id\` must look like D-0001 (found ${JSON.stringify(id)})`);
      else if (fromName && fromName[1] !== id) err(d.rel, 1, `\`id\` ${id} does not match the file name`);
      if (id) {
        if (decisionIds.has(id)) err(d.rel, 1, `duplicate decision id ${id} (also ${decisionIds.get(id)})`);
        else decisionIds.set(id, d.rel);
      }
      if (!DECISION_STATUSES.includes(d.fm.status)) err(d.rel, 1, `\`status\` must be one of ${DECISION_STATUSES.join(', ')} (found ${JSON.stringify(d.fm.status)})`);
      // A record that is still a template may leave confidence open; a written one may not, and a wrong value never passes.
      if (d.fm.status === 'inferred' && !CONFIDENCES.includes(d.fm.confidence) && (!d.stub || d.fm.confidence != null)) err(d.rel, 1, `an inferred decision needs \`confidence\`: ${CONFIDENCES.join(' | ')}`);
      if (d.fm.origin && !ORIGINS.includes(d.fm.origin)) warn(d.rel, 1, `\`origin\` should be one of ${ORIGINS.join(', ')}`);
      if (d.fm.kind && !KINDS.includes(d.fm.kind)) warn(d.rel, 1, `\`kind\` should be one of ${KINDS.join(', ')}`);
      if (d.fm.status === 'superseded' && !d.fm.superseded_by) warn(d.rel, 1, 'superseded but `superseded_by` is not set');
      if (!d.stub && !globs.length) warn(d.rel, 1, '`affects` is empty — `ctx about` cannot surface this decision and it will never be flagged for re-check');
      if (!d.stub && !/^##\s+Evidence\b/m.test(d.body)) warn(d.rel, 1, 'no "## Evidence" section');
    }

    // Secrets are looked for everywhere, frontmatter and code blocks included: summaries are copied into the index.
    d.text.split('\n').forEach((text, i) => {
      for (const [re, label] of SECRET_PATTERNS) if (re.test(text)) err(d.rel, i + 1, `possible ${label} — never copy secret values into the knowledge base`);
    });

    const historical = isHistorical(d); // a record of the past: the code it cites is allowed to be gone
    let guides = 0;
    proseLines(d.body, (text, i) => {
      const ln = d.bodyLine + i;
      if (text.trimStart().startsWith(GUIDE_MARKER)) guides++;

      for (const m of text.matchAll(/`([^`\n]+)`/g)) {
        const tok = m[1];
        if (isCommitish(tok)) { commitRefs.push({ doc: d.rel, line: ln, sha: tok }); citations++; continue; }
        const cite = parseCitation(tok);
        if (!cite) continue;
        const found = resolveCitation(root, d.rel, cite);
        if (historical) { if (found) citations++; continue; }
        if (found) {
          stats.citations++;
          citations++;
          let ok = true;
          if (cite.line != null) {
            const n = linesOf(found);
            const last = cite.end ?? cite.line;
            if (n != null && (cite.line < 1 || last > n || last < cite.line)) {
              ok = false;
              // If the fingerprint from the last sync still finds the line, this is listed under "moved" instead.
              if (!renumbered.has(`${d.rel}:${ln}:${tok}`)) err(d.rel, ln, `\`${tok}\` — ${last > n ? `the file has ${n} lines` : 'not a valid line range'}; find the code again and fix the number`);
            }
          }
          if (ok) stats.citations_ok++;
        } else if (cite.line != null && cite.hasSlash) {
          stats.citations++;
          err(d.rel, ln, `\`${tok}\` — file not found`);
        } else if (cite.line != null && cite.hasExt) {
          // A bare file name with a line number. Unverifiable as written, so it has to become a real path.
          const matches = byBase.get(cite.path) || [];
          const ext = cite.path.slice(cite.path.lastIndexOf('.'));
          if (matches.length) {
            stats.citations++;
            err(d.rel, ln, `\`${tok}\` — cite the path from the repository root so it can be verified (${matches.length === 1 ? matches[0] : `one of ${matches.slice(0, 3).join(', ')}`})`);
          } else if (extensions.has(ext)) {
            stats.citations++;
            err(d.rel, ln, `\`${tok}\` — file not found`);
          }
        } else if (cite.hasSlash && (cite.hasExt || cite.isDir)) {
          stats.citations++;
          warn(d.rel, ln, `\`${tok}\` — path not found (if it no longer exists, say so in prose rather than citing it)`);
        }
      }

      for (const m of text.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
        let target = m[1];
        if (/^(https?:|mailto:|#)/.test(target)) continue;
        target = target.replace(/[#?].*$/, '');
        try { target = decodeURI(target); } catch { /* keep the raw target */ }
        if (!target) continue;
        stats.links++;
        const abs = target.startsWith('/') ? path.join(root, target) : path.resolve(path.dirname(d.abs), target);
        if (!exists(abs)) err(d.rel, ln, `broken link → ${m[1]}`);
      }
    });
    if (guides && !d.stub) warn(d.rel, 1, `${plural(guides, 'leftover template guide comment')} — delete them once the section is written`);
    if (d.type === 'decision' && !d.stub && d.fm.status === 'inferred' && citations === 0) {
      (d.fm.confidence === 'high' ? err : warn)(d.rel, 1, d.fm.confidence === 'high'
        ? '`confidence: high` with no cited evidence — cite the code/commit that states the reason, or lower the confidence'
        : 'no evidence cited — add `path:line` or commit citations, or move this to open-questions.md');
    }
    if (d.type === 'brief' && !d.stub) {
      const n = d.text.split('\n').length - (d.text.endsWith('\n') ? 1 : 0);
      const bytes = Buffer.byteLength(d.text);
      const size = `now ${n} lines, ${bytes} bytes`;
      if (n > BRIEF_LIMIT.lines || bytes > BRIEF_LIMIT.bytes) err(d.rel, 1, `the brief is loaded into every session and is over the limit of ${BRIEF_LIMIT.lines} lines / ${BRIEF_LIMIT.bytes} bytes (${size}) — move detail into the topical docs`);
      else if (n > BRIEF_BUDGET.lines || bytes > BRIEF_BUDGET.bytes) warn(d.rel, 1, `the brief is loaded into every session — keep it within ${BRIEF_BUDGET.lines} lines / ${BRIEF_BUDGET.bytes} bytes (${size})`);
    }
  }

  // Commit citations, verified in one batch.
  stats.commits = commitRefs.length;
  if (commitRefs.length) {
    const shallow = (git(root, ['rev-parse', '--is-shallow-repository']) || '').trim() === 'true';
    if (!isGitRepo(root) || !gitHead(root)) {
      stats.commit_check = 'skipped (no git history)';
    } else if (shallow) {
      stats.commit_check = 'skipped (shallow clone)';
    } else {
      const out = git(root, ['cat-file', '--batch-check'], { input: commitRefs.map((r) => r.sha).join('\n') + '\n' });
      const res = (out || '').split('\n');
      commitRefs.forEach((r, i) => {
        if (/ commit \d+$/.test(res[i] || '')) { stats.commits_ok++; return; }
        const why = /ambiguous/.test(res[i] || '') ? 'an ambiguous abbreviation: use more characters' : 'not a commit in this repository; if it was never meant as one, take it out of backticks';
        err(r.doc, r.line, `\`${r.sha}\` — ${why}`);
      });
    }
  }

  const byDoc = (a, b) => a.doc.localeCompare(b.doc) || a.line - b.line;
  return { errors: errors.sort(byDoc), warnings: warnings.sort(byDoc), moved, changed, stats };
}

/**
 * Narrow a check result to some docs: each of `only` is a doc path relative to .context/, or a folder of docs.
 * The whole knowledge base is still validated; this only decides what is reported.
 */
export function filterCheck(result, only) {
  const keep = (f) => only.some((o) => f.doc === o || f.doc.startsWith(`${o}/`));
  return { ...result, errors: result.errors.filter(keep), warnings: result.warnings.filter(keep), moved: result.moved.filter(keep), changed: result.changed.filter(keep), scope: only };
}

/** The two lists of drifted citations, as shown by `check`, `relocate` and a refused `sync`. */
export function renderDrift({ moved = [], changed = [] }, { max = 30, done = false } = {}) {
  const lines = [];
  const block = (title, list, row) => {
    if (!list.length) return;
    lines.push('', c.yellow(c.bold(title)));
    for (const x of list.slice(0, max)) lines.push(`  ${x.doc}:${x.line}  ${row(x)}`);
    if (list.length > max) lines.push(c.dim(`  … and ${list.length - max} more`));
  };
  block(`MOVED (${moved.length}) — same code, different line${done ? '; re-pointed' : '; `ctx relocate` re-points these'}`, moved, (x) => `\`${x.from}\` → \`${x.to}\``);
  block(`CHANGED (${changed.length}) — the cited code was edited since the last sync; re-read it, then fix the doc or stand by it`, changed, (x) => `\`${x.token}\`${x.to ? ` (now \`${x.to}\`)` : ''}${x.rewritten ? ' — this sentence was edited after its citation was last recorded, and the line on record is not this one' : ''}`);
  return lines;
}

export function renderCheck(result) {
  const { errors, warnings, stats } = result;
  const scoped = Array.isArray(result.scope) && result.scope.length > 0;
  const lines = [];
  const cites = `${stats.citations_ok}/${stats.citations} file citations resolve`;
  const commits = stats.commits ? `, ${stats.commit_check === 'on' ? `${stats.commits_ok}/${stats.commits} commits verified` : `commit check ${stats.commit_check}`}` : '';
  lines.push(c.bold('ctx check') + c.dim(`  ${plural(stats.docs, 'doc')}${stats.stubs ? ` (${stats.stubs} not written)` : ''}, ${cites}${commits}, ${plural(stats.links, 'link')}`));
  const block = (title, list, color) => {
    if (!list.length) return;
    lines.push('', color(c.bold(`${title} (${list.length})`)));
    for (const f of list) lines.push(`  ${f.doc}${f.line ? ':' + f.line : ''}  ${f.msg}`);
  };
  block('ERRORS', errors, c.red);
  block('WARNINGS', warnings, c.yellow);
  lines.push(...renderDrift(result, { max: scoped ? Infinity : 30 }));
  if (scoped) lines.push('', c.dim(`Showing findings for ${result.scope.join(', ')} only.`));
  lines.push('');
  const drifted = (result.moved || []).length + (result.changed || []).length;
  if (errors.length) lines.push(c.red(`${plural(errors.length, 'error')} — fix these; \`ctx sync\` refuses to stamp a knowledge base that fails check.`));
  else if (!warnings.length && !drifted) lines.push(c.green('No problems found.'));
  else {
    const rest = [];
    if (warnings.length) rest.push(plural(warnings.length, 'warning'));
    if (drifted) rest.push(`${plural(drifted, 'citation')} to bring back in line with the code`);
    lines.push(c.green('No errors.') + ` ${rest.join(', ')}.`);
  }
  return lines.join('\n');
}
