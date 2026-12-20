// Headless analysis: drive a coding agent through the playbooks from a terminal, one process per step.
// Units are mapped in parallel; synthesis, decisions and finalize run in sequence. Safe to re-run: finished work is skipped.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawn, execFileSync } from 'node:child_process';
import { indexFiles, BRIDGE_FILES } from './files.mjs';
import { cachePath, runScan } from './scan.mjs';
import { loadDocs, loadState, hasKb, docGlobs } from './kb.mjs';
import { runInit, assertProjectDir } from './init.mjs';
import { renderPlaybook } from './playbooks.mjs';
import { computeStatus, renderStatus } from './status.mjs';
import { exists, c, fmtTokens, plural, makeMatcher, CtxError, TOOL_ROOT } from './util.mjs';

export const PHASES = ['map', 'areas', 'synthesize', 'decisions', 'finalize'];
const SYNTH_DOCS = ['overview.md', 'architecture.md', 'features.md', 'conventions.md', 'operations.md', 'harness.md', 'glossary.md', 'risks.md'];

const HEADLESS = `You are running non-interactively: nobody can answer questions or approve anything. Make the best decision available, record what you could not settle where the instructions say unknowns go, and complete the task. Write only the files the instructions name, all of them inside .context/, and change nothing else. The ctx command named in the instructions is the tool that manages this knowledge base: run it wherever they say to. When you have finished, reply with a summary of at most five lines.`;

// Said up front so the agent does not burn turns discovering it through denials.
const CLAUDE_SHELL_NOTE = `Shell access is restricted to the ctx command, read-only git commands (log, show, blame, diff, shortlog, ls-files, rev-list, rev-parse, status, cat-file), ls and wc. Issue one simple command per call, from the repository root (no \`git -C\`, no absolute path to ctx): pipes, chains, loops, \`cat\`, \`head\`, \`grep\`, \`find\` and \`sed\` are denied, so shape git's output with its own options (\`-n 20\`, \`--format=...\`, \`--stat\`, \`-- <path>\`). Use the Read, Grep and Glob tools for file contents. Files the scan lists as secret are blocked: do not try to reach them another way.`;

// Nothing here can print a file's contents: reading goes through the Read and Grep tools, which honour the deny rules below.
// (git can still show a secret that was committed; only the instructions stand in the way of that.)
const READ_ONLY_BASH = [
  'git log *', 'git show *', 'git blame *', 'git diff *', 'git shortlog *', 'git ls-files *', 'git rev-list *',
  'git rev-parse *', 'git status *', 'git cat-file *', 'ls *', 'wc *',
];
const MAX_DENY_RULES = 500;

function versionAtLeast(cmd, want) {
  try {
    const out = execFileSync(cmd, ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 });
    const m = /(\d+)\.(\d+)\.(\d+)/.exec(out);
    if (!m) return false;
    const have = m.slice(1).map(Number);
    for (let i = 0; i < 3; i++) { if (have[i] !== want[i]) return have[i] > want[i]; }
    return true;
  } catch { return false; }
}

/**
 * Build the command line for an agent. The prompt always arrives on stdin.
 * `secrets` are repo-relative paths of secret files: where the agent supports it, reading them is denied outright
 * instead of merely discouraged.
 */
export function makeAdapter({ agent = 'claude', agentCmd, model, budget, ctxCmd, secrets = [], probe = versionAtLeast }) {
  // `unguarded`: secret files that no rule protects for this agent; only the instructions keep it away from them.
  if (agentCmd) {
    // `exec` makes the shell become the agent, so a timeout's signal reaches it; only safe for a single plain command.
    const plain = !/[|&;<>()\n]/.test(agentCmd) && !/^\s*exec\s/.test(agentCmd);
    return { label: agentCmd, cmd: plain ? `exec ${agentCmd}` : agentCmd, args: [], shell: true, note: '', guarded: 0, unguarded: secrets };
  }
  if (agent === 'claude') {
    const args = ['-p', 'Follow the instructions provided on standard input exactly and completely.', '--permission-mode', 'acceptEdits'];
    if (probe('claude', [2, 1, 259])) args.push('--permission-prompts', 'none');
    if (model) args.push('--model', model);
    if (budget) args.push('--max-budget-usd', String(budget));
    const allow = ['Read', 'Glob', 'Grep', 'Write', 'Edit', `Bash(${ctxCmd} *)`, ...READ_ONLY_BASH.map((r) => `Bash(${r})`)];
    args.push('--allowedTools', ...allow);
    const expressible = secrets.filter((p) => !/[()]/.test(p)); // a parenthesis cannot be written inside a rule
    const guarded = expressible.slice(0, MAX_DENY_RULES);
    if (guarded.length) args.push('--disallowedTools', ...guarded.map((p) => `Read(./${p})`));
    return { label: 'claude', cmd: 'claude', args, note: CLAUDE_SHELL_NOTE, guarded: guarded.length, unguarded: secrets.filter((p) => !guarded.includes(p)) };
  }
  if (agent === 'codex') {
    const args = ['exec', '--sandbox', 'workspace-write', '--skip-git-repo-check'];
    if (model) args.push('-m', model);
    args.push('-');
    return { label: 'codex', cmd: 'codex', args, note: '', guarded: 0, unguarded: secrets };
  }
  throw new CtxError(`unknown agent "${agent}" — use claude, codex, or --agent-cmd "<command that reads the prompt on stdin>"`);
}

const onPath = (cmd) => (process.env.PATH || '').split(path.delimiter).some((d) => d && exists(path.join(d, cmd)));

function runAgent(adapter, prompt, { cwd, env, logFile, timeoutMs }) {
  return new Promise((resolve) => {
    const started = Date.now();
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    const log = fs.createWriteStream(logFile);
    let timedOut = false;
    let settled = false;
    let timer = null;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      log.end();
      resolve({ ms: Date.now() - started, timedOut, ...res });
    };
    let child;
    try {
      child = spawn(adapter.cmd, adapter.args, { cwd, env, shell: Boolean(adapter.shell), stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) {
      finish({ ok: false, error: e.message });
      return;
    }
    timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
      setTimeout(() => { if (!settled) child.kill('SIGKILL'); }, 5000).unref(); // an agent that ignores the first signal
    }, timeoutMs);
    child.stdout.on('data', (d) => log.write(d));
    child.stderr.on('data', (d) => log.write(d));
    child.on('error', (e) => finish({ ok: false, error: e.code === 'ENOENT' ? `\`${adapter.cmd}\` was not found on PATH` : e.message }));
    // 127 and 126 are the shell saying "not found" and "cannot execute": the agent never ran.
    child.on('close', (code) => finish(adapter.shell && (code === 127 || code === 126) && !timedOut
      ? { ok: false, error: `the agent command could not be started (the shell exited with code ${code}: not found, or not executable)` }
      : { ok: code === 0 && !timedOut, code }));
    child.stdin.on('error', () => { /* the agent exited before reading everything */ });
    child.stdin.end(prompt);
  });
}

async function pool(items, size, worker) {
  const results = new Array(items.length);
  let next = 0;
  const run = async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await worker(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(size, items.length)) }, run));
  return results;
}

function dur(ms) {
  if (ms < 9950) return `${Math.round(ms / 100) / 10}s`;
  const s = Math.round(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s` : `${s}s`;
}

function confirm(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => { rl.close(); resolve(/^y(es)?$/i.test(answer.trim())); });
  });
}

/** A private `ctx` launcher for the agent, so playbook commands work even when ctx is not on the agent's PATH. */
function writeShim(root) {
  const dir = cachePath(root, 'bin');
  const file = path.join(dir, 'ctx');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, `#!/bin/sh\nCTX_CMD="$0" exec "${process.execPath}" "${path.join(TOOL_ROOT, 'bin', 'ctx.mjs')}" "$@"\n`, { mode: 0o755 });
  fs.chmodSync(file, 0o755);
  return { dir, file };
}

function snapshot(root) {
  return new Map(indexFiles(root).files.filter((f) => f.sha).map((f) => [f.path, f.sha]));
}

const isBridge = (p) => BRIDGE_FILES.has(p);

/** A numeric option, or its default; anything that is not a number in range is a usage error, not a silent NaN. */
function numberOpt(value, name, fallback, { min, integer = false }) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (value === true || !Number.isFinite(n) || n < min || (integer && !Number.isInteger(n))) {
    throw new CtxError(`--${name} must be ${integer ? 'a whole number' : 'a number'} of at least ${min} (got ${value === true ? 'no value' : JSON.stringify(String(value))})`);
  }
  return n;
}

/**
 * What a run is likely to cost, scaled from one measured run: Express (182k tokens of source, 8 units) with Sonnet 5.5,
 * mapping with Haiku 5.5, came to $2.95 at API list prices on 2026-12-20, in 11.5 minutes. Per token of source read,
 * a mapping session took about 57 tokens of input (92% of them cache reads) and wrote 1.1; every later session took
 * about 1.5M tokens of input and wrote 16k. Prices are API list prices per million tokens on that date: input, 1-hour
 * cache write, cache read, output. Haiku is listed at its effective rate on that run, where many mapping prompts
 * passed the 100k tokens above which it costs more. Models it does not know get no dollar figure.
 */
const PRICES = {
  haiku: { family: /haiku-5-5|^haiku$/, mapPerMSource: 7.0, read: 0.03, write: 0.6, out: 1.5 },
  sonnet: { family: /sonnet-5-5|^sonnet$/, read: 0.10, write: 4, out: 10 },
  opus: { family: /opus-5-5|^opus$/, read: 0.20, write: 8, out: 20 },
  fable: { family: /fable-5-2|^fable$/, read: 0.20, write: 16, out: 40 },
};
// Calibrated on two measured runs: Express (182k tokens of source, 8 units, $2.95, 11.5 minutes) and Django without
// tests/ and docs/ (3.88M tokens, 149 units, 17 areas, $42.72, 2h34m). Mapping costs Haiku $6.0 per million tokens of
// source on Express and $7.4 on Django, and takes 1.9 and 2.6 minutes a session: the figures below sit between them.
// The later sessions of a repository with areas read more and cost more, so each kind has its own figures.
const MAP_RATIO = { read: 52.5, write: 4.9, out: 1.14 }; // tokens per token of source
const AREA_SESSION = { read: 0.52e6, write: 111e3, out: 12.7e3 };
const LATER_SESSION = { small: { read: 1.4e6, write: 79e3, out: 16e3 }, large: { read: 2.37e6, write: 127e3, out: 29.2e3 } };
const MINUTES = { map: 2.5, areas: 1.5, small: { synthesize: 3, decisions: 2.5, finalize: 1 }, large: { synthesize: 5.3, decisions: 3.9, finalize: 4.7 } };
const priceOf = (model) => { if (!model) return null; for (const p of Object.values(PRICES)) if (p.family.test(String(model))) return p; return null; };

export function estimateRun({ mapTokens, mapSessions, areaSessions, later = ['synthesize', 'decisions', 'finalize'], concurrency, model, mapModel }) {
  const size = areaSessions > 0 ? 'large' : 'small';
  const mins = Math.ceil(mapSessions / concurrency) * MINUTES.map + Math.ceil(areaSessions / concurrency) * MINUTES.areas
    + later.reduce((s, p) => s + (MINUTES[size][p] || MINUTES[size].synthesize), 0);
  const main = priceOf(model);
  const mapper = priceOf(mapModel || model);
  let dollars = null;
  if (main && mapper) {
    const mapCost = mapper.mapPerMSource != null ? (mapTokens / 1e6) * mapper.mapPerMSource
      : (mapTokens * (MAP_RATIO.read * mapper.read + MAP_RATIO.write * mapper.write + MAP_RATIO.out * mapper.out)) / 1e6;
    const session = (t) => (t.read * main.read + t.write * main.write + t.out * main.out) / 1e6;
    dollars = mapCost + areaSessions * session(AREA_SESSION) + later.length * session(LATER_SESSION[size]);
  }
  return { minutes: mins, dollars };
}

export function renderEstimate(est, { agent, model }) {
  const hours = est.minutes >= 90 ? `~${(est.minutes / 60).toFixed(est.minutes >= 600 ? 0 : 1)} hours` : `~${Math.max(1, Math.round(est.minutes))} minutes`;
  if (est.dollars == null) {
    const why = agent !== 'claude' ? 'no dollar estimate for this agent' : model ? `no dollar estimate for model "${model}"` : 'pass --model (and --map-model) for a dollar estimate';
    return `${hours}; ${why}`;
  }
  const lo = est.dollars * 0.5;
  const hi = est.dollars * 2;
  const fmt = (n) => (n < 10 ? `$${n.toFixed(2)}` : `$${Math.round(n)}`);
  return `${hours}, ${fmt(lo)}–${fmt(hi)} at API list prices (scaled from one measured run; a subscription uses quota instead)`;
}

/** The decisions phase is finished when it has consolidated the open questions: that is its last step. */
const decisionsDone = (docs) => { const q = docs.get('open-questions.md'); return Boolean(q && !q.stub); };
const synthPending = (docs) => SYNTH_DOCS.filter((f) => { const d = docs.get(f); return !d || d.stub; });
const areaPending = (areas, docs) => areas.filter((a) => { const d = docs.get(a.doc); return !d || d.stub; });

/**
 * Plan and run the headless analysis. Returns an exit code.
 * opts: agent, agentCmd, model, mapModel, budget, concurrency, only, from, units, yes, dryRun, timeout (minutes), retries.
 */
export async function runAnalyze(root, opts = {}) {
  const out = (s = '') => process.stdout.write(s + '\n');
  assertProjectDir(root);
  const concurrency = numberOpt(opts.concurrency, 'concurrency', 3, { min: 1, integer: true });
  const timeoutMs = numberOpt(opts.timeout, 'timeout', 45, { min: 0.01 }) * 60000;
  const retries = numberOpt(opts.retries, 'retries', 1, { min: 0, integer: true });

  // Planning reads only. Nothing is written until the run has been confirmed.
  const fresh = !hasKb(root);
  let scan = runScan(root, { write: false });
  const docsNow = () => new Map(loadDocs(root).map((d) => [d.rel, d]));
  const docs = docsNow();
  const wanted = opts.units ? new Set(String(opts.units).split(',').map((s) => s.trim()).filter(Boolean)) : null;
  if (wanted) {
    const unknown = [...wanted].filter((id) => !scan.units.some((u) => u.id === id));
    if (unknown.length) throw new CtxError(`no unit "${unknown[0]}". Units: ${scan.units.map((u) => u.id).join(', ')}`);
  }
  const covered = [...docs.values()].filter((d) => d.type === 'module' && !d.stub).map((d) => makeMatcher(docGlobs(d))).filter((m) => !m.empty);
  const unitTodo = (u, now) => {
    if (wanted) return wanted.has(u.id);
    const d = now.get(u.doc);
    if (d) return d.stub;
    return !u.files.every((p) => covered.some((m) => m(p))); // no doc yet: to do unless another doc already covers it
  };
  let todoUnits = scan.units.filter((u) => unitTodo(u, docs));

  let phases = PHASES.slice();
  if (opts.only) {
    const only = String(opts.only).split(',').map((s) => s.trim());
    const bad = only.filter((p) => !PHASES.includes(p));
    if (bad.length) throw new CtxError(`unknown phase "${bad[0]}" — phases are: ${PHASES.join(', ')}`);
    phases = PHASES.filter((p) => only.includes(p));
  } else if (opts.from) {
    if (!PHASES.includes(opts.from)) throw new CtxError(`unknown phase "${opts.from}" — phases are: ${PHASES.join(', ')}`);
    phases = PHASES.slice(PHASES.indexOf(opts.from));
  }
  const forced = Boolean(opts.only || opts.from);
  const plan = [];
  if (phases.includes('map') && todoUnits.length) plan.push('map');
  let todoAreas = (scan.areas || []).filter((a) => forced || todoUnits.some((u) => a.units.includes(u.id)) || areaPending([a], docs).length);
  if (phases.includes('areas') && todoAreas.length) plan.push('areas');
  if (phases.includes('synthesize') && (forced || fresh || synthPending(docs).length)) plan.push('synthesize');
  if (phases.includes('decisions') && (forced || fresh || !decisionsDone(docs))) plan.push('decisions');
  if (phases.includes('finalize')) plan.push('finalize');

  const shimFile = path.join(cachePath(root, 'bin'), 'ctx');
  const ctxCmd = onPath('ctx') ? 'ctx' : shimFile;
  const secrets = scan.skipped.secret;
  const adapter = makeAdapter({ agent: opts.agent || 'claude', agentCmd: opts.agentCmd, model: opts.model, budget: opts.budget, ctxCmd, secrets });
  const mapAdapter = opts.mapModel && !opts.agentCmd
    ? makeAdapter({ agent: opts.agent || 'claude', model: opts.mapModel, budget: opts.budget, ctxCmd, secrets })
    : adapter;

  const mapTokens = todoUnits.reduce((s, u) => s + u.tokens, 0);
  out(c.bold(`ctx analyze — ${scan.name}`));
  out(`  agent        ${adapter.label}${opts.model ? ` (${opts.model})` : ''}${mapAdapter !== adapter ? ` · mapping with ${opts.mapModel}` : ''}`);
  out(`  steps        ${plan.length ? plan.join(' → ') : 'nothing to do'}`);
  if (plan.includes('map')) out(`  map          ${plural(todoUnits.length, 'unit')}, ~${fmtTokens(mapTokens)} tokens of source to read, ${concurrency} at a time`);
  if (plan.includes('areas')) out(`  areas        ${plural(todoAreas.length, 'area')}: ${scan.units.length} module docs are too many for one session, so each area is summarized first`);
  const mapSessions = plan.includes('map') ? todoUnits.length : 0;
  const areaSessions = plan.includes('areas') ? todoAreas.length : 0;
  const laterSessions = plan.filter((p) => p !== 'map' && p !== 'areas').length;
  out(`  agent runs   ${mapSessions + areaSessions + laterSessions} (each is a separate session of your agent, billed to your account)`);
  if (plan.length) {
    const est = estimateRun({ mapTokens: plan.includes('map') ? mapTokens : 0, mapSessions, areaSessions, later: plan.filter((p) => p !== 'map' && p !== 'areas'), concurrency, model: opts.agentCmd ? null : opts.model, mapModel: opts.agentCmd ? null : opts.mapModel });
    out(`  estimate     ${renderEstimate(est, { agent: opts.agentCmd ? 'custom' : opts.agent || 'claude', model: opts.model })}`);
  }
  if (secrets.length) {
    const how = adapter.guarded ? `${adapter.guarded} denied to the agent's Read, Grep and Glob tools by rule` : 'the agent is told never to open them';
    const gap = adapter.guarded && adapter.unguarded.length ? `; ${adapter.unguarded.length} not expressible as a rule, off-limits by instruction only` : '';
    out(`  secrets      ${plural(secrets.length, 'secret file')}: ${how}${gap}`);
  }
  out(`  logs         ${path.relative(root, cachePath(root, 'analyze')) || '.'}/`);
  if (!plan.length) return 0;
  if (opts.dryRun) { out('\n--dry-run: nothing was started and nothing was written.'); return 0; }
  if (!adapter.shell && !onPath(adapter.cmd)) {
    throw new CtxError(`\`${adapter.cmd}\` was not found on PATH — install it, or choose another agent with --agent claude|codex or --agent-cmd "<command>"`);
  }
  if (!opts.yes) {
    if (!process.stdin.isTTY) throw new CtxError('refusing to start agent runs without confirmation — pass --yes');
    if (!(await confirm('\nStart? [y/N] '))) { out('Cancelled. Nothing was written.'); return 1; }
  }
  out('');

  // Confirmed: scaffold if new; otherwise rescan, refresh the signals and add stubs for code that has appeared.
  const init = runInit(root, {});
  if (fresh) out(c.dim(`scaffolded .context/ (${init.created.length} files)`));
  scan = init.scan;
  todoUnits = scan.units.filter((u) => unitTodo(u, docsNow()));
  todoAreas = (scan.areas || []).filter((a) => forced || todoUnits.some((u) => a.units.includes(u.id)) || areaPending([a], docsNow()).length);
  const shim = writeShim(root);
  const preface = (a) => `${HEADLESS}${a.note ? ' ' + a.note : ''}\n\n`;
  const env = { ...process.env, PATH: `${shim.dir}${path.delimiter}${process.env.PATH || ''}`, CTX_CMD: ctxCmd };

  const before = snapshot(root);
  const logFor = (label) => cachePath(root, path.join('analyze', label.replace(/[^\w.-]+/g, '_') + '.log'));
  const step = async (label, name, args, done, agent = adapter) => {
    for (let attempt = 0; attempt <= retries; attempt++) {
      const prompt = preface(agent) + renderPlaybook(root, name, args, { ctxCmd, headless: true });
      const res = await runAgent(agent, prompt, { cwd: root, env, logFile: logFor(label), timeoutMs });
      const good = res.ok && done();
      if (good) { out(`${c.green('✓')} ${label}  ${c.dim(dur(res.ms))}`); return true; }
      const why = res.error || (res.timedOut ? `timed out after ${dur(timeoutMs)}` : !res.ok ? `agent exited with code ${res.code}` : 'agent finished but the expected docs are still unwritten');
      const again = attempt < retries && !res.error; // an agent that could not start will not start the second time either
      out(`${c.red('✗')} ${label}  ${why}${again ? ' — retrying' : `  (log: ${path.relative(root, logFor(label))})`}`);
      if (!again) return false;
    }
    return false;
  };

  let failed = false;
  for (const phase of plan) {
    if (phase === 'map') {
      out(c.bold(`map — ${plural(todoUnits.length, 'unit')}`));
      const results = await pool(todoUnits, concurrency, (u) => step(`map ${u.id}`, 'map', [u.id], () => { const d = docsNow().get(u.doc); return Boolean(d && !d.stub); }, mapAdapter));
      const bad = results.filter((r) => !r).length;
      if (bad) { out(c.red(`\n${plural(bad, 'unit')} could not be mapped. Run \`ctx analyze\` again to resume — finished units are skipped.`)); failed = true; break; }
    } else if (phase === 'areas') {
      out(c.bold(`areas — ${plural(todoAreas.length, 'area')}`));
      const results = await pool(todoAreas, concurrency, (a) => step(`area ${a.id}`, 'area', [a.id], () => { const d = docsNow().get(a.doc); return Boolean(d && !d.stub); }));
      const bad = results.filter((r) => !r).length;
      if (bad) { out(c.red(`\n${plural(bad, 'area')} could not be summarized. Run \`ctx analyze\` again to resume — finished areas are skipped.`)); failed = true; break; }
    } else if (phase === 'synthesize') {
      const ok = await step('synthesize', 'synthesize', [], () => synthPending(docsNow()).length === 0);
      if (!ok) { failed = true; break; }
    } else if (phase === 'decisions') {
      const ok = await step('decisions', 'decisions', [], () => decisionsDone(docsNow()));
      if (!ok) { failed = true; break; }
    } else if (phase === 'finalize') {
      const syncedBefore = loadState(root).synced_at;
      const ok = await step('finalize', 'finalize', [], () => { const b = docsNow().get('BRIEF.md'); return Boolean(b && !b.stub) && loadState(root).synced_at !== syncedBefore; });
      if (!ok) { failed = true; break; }
    }
  }

  const after = snapshot(root);
  const touched = [];
  for (const [p, sha] of after) if (before.get(p) !== sha && !isBridge(p)) touched.push(p);
  for (const p of before.keys()) if (!after.has(p) && !isBridge(p)) touched.push(p);
  if (touched.length) {
    out('');
    out(c.yellow(`Warning: ${plural(touched.length, 'file')} outside .context/ changed during the run — analysis must not modify source. Review:`));
    for (const p of touched.slice(0, 20)) out(`  ${p}`);
  }
  out('');
  out(renderStatus(computeStatus(root), { name: scan.name }));
  const brief = docsNow().get('BRIEF.md');
  if (!failed && brief && !brief.stub) out(`\nRead ${c.cyan(path.join('.context', 'BRIEF.md'))} first, then ${c.cyan(path.join('.context', 'decisions', 'README.md'))}. Confirm or correct inferred decisions with \`ctx decision confirm <id> --note "…"\`.`);
  return failed ? 1 : 0;
}
