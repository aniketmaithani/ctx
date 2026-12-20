// Playbooks: the instructions an agent follows, rendered with this repository's facts.
// They live in the tool (not copied into each repo) so every agent, in every repo, runs the current version.
import path from 'node:path';
import { loadScan, runScan, summarizeScan } from './scan.mjs';
import { loadSignals, mineSignals, summarizeSignals, unitHistory } from './signals.mjs';
import { computeStatus, renderStatus } from './status.mjs';
import { loadDocs, loadState, listDecisions, hasKb, docGlobs } from './kb.mjs';
import { reconcileCitations } from './citations.mjs';
import { runInit, scaffold, ensureUnitStub, ensureAreaStub, assertProjectDir } from './init.mjs';
import { readText, exists, fmtNum, fmtTokens, mdTable, makeMatcher, fillTemplate, CtxError, TOOL_ROOT } from './util.mjs';

export const PLAYBOOKS = {
  init: 'Build the whole knowledge base: map every unit, synthesize, reconstruct decisions, verify',
  map: 'Document one unit: ctx playbook map <unit>',
  area: 'Summarize one area of a large repository from its module docs: ctx playbook area <area>',
  synthesize: 'Write the topical docs from the module docs',
  decisions: 'Reconstruct why the code is the way it is, as evidence-backed decision records',
  finalize: 'Verify the docs against the code, write the brief, sync',
  refresh: 'Update exactly what went stale since the last sync',
  feature: 'Build or change something using the memory: ctx playbook feature "<task>"',
  why: 'Answer a "why is it like this?" question: ctx playbook why "<question>"',
  record: 'Record a decision made now, with its real reasons: ctx playbook record "<decision>"',
};

/** How an agent should invoke this tool: `ctx` when it is on PATH, otherwise the absolute script. */
export function ctxCommand() {
  if (process.env.CTX_CMD) return process.env.CTX_CMD;
  const onPath = (process.env.PATH || '').split(path.delimiter).some((d) => d && exists(path.join(d, 'ctx')));
  if (onPath) return 'ctx';
  const script = path.join(TOOL_ROOT, 'bin', 'ctx.mjs');
  return `node ${/\s/.test(script) ? JSON.stringify(script) : script}`;
}

function render(name, vars) {
  const text = readText(path.join(TOOL_ROOT, 'playbooks', `${name}.md`));
  const rules = readText(path.join(TOOL_ROOT, 'playbooks', '_rules.md'));
  if (text == null || rules == null) throw new CtxError(`playbook "${name}" is missing from the ctx installation at ${TOOL_ROOT}`);
  // The ground rules are filled first, so a value that happens to contain `{{…}}` is never expanded twice.
  return fillTemplate(text.replace('{{> rules}}', () => rules.trim()), vars, `playbook "${name}"`);
}

/**
 * A unit by its id, by the directory it covers, or by the path of its doc.
 * The id is tried exactly as given first: a repository may have a `modules/` directory of its own, so the
 * `modules/` prefix is only read as "the doc path" when nothing matches the literal.
 */
export function findUnit(scan, wanted) {
  const clean = String(wanted || '').replace(/^\.\//, '').replace(/\/+$/, '');
  const byId = (id) => scan.units.find((u) => u.id === id) || scan.units.find((u) => u.id === `${id}/_rest`);
  if (clean === '.' || clean === '') return scan.units.find((u) => u.id === '_root') || null;
  const literal = byId(clean);
  if (literal) return literal;
  const doc = clean.replace(/^\.context\//, '');
  const byDoc = scan.units.find((u) => u.doc === doc || u.doc === `${doc}.md`);
  if (byDoc) return byDoc;
  return /^modules\//.test(doc) ? byId(doc.replace(/^modules\//, '').replace(/\.md$/, '')) || null : null;
}

function unitsTable(scan, docs) {
  const byRel = new Map(docs.map((d) => [d.rel, d]));
  const rows = [['Unit', 'Files', '~Tokens', 'Doc', 'State']];
  const seen = new Set();
  for (const u of scan.units) {
    const d = byRel.get(u.doc);
    if (!d) continue; // already covered by another doc's `covers`
    seen.add(u.doc);
    rows.push(['`' + u.id + '`', fmtNum(u.file_count), fmtTokens(u.tokens) + (u.oversized ? ' (oversized)' : ''), '`.context/' + u.doc + '`', d.stub ? '**to write**' : 'written']);
  }
  for (const d of docs) {
    if (d.type === 'module' && !seen.has(d.rel)) rows.push(['`' + (d.fm.unit || d.rel) + '`', '', '', '`.context/' + d.rel + '`', d.stub ? '**to write**' : 'written']);
  }
  return mdTable(rows);
}

function filesTable(unit, scan) {
  const info = new Map(scan.files.map((f) => [f.path, f]));
  const MAX = 220;
  const rows = [['File', 'Lines', 'Kind']];
  for (const p of unit.files.slice(0, MAX)) {
    const f = info.get(p) || {};
    rows.push(['`' + p + '`', fmtNum(f.lines), f.kind || '']);
  }
  let out = mdTable(rows);
  if (unit.files.length > MAX) out += `\n\n…and ${unit.files.length - MAX} more — the full list is in \`.context/.cache/scan.json\` under \`units\`.`;
  return out;
}

function notReadNote(unit, scan) {
  const match = makeMatcher(unit.covers);
  const others = scan.files.filter((f) => !f.analyzable && match(f.path));
  if (!others.length) return '';
  const counts = {};
  for (const f of others) { const k = f.large ? 'oversized text' : f.kind; counts[k] = (counts[k] || 0) + 1; }
  const secrets = others.filter((f) => f.kind === 'secret').map((f) => '`' + f.path + '`');
  const large = others.filter((f) => f.large).map((f) => '`' + f.path + '`');
  let note = `\nAlso under these paths, not for reading: ${Object.entries(counts).map(([k, n]) => `${n} ${k}`).join(', ')}.`;
  if (secrets.length) note += ` **Never open**: ${secrets.slice(0, 8).join(', ')}.`;
  if (large.length) note += ` Skim only if relevant: ${large.slice(0, 6).join(', ')}.`;
  return note + '\n';
}

/** How much work a unit deserves, said in numbers so a small unit does not get a large investigation. */
function effortNote(unit) {
  const reads = Math.max(8, Math.round(unit.file_count * 1.6) + 6);
  const lines = unit.tokens < 6000 ? '60–120' : unit.tokens < 20000 ? '100–160' : '140–220';
  return `About ${reads} tool calls and a doc of roughly ${lines} lines is the right scale for this unit. Reading every file once is the job; going far beyond that is not.`;
}

/** The extra phase of a large repository: area docs, between the module docs and the synthesis. Empty otherwise. */
function areasPhase(scan, docs, ctx, concurrency) {
  const areas = scan.areas || [];
  if (!areas.length) return '';
  const byRel = new Map(docs.map((d) => [d.rel, d]));
  const todo = areas.filter((a) => { const d = byRel.get(a.doc); return !d || d.stub; }).length;
  const rows = [['Area', 'Module docs', 'Doc', 'State'], ...areas.map((a) => { const d = byRel.get(a.doc); return ['`' + a.id + '`', String(a.docs.length), '`.context/' + a.doc + '`', !d || d.stub ? '**to write**' : 'written']; })];
  return `### Phase 1b · Summarize each area — ${todo} of ${areas.length} still to write

This repository has more module docs than one session can read, so they are grouped into areas, and the synthesis reads one area doc per area instead. Once every module doc in an area is written, run \`${ctx} playbook area <area>\` for it and follow it. Delegate them as in phase 1, at most ${concurrency} at a time.

${mdTable(rows)}

`;
}

function signalsFor(root, scan) {
  return loadSignals(root, scan) || mineSignals(root, scan.raw ? scan : runScan(root)); // mining needs a scan fresh from disk
}

/**
 * Render a playbook for this repository. `args` are the positional arguments after the playbook name.
 * `init` and `refresh` rescan and add stubs for new code; the others read the cached scan.
 */
export function renderPlaybook(root, name, args = [], opts = {}) {
  if (!PLAYBOOKS[name]) throw new CtxError(`unknown playbook "${name}". Available: ${Object.keys(PLAYBOOKS).join(', ')}`);
  const ctx = opts.ctxCmd || ctxCommand();
  let preface = '';
  if (!hasKb(root)) {
    if (name !== 'init') throw new CtxError('no knowledge base here yet — run `ctx init` first');
    assertProjectDir(root);
    runInit(root);
    preface = '> `.context/` did not exist, so it was scaffolded just now with default settings.\n\n';
  }

  if (name === 'init' || name === 'refresh') {
    const scan = runScan(root);
    mineSignals(root, scan);
    scaffold(root, scan);
    const docs = loadDocs(root);
    if (name === 'refresh') {
      const state = loadState(root);
      const status = computeStatus(root);
      return render('refresh', { ctx, status_block: renderStatus(status, { name: scan.name, plain: true }), base_commit: state.commit ? state.commit.slice(0, 10) : '<synced commit>' });
    }
    const modules = docs.filter((d) => d.type === 'module');
    return preface + render('init', {
      ctx, name: scan.name, root, scan_summary: summarizeScan(scan), units_table: unitsTable(scan, docs),
      units_todo: modules.filter((d) => d.stub).length, units_total: modules.length, concurrency: opts.concurrency || 3,
      areas_phase: areasPhase(scan, docs, ctx, opts.concurrency || 3),
    });
  }

  let scan = loadScan(root);
  if (name === 'map') {
    if (!args[0]) throw new CtxError(`which unit? ctx playbook map <unit>. Units: ${scan.units.map((u) => u.id).join(', ')}`);
    let unit = findUnit(scan, args[0]);
    if (!unit) { scan = runScan(root); unit = findUnit(scan, args[0]); }
    if (!unit) throw new CtxError(`no unit "${args[0]}". Units: ${scan.units.map((u) => u.id).join(', ')}`);
    const isNew = ensureUnitStub(root, unit);
    const existing = loadDocs(root).find((d) => d.rel === unit.doc);
    const revising = !isNew && existing && !existing.stub;
    // A revision starts from citations that point where the code is now: the ones that only moved are re-pointed
    // here, in this doc alone, before the agent corrects anything by hand. What is left is what it has to re-read.
    const drifted = revising ? reconcileCitations(root, [existing], { write: true }) : { moved: [], changed: [] };
    const edited = drifted.changed.length;
    const declared = existing ? docGlobs(existing) : [];
    const regrouped = revising && (declared.length !== unit.covers.length || declared.some((g) => !unit.covers.includes(g)))
      ? ` The unit is not what the doc says it covers: \`covers\` is ${JSON.stringify(declared)}, the unit is now ${JSON.stringify(unit.covers)}. Set \`covers\` to that, document what joined the unit, and take out what the doc says about code that left it.`
      : '';
    return render('map', {
      ctx, name: scan.name, unit_id: unit.id, doc_path: unit.doc, covers: unit.covers.map((c) => '`' + c + '`').join(', '),
      doc_state: isNew || (existing && existing.stub)
        ? 'It exists as a stub: fill in its sections, then delete the stub marker.'
        : 'It is **already written**: you are revising it. Re-read the code, keep what is still true, correct what is not, and add what is missing. The doc describes the code as it is now: take out anything that is no longer the case rather than narrating what changed.'
          + (edited ? ` \`${ctx} check ${unit.doc}\` lists ${edited} of its citations as CHANGED — code that was edited after the doc cited it. Start with those: each one is a claim that may no longer be true. When you have re-read them all and the doc is right, \`${ctx} relocate --verified ${unit.doc}\` fingerprints every citation in the doc as it stands now, and they leave the list.` : '')
          + (drifted.moved.length ? ` (${drifted.moved.length} of its citations pointed at code that has only moved; their line numbers were rewritten just now.)` : '') + regrouped,
      effort: effortNote(unit),
      file_count: fmtNum(unit.file_count), tokens: fmtTokens(unit.tokens), lines: fmtNum(unit.lines),
      oversized_note: unit.oversized ? ' — **larger than one sitting**: work through it in passes and write notes into the doc as you go' : '',
      files_table: filesTable(unit, scan), not_read_note: notReadNote(unit, scan), unit_signals: unitHistory(root, unit, signalsFor(root, scan)),
    });
  }

  if (name === 'area') {
    const areas = scan.areas || [];
    if (!areas.length) throw new CtxError('this repository has no areas: its module docs are few enough for the synthesis to read directly — run `ctx playbook synthesize`');
    if (!args[0]) throw new CtxError(`which area? ctx playbook area <area>. Areas: ${areas.map((a) => a.id).join(', ')}`);
    const area = areas.find((a) => a.id === String(args[0]).replace(/^(\.context\/)?areas\//, '').replace(/\.md$/, ''));
    if (!area) throw new CtxError(`no area "${args[0]}". Areas: ${areas.map((a) => a.id).join(', ')}`);
    const isNew = ensureAreaStub(root, area);
    const byRel = new Map(loadDocs(root).map((d) => [d.rel, d]));
    const existing = byRel.get(area.doc);
    const unwritten = area.docs.filter((rel) => { const d = byRel.get(rel); return !d || d.stub; });
    const list = area.docs.map((rel) => { const d = byRel.get(rel); return `- \`.context/${rel}\` — ${!d || d.stub ? '**not written yet**' : d.fm.summary || d.fm.title || ''}`; }).join('\n')
      + (unwritten.length ? `\n\n**${unwritten.length} of these are not written yet.** Map them first (\`${ctx} playbook map <unit>\`); what you say about their code without them is a guess.` : '');
    return render('area', {
      ctx, name: scan.name, area_id: area.id, doc_path: area.doc, covers: area.covers.map((g) => '`' + g + '`').join(', '),
      module_count: area.docs.length, module_docs: list,
      doc_state: isNew || (existing && existing.stub)
        ? 'It exists as a stub: fill in its sections, then delete the stub marker.'
        : 'It is **already written**: you are revising it. Re-read the module docs, keep what is still true, correct what is not, and add what is missing.',
      effort_lines: area.docs.length <= 8 ? '80–140' : '120–220',
    });
  }

  const docs = loadDocs(root);
  if (name === 'synthesize') {
    const areas = scan.areas || [];
    const modules = docs.filter((d) => d.type === 'module');
    const listOf = (list) => list.filter((d) => !d.stub).map((d) => `- \`.context/${d.rel}\` — ${d.fm.summary || d.fm.title || ''}`).join('\n') || '- _none written yet_';
    const unwrittenNote = (list, what, how) => {
      const stubs = list.filter((d) => d.stub);
      return stubs.length ? `\n\n**${stubs.length} ${what} still unwritten** (${stubs.slice(0, 8).map((d) => '`' + (d.fm.unit || d.fm.area || d.rel) + '`').join(', ')}${stubs.length > 8 ? ', …' : ''}). ${how}; anything you synthesize without them is a guess about that code.` : '';
    };
    let inputs;
    if (areas.length) {
      const areaDocs = docs.filter((d) => d.type === 'area');
      inputs = `**Area docs** — read all of them first. There are ${modules.length} module docs, too many to read in one session, so each area doc summarizes the module docs of one part of the repository, with their citations:\n\n${listOf(areaDocs)}`
        + unwrittenNote(areaDocs, 'area doc(s) are', `Write them first with \`${ctx} playbook area <area>\``)
        + `\n\n**Module docs** — open one when a claim needs more than its area doc says. \`.context/INDEX.md\` lists all ${modules.length} with a one-line summary each.`;
    } else {
      inputs = `**Module docs** — read all of them first:\n\n${listOf(modules)}` + unwrittenNote(modules, 'module doc(s) are', `Map them first with \`${ctx} playbook map <unit>\``);
    }
    return render('synthesize', { ctx, name: scan.name, doc_inputs: inputs, part_docs: areas.length ? 'area docs' : 'module docs', scan_summary: summarizeScan(scan) });
  }
  if (name === 'decisions') {
    const adr = scan.adrs && scan.adrs.length
      ? `- **Decision records already in the repository**: ${scan.adrs.slice(0, 12).map((p) => '`' + p + '`').join(', ')}${scan.adrs.length > 12 ? ', …' : ''}. Import each as its own record with \`--status accepted\`, cite the source document, and do not re-litigate it.\n`
      : '';
    const clues = (scan.areas || []).length
      ? '- The **"Decision clues"** and **"Open questions"** sections of every area doc in `.context/areas/`. Each carries up those of the module docs in its area; open a module doc when you need the detail behind a clue.'
      : '- The **"Decision clues"** and **"Open questions"** sections of every module doc in `.context/modules/`.';
    return render('decisions', { ctx, name: scan.name, adr_note: adr, clue_sources: clues, signals_summary: summarizeSignals(signalsFor(root, scan)) });
  }
  if (name === 'finalize') {
    const status = computeStatus(root);
    const n = listDecisions(docs).length;
    return render('finalize', { ctx, status_block: renderStatus(status, { name: scan.name, plain: true }), sample: Math.max(12, Math.min(40, n * 2 + 6)) });
  }
  const text = args.join(' ').trim();
  if (name === 'feature') return render('feature', { ctx, task: text || '_not given — ask the user what they want built or changed before going further_' });
  if (name === 'why') return render('why', { ctx, topic: text || '_not given — ask the user what they want explained_' });
  return render('record', { ctx, title_line: text ? `**Decision to record**: ${text}` : '**Decision to record**: take it from the work just done in this session, or ask the user.' });
}
