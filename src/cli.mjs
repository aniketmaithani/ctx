// Command-line entry: argument handling, repository root resolution, and one small function per command.
import path from 'node:path';
import { runScan, stackLine } from './scan.mjs';
import { mineSignals, signalCounts } from './signals.mjs';
import { runInit, assertProjectDir } from './init.mjs';
import { computeStatus, renderStatus, renderHook } from './status.mjs';
import { runCheck, renderCheck, renderDrift, filterCheck } from './check.mjs';
import { runSync } from './sync.mjs';
import { reconcileCitations, acceptCitations, captureAnchors, loadAnchors, snapshotReader } from './citations.mjs';
import { writeBridges } from './bridge.mjs';
import { newDecision, setDecisionStatus, renderDecisionList, about, renderAbout } from './decisions.mjs';
import { renderPlaybook, PLAYBOOKS, ctxCommand } from './playbooks.mjs';
import { runAnalyze, PHASES } from './analyze.mjs';
import { runSetup } from './setup.mjs';
import { hasKb, listDecisions, loadDocs, projectName, TOPICS, DECISION_STATUSES, CONFIDENCES, ORIGINS, KINDS } from './kb.mjs';
import { parseArgs, git, c, fmtNum, fmtTokens, plural, textTable, CtxError, TOOL_VERSION } from './util.mjs';

const BOOLS = ['help', 'version', 'json', 'hook', 'local', 'here', 'bridge', 'analyze', 'yes', 'dry-run', 'uninstall', 'claude', 'codex', 'force', 'verified', 'remove'];

const HELP = `ctx ${TOOL_VERSION} — project memory for codebases

Build once, reuse in every session: what a repository does, how it is built, and why — with every "why"
labelled as confirmed or inferred, and every claim cited to a file and line.

Usage: ctx <command> [options]

Set up
  setup                      Install the /ctx skill for Claude Code and Codex, and a \`ctx\` launcher on PATH
      --claude, --codex      Only that agent (default: every agent whose home directory exists)
      --dir <skills dir>     Install the skill into this directory (alone, or along with --claude / --codex)
      --bin <dir>, --no-bin  Where the launcher goes (default ~/.local/bin), or no launcher at all
      --uninstall            Remove what setup installed (give the same --dir / --bin, if you used them)
  init                       Scan this repository and scaffold .context/ (never overwrites existing docs)
      --local                Keep .context/ out of git for this clone (uses .git/info/exclude and CLAUDE.local.md)
      --no-bridge            Do not touch AGENTS.md / CLAUDE.md
      --unit-tokens <n>      Target size of one documentation unit (default 40000)
      --analyze              Continue straight into \`ctx analyze\`

Build the memory (an agent does the reading)
  playbook <name> [args]     Print the instructions for an agent to follow. Names:
                             ${Object.keys(PLAYBOOKS).join(', ')}
      --concurrency <n>      (init) How many units the agent is told to map at a time (default 3)
  analyze                    Run the whole thing headlessly: one agent session per unit (and per area in a
                             large repository), then synthesis, decisions and verification. Re-run to resume.
      --agent claude|codex   Which CLI to drive (default claude)
      --agent-cmd "<cmd>"    Any command that reads a prompt on stdin
      --model <name>         Model to pass to the agent
      --map-model <name>     Model for the per-unit mapping sessions only; a smaller one is usually enough
      --concurrency <n>      Units mapped in parallel (default 3)
      --only <phases>        Comma-separated subset of: ${PHASES.join(', ')}
      --from <phase>         Start at this phase
      --units <a,b>          Map only these units
      --budget <usd>         Per-session spend cap (claude only)
      --timeout <minutes>    Per-session limit (default 45)
      --retries <n>          Extra attempts for a session that did not produce its docs (default 1)
      --dry-run              Show the plan, with a time and cost estimate, and stop; writes nothing
      --yes                  Do not ask before starting

Use the memory
  status                     What is fresh, stale, unwritten or undocumented  [--json] [--hook]
  about <path>...            Module docs and decisions that govern the given files or directories  [--json]
  decision list              All decision records  [--status <s>] [--json]
  decision new "<title>"     Create a record  [--status] [--kind] [--confidence] [--origin]
  decision confirm <id>      Mark an inferred record as verified by a person  [--note "..."]
  decision reject <id>       Mark a record as wrong  [--note "..."]
  decision set <id> <status> ${DECISION_STATUSES.join(' | ')}  [--note "..."] [--by <id>]

Keep it honest
  check [doc...]             Validate structure, citations (file, line, commit), links; look for leaked secrets.
                             With doc paths (modules/api.md), report only what concerns those  [--json]
  relocate                   Re-point citations whose lines moved since the last sync; list those whose code
                             changed  [--json]
      --dry-run              Show what would be rewritten
      --since <commit|dir>   Treat the docs as written against that state of the code (for docs never synced)
      --verified <doc>...    You re-read the changed citations in these docs: fingerprint every citation
                             in them as it stands now (touches no other doc)
  sync                       Re-point moved citations, run check, stamp the freshness baseline, fingerprint every
                             cited line, regenerate the indexes, update AGENTS.md / CLAUDE.md
      --verified             You re-read every citation whose code changed since the last sync, in every doc
      --force                Stamp even though check fails
  scan                       Re-run the inventory and print it  [--json]
  bridge                     Rewrite the AGENTS.md / CLAUDE.md block  [--remove]

Global: --root <dir> (operate on another directory)   --here (treat the current directory as the root)
Environment: CTX_CMD (how playbooks spell the ctx command) · NO_COLOR · CTX_DEBUG=1 (stack traces)
`;

/** The repository a command applies to: an explicit --root, the nearest ancestor with a knowledge base, the git toplevel, or cwd. */
function findRoot(args) {
  if (typeof args.root === 'string') return path.resolve(args.root);
  const cwd = process.cwd();
  if (args.here) return cwd;
  for (let dir = cwd; ;) {
    if (hasKb(dir)) return dir;
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  const top = git(cwd, ['rev-parse', '--show-toplevel']);
  return top && top.trim() ? path.resolve(top.trim()) : cwd;
}

function requireKb(root) {
  if (!hasKb(root)) throw new CtxError(`no knowledge base found in ${root} — run \`ctx init\` there first`);
}

const print = (s = '') => process.stdout.write(s + '\n');

const signalLine = (sc) => [
  plural(sc.decision_commits, 'decision-flavoured commit'), plural(sc.dependency_changes, 'dependency change'),
  plural(sc.reverts, 'revert'), plural(sc.comments, 'rationale comment'), plural(sc.anomalies, 'anomaly', 'anomalies'),
].join(' · ');

function cmdInit(root, args) {
  assertProjectDir(root);
  let unitTokens;
  if (args.unit_tokens !== undefined) {
    unitTokens = Number(args.unit_tokens);
    if (!Number.isInteger(unitTokens) || unitTokens < 2000) throw new CtxError('--unit-tokens must be a whole number of at least 2000 (default 40000)');
  }
  const r = runInit(root, { local: Boolean(args.local), bridge: args.bridge !== false, unitTokens });
  const { scan, signals } = r;
  const t = scan.totals;
  const cmd = ctxCommand();
  print(c.bold(`ctx init — ${scan.name}`) + c.dim(`  ${root}`));
  print('');
  print(`Scanned ${plural(t.files, 'file')} in ${(scan.ms / 1000).toFixed(1)}s`);
  print(`  to read     ${plural(t.analyzable, 'file')} · ~${fmtTokens(t.tokens)} tokens · ${fmtNum(t.lines)} lines · ${plural(scan.units.length, 'unit')}`);
  if (scan.languages.length) print(`  languages   ${scan.languages.slice(0, 6).map((l) => `${l.lang} ${l.pct}%`).join(' · ')}`);
  const stack = stackLine(scan);
  if (stack.length) print(`  stack       ${stack.slice(0, 6).join(' · ')}`);
  const g = scan.git;
  print(`  history     ${g && g.head ? `${plural(g.commits, 'commit')}, ${g.first} → ${g.last}${g.shallow ? ' (shallow clone — early history missing)' : ''}` : g ? 'git repository with no commits yet' : 'not a git repository — no history to mine'}`);
  const sc = signalCounts(signals);
  print(`  signals     ${signalLine(sc)}`);
  if (scan.harness.agent.length) print(`  harness     ${[...new Set(scan.harness.agent.map((h) => h.tool))].join(', ')}`);
  if (scan.skipped.secret.length) print(c.dim(`  secrets     ${scan.skipped.secret.length} secret file(s) listed by path only — never read`));
  print('');
  if (r.fresh) print(`Scaffolded ${c.cyan('.context/')} — ${r.created.length} files: the brief, ${TOPICS.length} topical docs, ${plural(scan.units.length, 'module stub')}, decisions/`);
  else if (r.created.length) print(`Knowledge base already existed — added ${plural(r.created.length, 'stub')} for new code: ${r.created.slice(0, 6).join(', ')}${r.created.length > 6 ? ', …' : ''}`);
  else print('Knowledge base already existed — rescanned; nothing new to scaffold.');
  if (r.excluded) print(c.dim('Local mode: .context/ and CLAUDE.local.md added to .git/info/exclude; AGENTS.md is left untouched.'));
  if ((scan.areas || []).length) print(`${plural(scan.areas.length, 'area')}: too many module docs for one session to read, so the synthesis will read one summary per area instead.`);
  if (t.tokens > LARGE_REPO_TOKENS) {
    const byTop = {};
    for (const u of scan.units) { const k = u.id.split('/')[0]; byTop[k] = (byTop[k] || 0) + u.tokens; }
    const top = Object.entries(byTop).filter(([k]) => !k.startsWith('_')).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k}/ ~${fmtTokens(n)}`);
    print('');
    print(c.yellow(`Large repository: an agent would read ~${fmtTokens(t.tokens)} tokens of source.`) + ` \`${cmd} analyze --dry-run --model <model> --map-model <model>\` estimates the time and cost.`);
    print(`  To leave parts out, list them in .contextignore and run \`${cmd} init\` again. Largest: ${top.join(', ')}.`);
  }
  print('');
  const s = computeStatus(root);
  if (s && s.totals.stub === 0 && s.totals.docs > 0) {
    print(`Next: ${c.cyan(`${cmd} status`)}`);
    return 0;
  }
  print('Next — have an agent read everything and write the memory:');
  print(`  in Claude Code or Codex, inside this repo:   ${c.cyan('/ctx init')}   ${c.dim(`(or say: run \`${cmd} playbook init\` and follow it)`)}`);
  print(`  headless, from this terminal:                ${c.cyan(`${cmd} analyze`)}   ${c.dim(`(${plural(scan.units.length + (scan.areas || []).length + 3, 'agent session')}, ~${fmtTokens(t.tokens)} tokens of source to read)`)}`);
  return 0;
}

function cmdScan(root, args) {
  const scan = runScan(root);
  const signals = mineSignals(root, scan);
  if (args.json) { print(JSON.stringify({ ...scan, signals: signalCounts(signals) }, null, 2)); return 0; }
  const t = scan.totals;
  print(c.bold(`ctx scan — ${scan.name}`) + c.dim(`  ${(scan.ms / 1000).toFixed(1)}s`));
  print(`  files       ${fmtNum(t.files)} total · ${fmtNum(t.analyzable)} to read (~${fmtTokens(t.tokens)} tokens, ${fmtNum(t.lines)} lines)`);
  print(`  kinds       ${Object.entries(t.kinds).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`).join(' · ')}`);
  if (scan.languages.length) print(`  languages   ${scan.languages.slice(0, 8).map((l) => `${l.lang} ${l.pct}%`).join(' · ')}`);
  for (const line of stackLine(scan)) print(`  ${line}`);
  if (scan.entry_points.length) print(`  entry       ${scan.entry_points.slice(0, 8).map((e) => e.path).join(', ')}`);
  if (scan.harness.agent.length) print(`  harness     ${scan.harness.agent.slice(0, 8).map((h) => h.path).join(', ')}`);
  if (scan.env.length) print(`  env vars    ${scan.env.length} names: ${scan.env.slice(0, 10).map((e) => e.name).join(', ')}${scan.env.length > 10 ? ', …' : ''}`);
  print(`  signals     ${signalLine(signalCounts(signals))}`);
  print('');
  print(textTable([['UNIT', 'FILES', '~TOKENS', 'DOC'], ...scan.units.map((u) => [u.id, u.file_count, fmtTokens(u.tokens) + (u.oversized ? ' !' : ''), `.context/${u.doc}`])]));
  if (!hasKb(root)) print(c.dim('\nNothing was written: there is no .context/ here. `ctx init` scaffolds one.'));
  return 0;
}

function cmdStatus(root, args) {
  if (!hasKb(root)) {
    if (args.hook) return 0; // a hook must stay silent in repositories that do not use ctx
    throw new CtxError(`no knowledge base found in ${root} — run \`ctx init\` there first`);
  }
  if (args.hook) {
    try { print(renderHook(computeStatus(root))); } catch { /* a session-start hook must never fail the session */ }
    return 0;
  }
  const s = computeStatus(root);
  print(args.json ? JSON.stringify(s, null, 2) : renderStatus(s, { name: projectName(root) }));
  return 0;
}

/**
 * Doc arguments, as paths relative to .context/: a doc (`modules/api.md`) or a folder of docs (`modules`).
 * Returns { only: the names as given, rels: every doc they stand for }.
 */
function docArgs(root, list) {
  const rels = loadDocs(root).map((d) => d.rel);
  const only = list.map((a) => String(a).split(path.sep).join('/').replace(/^\.\//, '').replace(/^\.context\//, '').replace(/\/+$/, ''));
  const under = (o) => (r) => r === o || r.startsWith(`${o}/`);
  const unknown = only.find((o) => !rels.some(under(o)));
  if (unknown !== undefined) throw new CtxError(`no doc "${unknown}" in .context/ — name a doc as \`ctx status\` lists it, for example modules/${(rels.find((r) => r.startsWith('modules/')) || 'modules/_root.md').slice(8)}`);
  return { only, rels: rels.filter((r) => only.some((o) => under(o)(r))) };
}

function cmdCheck(root, args) {
  let result = runCheck(root);
  // `ctx check modules/api.md`: the same validation, reporting only what concerns those docs.
  if (args._.length && hasKb(root)) result = filterCheck(result, docArgs(root, args._).only);
  print(args.json ? JSON.stringify(result, null, 2) : renderCheck(result));
  return result.errors.length ? 1 : 0;
}

function cmdSync(root, args) {
  requireKb(root);
  const r = runSync(root, { force: Boolean(args.force), verified: Boolean(args.verified) });
  const moved = r.relocated && r.relocated.length ? `Re-pointed ${plural(r.relocated.length, 'citation')} whose code had moved.` : '';
  if (!r.ok) {
    if (r.check.errors.length) {
      print(renderCheck(r.check));
      print(c.red('\nNot synced. Fix the errors above (or pass --force to stamp anyway).'));
      return 1;
    }
    if (moved) print(moved);
    print(renderDrift({ changed: r.changed }).join('\n').trimStart());
    print(c.red(`\nNot synced: ${plural(r.changed.length, 'citation points', 'citations point')} at code that was edited since the last sync.`));
    print('Open each one. Correct the doc where the claim no longer holds; then `ctx sync --verified` records them as re-read.');
    return 1;
  }
  const w = r.check.warnings.length;
  print(`${c.green('Synced.')} ${plural(r.stamped, 'doc')} stamped${r.state.commit ? ` at ${r.state.commit.slice(0, 7)}` : ''}; INDEX.md and decisions/README.md regenerated.${w ? ` ${plural(w, 'warning')} — see \`ctx check\`.` : ''}`);
  if (moved) print(moved);
  if (r.reverified.length) print(c.yellow(`Recorded as re-read: ${plural(r.reverified.length, 'citation')} whose code had changed.`));
  if (r.check.errors.length) print(c.yellow(`Forced past ${plural(r.check.errors.length, 'check error')}.`));
  if (r.unedited.length) print(c.yellow(`Note: ${plural(r.unedited.length, 'doc')} stamped as still accurate although the code they cover changed and they were not edited: ${r.unedited.join(', ')}`));
  for (const b of r.bridges) print(`  ${b.file}: ${b.action}`);
  return 0;
}

function cmdRelocate(root, args) {
  requireKb(root);
  const dry = Boolean(args.dry_run);
  const since = typeof args.since === 'string' ? args.since : null;
  if (args.verified) {
    // One doc's worth of `sync --verified`: for an agent that revised a doc while others are still being worked on.
    if (!args._.length) throw new CtxError('ctx relocate --verified takes the docs whose citations you re-read: ctx relocate --verified modules/api.md\n  (to vouch for every doc at once: ctx sync --verified)');
    if (dry || since) throw new CtxError('--verified records the citations as they are now; it cannot be combined with --dry-run or --since');
    const { rels } = docArgs(root, args._);
    // Only the named docs are rewritten: other agents may have the others open.
    const moved = reconcileCitations(root, loadDocs(root).filter((d) => rels.includes(d.rel)), { write: true }).moved;
    const n = acceptCitations(root, loadDocs(root), rels);
    if (args.json) { print(JSON.stringify({ docs: rels, moved, anchored: n }, null, 2)); return 0; }
    if (moved.length) print(`Re-pointed ${plural(moved.length, 'citation')} whose code had moved.`);
    print(`Recorded as re-read: ${plural(n, 'citation')} in ${rels.join(', ')}.`);
    return 0;
  }
  if (args._.length) throw new CtxError('ctx relocate works on every doc; doc names are only for --verified');
  const docs = loadDocs(root);
  // --since: the docs are taken to have been right against that older state of the code.
  const anchors = since ? captureAnchors(root, docs, { read: snapshotReader(root, since) }) : loadAnchors(root);
  const r = reconcileCitations(root, docs, { write: !dry, anchors });
  if (args.json) { print(JSON.stringify(r, null, 2)); return 0; }
  if (!Object.keys(anchors).length) {
    print('No fingerprints to compare against: `ctx sync` records them. For docs written against an earlier state of the code, pass --since <commit|directory>.');
    return 0;
  }
  const n = r.moved.length + r.changed.filter((x) => x.to).length;
  print(c.bold('ctx relocate') + c.dim(`  ${n ? `${plural(n, 'citation')} ${dry ? 'would be re-pointed' : 're-pointed'} in ${plural(new Set([...r.moved, ...r.changed.filter((x) => x.to)].map((x) => x.doc)).size, 'doc')}` : 'no citation has moved'}`));
  const lines = renderDrift(r, { done: !dry });
  if (lines.length) print(lines.join('\n'));
  print('');
  if (r.changed.length) print(`Next: re-read the ${plural(r.changed.length, 'changed citation')}, fix or keep each claim, then ${c.cyan('ctx sync --verified')}.`);
  else if (n && !dry) print(`Next: ${c.cyan('ctx sync')} to stamp the docs.`);
  else if (!n) print(c.green('Every anchored citation still points at the code it was written about.'));
  return 0;
}

function cmdDecision(root, args) {
  requireKb(root);
  const [sub, ...rest] = args._;
  if (sub === 'new') {
    const { id, rel } = newDecision(root, rest.join(' '), { status: args.status, kind: args.kind, confidence: args.confidence, origin: args.origin });
    print(`${id} created: .context/${rel}`);
    print(c.dim('Fill in the template, set `affects`, remove the stub marker.'));
    return 0;
  }
  if (sub === 'list' || sub === undefined) { print(args.json ? JSON.stringify(listDecisions(loadDocs(root)), null, 2) : renderDecisionList(root, { status: args.status })); return 0; }
  if (sub === 'confirm' || sub === 'reject' || sub === 'set') {
    const id = rest[0];
    const status = sub === 'confirm' ? 'confirmed' : sub === 'reject' ? 'rejected' : rest[1];
    if (!id || !status) throw new CtxError(`usage: ctx decision ${sub === 'set' ? 'set <id> <status>' : sub + ' <id>'} [--note "..."]`);
    const r = setDecisionStatus(root, id, status, { note: typeof args.note === 'string' ? args.note : undefined, by: typeof args.by === 'string' ? args.by : undefined });
    print(`${r.id}: ${r.prev} → ${r.status}  (.context/${r.rel})`);
    print(c.dim('Run `ctx sync` to refresh the decision log.'));
    return 0;
  }
  throw new CtxError(`unknown decision command "${sub}" — use: list, new, confirm, reject, set\n  statuses: ${DECISION_STATUSES.join(', ')} · confidence: ${CONFIDENCES.join(', ')} · origin: ${ORIGINS.join(', ')}\n  kinds: ${KINDS.join(', ')}`);
}

export async function main(argv) {
  const args = parseArgs(argv, BOOLS);
  const [command, ...rest] = args._;
  args._ = rest;
  if (args.version) { print(TOOL_VERSION); return 0; }
  if (!command || command === 'help' || (args.help && !command)) { print(HELP); return 0; }
  if (args.help) { print(HELP); return 0; }

  try {
    if (command === 'setup') {
      const bin = args.no_bin ? false : args.bin === true ? undefined : args.bin;
      const results = runSetup({ claude: Boolean(args.claude), codex: Boolean(args.codex), dir: args.dir, bin, uninstall: Boolean(args.uninstall) });
      print(c.bold(args.uninstall ? 'ctx setup --uninstall' : 'ctx setup'));
      if (!results.length) print('  nothing to do');
      for (const r of results) print(`  ${r.target}\n      ${r.action}`);
      if (!args.uninstall) print(`\nNext: cd into a repository and run ${c.cyan('ctx init')}.`);
      return 0;
    }
    const root = findRoot(args);
    switch (command) {
      case 'init': {
        const code = cmdInit(root, args);
        if (code === 0 && args.analyze) { print(''); return await runAnalyze(root, analyzeOpts(args)); }
        return code;
      }
      case 'scan': return cmdScan(root, args);
      case 'status': return cmdStatus(root, args);
      case 'check': return cmdCheck(root, args);
      case 'sync': return cmdSync(root, args);
      case 'relocate': return cmdRelocate(root, args);
      case 'bridge': {
        requireKb(root);
        const results = writeBridges(root, { remove: Boolean(args.remove) });
        if (!results.length) print('Nothing to change.');
        for (const b of results) print(`${b.file}: ${b.action}`);
        return 0;
      }
      case 'about': {
        requireKb(root);
        if (!rest.length) throw new CtxError('usage: ctx about <path> [<path> ...]');
        const results = about(root, rest);
        print(args.json ? JSON.stringify(results, null, 2) : renderAbout(results));
        return 0;
      }
      case 'decision':
      case 'decisions': return cmdDecision(root, args);
      case 'playbook': {
        const [name, ...pbArgs] = rest;
        if (!name) {
          print('Playbooks — print one with `ctx playbook <name>` and follow it:\n');
          print(textTable(Object.entries(PLAYBOOKS).map(([k, v]) => [k, v]), { indent: '  ' }));
          return 0;
        }
        print(renderPlaybook(root, name, pbArgs, { concurrency: args.concurrency }));
        return 0;
      }
      case 'analyze': return await runAnalyze(root, analyzeOpts(args));
      default:
        throw new CtxError(`unknown command "${command}" — see \`ctx help\``);
    }
  } catch (e) {
    if (e instanceof CtxError) { process.stderr.write(`ctx: ${e.message}\n`); return 1; }
    throw e;
  }
}

/** Past this many tokens of source, `init` suggests estimating the cost and leaving parts out. */
const LARGE_REPO_TOKENS = 2_000_000;

function analyzeOpts(args) {
  return {
    agent: typeof args.agent === 'string' ? args.agent : undefined,
    agentCmd: typeof args.agent_cmd === 'string' ? args.agent_cmd : undefined,
    model: typeof args.model === 'string' ? args.model : undefined,
    mapModel: typeof args.map_model === 'string' ? args.map_model : undefined,
    budget: typeof args.budget === 'string' ? args.budget : undefined,
    concurrency: args.concurrency,
    only: typeof args.only === 'string' ? args.only : undefined,
    from: typeof args.from === 'string' ? args.from : undefined,
    units: typeof args.units === 'string' ? args.units : undefined,
    timeout: args.timeout,
    retries: args.retries,
    yes: Boolean(args.yes),
    dryRun: Boolean(args.dry_run),
  };
}
