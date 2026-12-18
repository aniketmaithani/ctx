// Freshness: which docs still describe the code, which trail it, and what is not documented at all.
import { indexFiles } from './files.mjs';
import { partitionUnits, DEFAULT_UNIT_TOKENS, cachePath } from './scan.mjs';
import { hasKb, loadDocs, loadState, loadConfig, docGlobs, docScope, decisionRecord, countQuestions, AUTHORITATIVE, LOG_DOCS } from './kb.mjs';
import { reconcileCitations } from './citations.mjs';
import { git, gitHead, isGitRepo, makeMatcher, readJson, localDate, sha1, c, plural, fmtTokens, textTable } from './util.mjs';

/**
 * Paths that changed since the last sync, or null if unknowable.
 * Prefers the local per-file baseline written by `ctx sync` (exact, git-independent); on a fresh clone that has
 * no baseline it falls back to diffing the working tree against the synced commit.
 */
function changedSince(root, state, analyzable, all) {
  const base = readJson(cachePath(root, 'baseline.json'));
  if (base && base.files && base.synced_at === state.synced_at) {
    const now = new Map(analyzable.map((f) => [f.path, f.sha]));
    const changed = new Set();
    for (const [p, sha] of Object.entries(base.files)) if (now.get(p) !== sha) changed.add(p);
    for (const p of now.keys()) if (!(p in base.files)) changed.add(p);
    return changed;
  }
  const commit = state.commit;
  if (!commit || !isGitRepo(root)) return null;
  if (git(root, ['cat-file', '-e', `${commit}^{commit}`]) == null) return null;
  const diff = git(root, ['diff', '--name-only', '-z', commit]);
  if (diff == null) return null;
  const untracked = git(root, ['ls-files', '-z', '--others', '--exclude-standard']) || '';
  // git also lists the knowledge base itself, ignored files and secrets: keep what is analysed, plus what was deleted.
  const known = new Set(analyzable.map((f) => f.path));
  const present = new Set(all.map((f) => f.path));
  // The synced state was that commit plus whatever was uncommitted at the time (`state.dirty`): a file that still
  // has the content it had then has not changed, even though git lists it.
  const dirty = state.dirty || {};
  const now = new Map(all.filter((f) => f.sha).map((f) => [f.path, f.sha]));
  const asSynced = (p) => p in dirty && (dirty[p] ?? null) === (now.get(p) ?? null);
  return new Set([...diff.split('\0'), ...untracked.split('\0'), ...Object.keys(dirty)]
    .filter((p) => p && (known.has(p) || !present.has(p)) && !p.startsWith('.context/') && !asSynced(p)));
}

/**
 * Compare the knowledge base against the working tree.
 * Doc states: fresh · stale (files it covers changed since sync) · review (a whole-repo doc, and something
 * changed since sync) · stub (not written) · unsynced (written or edited since `ctx sync` last stamped it) ·
 * untracked (a synced decision without `affects`: no code change can flag it).
 */
export function computeStatus(root) {
  if (!hasKb(root)) return null;
  const index = indexFiles(root);
  const analyzable = index.files.filter((f) => f.analyzable);
  const docs = loadDocs(root);
  const state = loadState(root);
  const cfg = loadConfig(root);
  const changed = changedSince(root, state, analyzable, index.files);
  const head = gitHead(root);
  let behind = null;
  let commitKnown = !state.commit;
  if (state.commit && head) {
    const n = git(root, ['rev-list', '--count', `${state.commit}..HEAD`]);
    commitKnown = n != null;
    behind = n == null ? null : Number(n.trim());
  }

  // Citations whose lines moved or were edited since the last sync, per doc.
  const cites = reconcileCitations(root, docs);
  const driftOf = (rel) => ({ moved: cites.moved.filter((x) => x.doc === rel).length, changed: cites.changed.filter((x) => x.doc === rel).length });

  const entries = [];
  const decisions = [];
  const moduleMatchers = [];
  for (const d of docs) {
    if (d.type === 'generated') continue;
    const globs = docGlobs(d);
    const dig = docScope(d, analyzable);
    if (d.type === 'module' && dig) moduleMatchers.push({ rel: d.rel, match: makeMatcher(globs) });
    const base = state.docs[d.rel];
    // The stamp covers the doc's own text too: an edit that was never synced has not reached the index or the bridge files.
    const edited = Boolean(base && base.text && base.text !== sha1(d.text));
    let st;
    if (d.stub) st = 'stub';
    else if (!dig) st = edited ? 'unsynced' : LOG_DOCS.has(d.rel) ? 'fresh' : base ? 'untracked' : 'unsynced';
    else if (!base) st = 'unsynced';
    else if (base.digest !== dig.digest) st = dig.whole ? 'review' : 'stale';
    else st = edited ? 'unsynced' : 'fresh';
    let changedFiles = [];
    if (st === 'stale' && changed) {
      const match = makeMatcher(globs);
      changedFiles = [...changed].filter((p) => match(p)).sort();
    }
    const entry = { rel: d.rel, type: d.type, title: d.fm.title || d.rel, summary: d.fm.summary || '', state: st, files: dig && !dig.whole ? dig.count : 0, changed: changedFiles, citations: driftOf(d.rel) };
    if (d.type === 'decision') {
      const rec = decisionRecord(d);
      decisions.push({ ...rec, state: st, changed: changedFiles, citations: entry.citations });
    } else {
      entries.push(entry);
    }
  }

  const uncovered = analyzable.filter((f) => !moduleMatchers.some((m) => m.match(f.path)));
  const uncoveredSet = new Set(uncovered.map((f) => f.path));
  const docRels = new Set(docs.map((d) => d.rel));
  const undocumented = [];
  if (uncovered.length) {
    for (const u of partitionUnits(index.files, Number(cfg.unit_tokens) || DEFAULT_UNIT_TOKENS)) {
      const missing = u.files.filter((p) => uncoveredSet.has(p));
      if (!missing.length) continue;
      undocumented.push({ id: u.id, doc: u.doc, covers: u.covers, files: missing.length, total: u.file_count, tokens: u.tokens, doc_exists: docRels.has(u.doc), sample: missing.slice(0, 5) });
    }
  }

  const count = (list, st) => list.filter((e) => e.state === st).length;
  const live = decisions.filter((d) => d.status !== 'superseded' && d.status !== 'rejected');
  const analyzablePaths = new Set(analyzable.map((f) => f.path));
  const existsNow = new Set(index.files.map((f) => f.path));
  return {
    root,
    synced_at: state.synced_at,
    commit: state.commit,
    head,
    behind,
    commit_known: commitKnown,
    docs: entries,
    decisions,
    undocumented,
    uncovered_files: uncovered.length,
    questions: countQuestions(root),
    changed_files: changed ? [...changed].filter((p) => analyzablePaths.has(p) || (!existsNow.has(p) && !p.startsWith('.context/'))).sort() : null,
    totals: {
      docs: entries.length,
      fresh: count(entries, 'fresh'),
      stale: count(entries, 'stale'),
      review: count(entries, 'review'),
      stub: count(entries, 'stub'),
      unsynced: count(entries, 'unsynced'),
      citations_moved: cites.moved.length,
      citations_changed: cites.changed.length,
      decisions: decisions.length,
      decisions_unsynced: count(decisions, 'unsynced'),
      decisions_by_status: decisions.reduce((acc, d) => { acc[d.status || 'unknown'] = (acc[d.status || 'unknown'] || 0) + 1; return acc; }, {}),
      authoritative: decisions.filter((d) => AUTHORITATIVE.has(d.status)).length,
      decisions_to_recheck: live.filter((d) => d.state === 'stale').length,
      decision_stubs: count(decisions, 'stub'),
    },
  };
}

const listFiles = (paths, max = 3) => (paths.length <= max ? paths.join(', ') : `${paths.slice(0, max).join(', ')}, +${paths.length - max} more`);

/** True when nothing needs attention. */
export function isClean(s) {
  const t = s.totals;
  return !t.stale && !t.review && !t.stub && !t.unsynced && !t.decisions_unsynced && !s.undocumented.length
    && !t.decisions_to_recheck && !t.decision_stubs && !t.citations_moved && !t.citations_changed;
}

/** True when the knowledge base is scaffolding only: nothing has been written yet. */
export function isBlank(s) {
  return !s.totals.decisions && s.docs.length > 0 && s.docs.every((d) => d.state === 'stub' || d.rel === 'journal.md');
}

export function syncLine(s) {
  if (!s.synced_at) return 'never synced';
  const at = s.commit ? ` at ${s.commit.slice(0, 7)}` : '';
  const behind = s.behind ? `, ${plural(s.behind, 'commit')} behind HEAD` : '';
  const lost = s.commit && !s.commit_known ? ', baseline commit not found in this clone' : '';
  return `synced ${localDate(new Date(s.synced_at))}${at}${behind}${lost}`;
}

/** Plain-text status for terminals and for embedding in the refresh playbook. */
export function renderStatus(s, { name = '', plain = false } = {}) {
  const col = plain ? { bold: (x) => x, dim: (x) => x, red: (x) => x, green: (x) => x, yellow: (x) => x, cyan: (x) => x } : c;
  const t = s.totals;
  const lines = [];
  lines.push(col.bold(`ctx status${name ? ' — ' + name : ''}`) + col.dim(`  (${syncLine(s)})`));
  lines.push('');
  const parts = [`${t.fresh} fresh`];
  if (t.stale) parts.push(col.yellow(`${t.stale} stale`));
  if (t.review) parts.push(col.yellow(`${t.review} to review`));
  if (t.stub) parts.push(col.yellow(`${t.stub} not written`));
  if (t.unsynced) parts.push(col.yellow(`${t.unsynced} unsynced`));
  lines.push(`Docs       ${plural(t.docs, 'doc')} · ${parts.join(' · ')}`);
  const by = t.decisions_by_status;
  const dparts = Object.keys(by).length ? Object.entries(by).map(([k, v]) => `${v} ${k}`).join(' · ') : 'none recorded';
  lines.push(`Decisions  ${t.decisions} · ${dparts}${t.decisions_to_recheck ? ' · ' + col.yellow(`${t.decisions_to_recheck} to re-check`) : ''}`);
  lines.push(`Questions  ${s.questions.open} open · ${s.questions.answered} answered`);

  const stale = s.docs.filter((d) => d.state === 'stale');
  if (stale.length) {
    lines.push('', col.bold('STALE — covered code changed since last sync'));
    lines.push(textTable(stale.map((d) => [d.rel, d.changed.length ? `${plural(d.changed.length, 'file')} changed: ${listFiles(d.changed)}` : 'covered files changed']), { indent: '  ' }));
  }
  const review = s.docs.filter((d) => d.state === 'review');
  if (review.length) {
    const n = s.changed_files ? s.changed_files.length : 0;
    lines.push('', col.bold(`TO REVIEW — whole-repo docs; ${n ? `${plural(n, 'file')} changed` : 'code changed'} since they were last checked`));
    if (n) lines.push(`  changed: ${listFiles(s.changed_files, 6)}`);
    lines.push(`  ${review.map((d) => d.rel).join(', ')}`);
  }
  const stubs = s.docs.filter((d) => d.state === 'stub');
  if (stubs.length) {
    lines.push('', col.bold('NOT WRITTEN — still a template'));
    lines.push(textTable(stubs.map((d) => [d.rel, d.type === 'module' ? `${plural(d.files, 'file')}` : '']), { indent: '  ' }));
  }
  const unsynced = [...s.docs, ...s.decisions].filter((d) => d.state === 'unsynced');
  if (unsynced.length) {
    lines.push('', col.bold('UNSYNCED — written or edited since the last stamp; run `ctx sync`'));
    lines.push(unsynced.map((d) => '  ' + d.rel).join('\n'));
  }
  const drifted = [...s.docs, ...s.decisions].filter((d) => d.citations.moved || d.citations.changed);
  if (drifted.length) {
    lines.push('', col.bold('CITATIONS — cited lines moved or were edited since last sync'));
    lines.push(textTable(drifted.map((d) => [d.rel, [d.citations.moved ? `${d.citations.moved} moved` : '', d.citations.changed ? `${d.citations.changed} changed` : ''].filter(Boolean).join(' · ')]), { indent: '  ' }));
    lines.push(col.dim(`  ${t.citations_moved ? '`ctx relocate` re-points the moved ones. ' : ''}${t.citations_changed ? 'Changed ones need re-reading: `ctx check` lists them.' : ''}`.trimEnd()));
  }
  if (s.undocumented.length) {
    lines.push('', col.bold('UNDOCUMENTED — code no module doc covers'));
    lines.push(textTable(s.undocumented.map((u) => [
      u.id,
      `${plural(u.files, 'file')}${u.files < u.total ? ` of ${u.total}` : ''} (~${fmtTokens(u.tokens)} tokens)`,
      u.doc_exists ? `add to \`covers\` in ${u.doc}: ${listFiles(u.sample)}` : `→ ${u.doc}`,
    ]), { indent: '  ' }));
  }
  const recheck = s.decisions.filter((d) => d.state === 'stale' && d.status !== 'superseded' && d.status !== 'rejected');
  if (recheck.length) {
    lines.push('', col.bold('DECISIONS TO RE-CHECK — the code they govern changed'));
    lines.push(textTable(recheck.map((d) => [d.id, `[${d.status}]`, d.title, d.changed.length ? listFiles(d.changed, 2) : '']), { indent: '  ' }));
  }
  const dstubs = s.decisions.filter((d) => d.state === 'stub');
  if (dstubs.length) {
    lines.push('', col.bold('DECISION RECORDS NOT WRITTEN'));
    lines.push(dstubs.map((d) => `  ${d.id}  ${d.title}`).join('\n'));
  }
  lines.push('');
  const unwrittenModules = s.docs.filter((d) => d.type === 'module' && d.state === 'stub').length;
  if (isClean(s)) lines.push(col.green('Memory is in sync with the code.'));
  else if (isBlank(s)) lines.push(`Next: have an agent run ${col.cyan('ctx playbook init')} and follow it (${col.cyan('/ctx init')} in Claude Code or Codex), or ${col.cyan('ctx analyze')} for a headless run.`);
  else if (!s.synced_at && (t.stub || !t.decisions)) lines.push(`Next: ${col.cyan('ctx playbook init')} (or ${col.cyan('ctx analyze')}) — it resumes where the analysis stopped${unwrittenModules ? `: ${plural(unwrittenModules, 'unit')} left to map` : ''}.`);
  else if (!t.stale && !t.review && !t.stub && !s.undocumented.length && !t.decisions_to_recheck && !t.decision_stubs && !t.citations_changed) {
    lines.push(t.unsynced || t.decisions_unsynced
      ? `Next: ${col.cyan('ctx sync')} to stamp what was written.`
      : `Next: ${col.cyan('ctx relocate')} to re-point the citations that moved.`);
  }
  else lines.push(`Next: ${col.cyan('ctx playbook refresh')} — an agent updates exactly what is listed above, then runs ${col.cyan('ctx sync')}.`);
  return lines.join('\n');
}

/** A few lines for a SessionStart hook: enough for an agent to know how far to trust the memory. */
export function renderHook(s) {
  const t = s.totals;
  if (isBlank(s)) {
    return '[ctx] .context/ is scaffolded but not written yet. Run `ctx playbook init` and follow it to build the project memory.';
  }
  const lines = [];
  if (isClean(s)) {
    lines.push(`[ctx] Project memory (.context/) is in sync with the code: ${plural(t.docs, 'doc')}, ${plural(t.decisions, 'decision record')} (${t.authoritative} binding). Start from .context/BRIEF.md; before editing a path run \`ctx about <path>\`.`);
    return lines.join('\n');
  }
  lines.push(`[ctx] Project memory (.context/) ${syncLine(s)}.`);
  const issues = [];
  const stale = s.docs.filter((d) => d.state === 'stale');
  if (stale.length) issues.push(`${stale.length} stale: ${listFiles(stale.map((d) => d.rel), 4)}`);
  if (t.review) issues.push(`${t.review} whole-repo doc(s) to review after code changes`);
  if (t.stub) issues.push(`${t.stub} not written`);
  if (s.undocumented.length) issues.push(`${s.undocumented.length} undocumented area(s): ${listFiles(s.undocumented.map((u) => u.id), 3)}`);
  if (t.decisions_to_recheck) issues.push(`${t.decisions_to_recheck} decision(s) to re-check`);
  if (t.decision_stubs) issues.push(`${plural(t.decision_stubs, 'decision record')} not written`);
  if (t.unsynced + t.decisions_unsynced) issues.push(`${t.unsynced + t.decisions_unsynced} unsynced`);
  const drift = t.citations_moved + t.citations_changed;
  if (drift) issues.push(`${plural(drift, 'citation')} pointing at lines that moved or changed (\`ctx relocate\`)`);
  lines.push(`[ctx] ${issues.join(' · ')}.`);
  lines.push('[ctx] Trust the code over a stale doc. `ctx status` for detail, `ctx playbook refresh` to update, `ctx about <path>` before editing.');
  return lines.join('\n');
}
