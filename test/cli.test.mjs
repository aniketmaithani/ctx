import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { makeAdapter, estimateRun } from '../src/analyze.mjs';
import { makeFixture, fillKb, ctx, write, read, has, tmpDir, CLEAN_PATH, STUB_AGENT, TOOL } from './helpers.mjs';

/** How ctx spells its own script in instructions: quoted when the path contains whitespace. */
const SCRIPT = path.join(TOOL, 'bin', 'ctx.mjs');
const NODE_CTX = `node ${/\s/.test(SCRIPT) ? JSON.stringify(SCRIPT) : SCRIPT}`;

const calls = (root) => read(root, '.context/.cache/stub-calls.log').trim().split('\n').map((l) => JSON.parse(l));

/** Three areas of about 2,400 tokens each plus a manifest: four units at a 2,000-token budget. */
function multiUnitRepo() {
  const root = tmpDir('ctx-multi-');
  write(root, 'package.json', '{\n  "name": "multi",\n  "version": "1.0.0"\n}\n');
  for (const dir of ['api', 'jobs', 'web']) {
    for (let i = 0; i < 4; i++) write(root, `${dir}/part${i}.js`, `// ${dir} part ${i}\n` + 'export const value = 1; // filler line\n'.repeat(64));
  }
  return root;
}

test('ctx with no arguments, help and version', () => {
  const dir = tmpDir();
  assert.match(ctx(dir, []).stdout, /Usage: ctx <command>/);
  const help = ctx(dir, ['help']).stdout;
  assert.match(help, /playbook <name>/);
  for (const documented of ['relocate', 'decision reject <id>', '--retries <n>', '--map-model <name>', '--verified', '--force', '--uninstall', '--no-bin', 'CTX_CMD', 'NO_COLOR', 'CTX_DEBUG']) {
    assert.ok(help.includes(documented), `help mentions ${documented}`);
  }
  assert.match(ctx(dir, ['--version']).stdout, /^\d+\.\d+\.\d+\n$/);
  const bad = ctx(dir, ['frobnicate']);
  assert.equal(bad.code, 1);
  assert.match(bad.stderr, /unknown command "frobnicate"/);
});

test('commands that need a knowledge base say so; the session hook stays silent', () => {
  const dir = tmpDir();
  write(dir, 'a.js', '1\n');
  for (const cmd of [['status'], ['sync'], ['about', 'a.js'], ['decision', 'list'], ['playbook', 'refresh'], ['bridge']]) {
    const r = ctx(dir, cmd);
    assert.equal(r.code, 1, cmd.join(' '));
    assert.match(r.stderr, /ctx init/, cmd.join(' '));
  }
  const check = ctx(dir, ['check']);
  assert.equal(check.code, 1);
  const hook = ctx(dir, ['status', '--hook']);
  assert.deepEqual([hook.code, hook.stdout, hook.stderr], [0, '', ''], 'a SessionStart hook must be a no-op in repositories without ctx');
  assert.equal(has(dir, '.context'), false, 'none of these may create anything');
});

test('scan prints the inventory and writes nothing', () => {
  const { root } = makeFixture();
  const r = ctx(root, ['scan']);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /14 to read/);
  assert.match(r.stdout, /Express/);
  assert.match(r.stdout, /_root\s+14\s+\d+\s+\.context\/modules\/_root\.md/);
  assert.equal(has(root, '.context'), false);
  const json = JSON.parse(ctx(root, ['scan', '--json']).stdout);
  assert.equal(json.units.length, 1);
  assert.equal(json.signals.reverts, 1);
});

test('init → write → check → sync → status, end to end through the CLI', () => {
  const { root, shas } = makeFixture();
  const init = ctx(root, ['init']);
  assert.equal(init.code, 0, init.stderr);
  assert.match(init.stdout, /Scaffolded \.context\//);
  assert.match(init.stdout, /1 revert · /);
  assert.match(init.stdout, /1 secret file\(s\) listed by path only — never read/);
  assert.match(init.stdout, /ctx playbook init/);
  assert.match(ctx(root, ['status']).stdout, /11 not written/);

  fillKb(root, shas);
  assert.match(ctx(root, ['status']).stdout, /UNSYNCED — written or edited since the last stamp/);
  const check = ctx(root, ['check']);
  assert.equal(check.code, 0, check.stdout);
  assert.match(check.stdout, /No problems found/);
  const sync = ctx(root, ['sync']);
  assert.equal(sync.code, 0, sync.stdout + sync.stderr);
  assert.match(sync.stdout, /Synced\. 13 docs stamped at [0-9a-f]{7}/);
  assert.match(sync.stdout, /AGENTS\.md: created/);
  assert.match(ctx(root, ['status']).stdout, /Memory is in sync with the code\./);
  assert.match(ctx(root, ['status', '--hook']).stdout, /^\[ctx\] Project memory \(\.context\/\) is in sync/);
  assert.equal(JSON.parse(ctx(root, ['status', '--json']).stdout).totals.fresh, 12);

  // From a subdirectory, the nearest knowledge base above is used.
  const sub = ctx(path.join(root, 'src', 'auth'), ['about', 'session.js']);
  assert.equal(sub.code, 0, sub.stderr);
  assert.match(sub.stdout, /^src\/auth\/session\.js\n\s+module\s+\.context\/modules\/_root\.md/);
  assert.match(sub.stdout, /D-0001 \[inferred, high confidence\]/);

  // Decisions through the CLI.
  assert.match(ctx(root, ['decision', 'list']).stdout, /D-0001\s+inferred·high\s+security/);
  const confirm = ctx(root, ['decision', 'confirm', 'D-0001', '--note', 'confirmed by Asha']);
  assert.match(confirm.stdout, /D-0001: inferred → confirmed/);
  assert.match(ctx(root, ['decision', 'list', '--status', 'confirmed']).stdout, /D-0001\s+confirmed/);
  assert.equal(ctx(root, ['decision', 'set', 'D-0001', 'nonsense']).code, 1);
  const made = ctx(root, ['decision', 'new', 'Paginate every list endpoint', '--status', 'accepted', '--kind', 'api']);
  assert.match(made.stdout, /^D-0002 created: \.context\/decisions\/D-0002-paginate-every-list-endpoint\.md/);

  // A broken citation blocks sync with a non-zero exit code.
  write(root, '.context/glossary.md', read(root, '.context/glossary.md') + '\nSee `src/gone/away.js:3`.\n');
  const blocked = ctx(root, ['sync']);
  assert.equal(blocked.code, 1);
  assert.match(blocked.stdout, /glossary\.md:\d+\s+`src\/gone\/away\.js:3` — file not found/);
  assert.match(blocked.stdout, /Not synced/);
  assert.equal(ctx(root, ['check']).code, 1);
  assert.equal(JSON.parse(ctx(root, ['check', '--json']).stdout).errors.length, 1);

  const removed = ctx(root, ['bridge', '--remove']);
  assert.match(removed.stdout, /AGENTS\.md: deleted \(held only the block\)/);
  assert.match(removed.stdout, /CLAUDE\.md: removed block/);
  assert.equal(read(root, 'CLAUDE.md'), '# shop-api\n\nRun `npm test` before committing.\n');
});

test('init refuses silly targets and bad options', () => {
  const home = tmpDir();
  const r = ctx(home, ['init'], { env: { HOME: home } });
  assert.equal(r.code, 1);
  assert.match(r.stderr, /is not a project directory/);
  const { root } = makeFixture();
  assert.match(ctx(root, ['init', '--unit-tokens', 'lots']).stderr, /--unit-tokens must be a whole number/);
  assert.equal(has(root, '.context'), false);
  assert.equal(ctx(root, ['init', '--no-bridge']).code, 0);
  assert.deepEqual(JSON.parse(read(root, '.context/config.json')).bridges, { agents_md: false, claude_md: false });
});

test('every playbook renders completely for a real repository', () => {
  const { root, shas } = makeFixture();
  ctx(root, ['init']);
  const list = ctx(root, ['playbook']).stdout;
  for (const [name, args, expect] of [
    ['init', [], /Phase 1 · Map every unit — 1 of 1 still to write/],
    ['map', ['_root'], /document unit `_root`/],
    ['synthesize', [], /1 module doc\(s\) are still unwritten/],
    ['decisions', [], /Replace JWT with server-side sessions/],
    ['finalize', [], /Adversarial review/],
    ['refresh', [], /bring the memory back in line/],
    ['feature', ['add', 'CSV', 'export'], /\*\*Task\*\*: add CSV export/],
    ['why', ['why sessions and not JWT?'], /\*\*Question\*\*: why sessions and not JWT\?/],
    ['record', ['Use cursor pagination'], /\*\*Decision to record\*\*: Use cursor pagination/],
  ]) {
    const r = ctx(root, ['playbook', name, ...args]);
    assert.equal(r.code, 0, `${name}: ${r.stderr}`);
    assert.match(r.stdout, expect, name);
    assert.ok(!/\{\{[^}]*\}\}/.test(r.stdout), `${name}: unrendered placeholder`);
    assert.ok(list.includes(name), `${name} is listed`);
    assert.match(r.stdout, /`ctx (check|status|sync|decision|playbook|about|relocate)\b/, `${name} tells the agent which commands to run`);
    if (name !== 'init') assert.match(r.stdout, /## Ground rules/, `${name} carries the ground rules`);
  }
  const map = ctx(root, ['playbook', 'map', '_root']).stdout;
  assert.match(map, /\*\*Never open\*\*: `\.env`/);
  assert.ok(map.includes(shas.sessions.slice(0, 10)), 'the unit playbook carries the unit\'s decision-flavoured commits');
  assert.match(map, /## Ground rules/);
  assert.match(ctx(root, ['playbook', 'decisions']).stdout, /Decision records already in the repository\*\*: `docs\/adr\/0001-use-postgres\.md`/);

  const unknownUnit = ctx(root, ['playbook', 'map', 'nope']);
  assert.equal(unknownUnit.code, 1);
  assert.match(unknownUnit.stderr, /no unit "nope"\. Units: _root/);
  assert.match(ctx(root, ['playbook', 'map']).stderr, /which unit\?/);
  assert.match(ctx(root, ['playbook', 'nonsense']).stderr, /unknown playbook "nonsense"/);
});

test('playbooks name a command the agent can actually run', () => {
  const { root } = makeFixture();
  ctx(root, ['init']);
  const absolute = ctx(root, ['playbook', 'finalize'], { env: { CTX_CMD: '' } }).stdout;
  assert.ok(absolute.includes(`${NODE_CTX} check`), 'with no ctx on PATH the playbook spells out the absolute command');
  const bin = tmpDir();
  write(bin, 'ctx', '#!/bin/sh\n');
  const onPath = ctx(root, ['playbook', 'finalize'], { env: { CTX_CMD: '', PATH: `${bin}:${CLEAN_PATH}` } }).stdout;
  assert.match(onPath, /Run `ctx check`/);
});

test('playbook init scaffolds on demand; refresh picks up code that appeared since', () => {
  const fresh = multiUnitRepo();
  const first = ctx(fresh, ['playbook', 'init']);
  assert.equal(first.code, 0, first.stderr);
  assert.match(first.stdout, /did not exist, so it was scaffolded just now/);
  assert.equal(has(fresh, '.context/modules/_root.md'), true);

  const root = multiUnitRepo();
  ctx(root, ['init', '--unit-tokens', '2000']);
  assert.deepEqual(fs.readdirSync(path.join(root, '.context/modules')).sort(), ['_root.md', 'api.md', 'jobs.md', 'web.md']);
  for (let i = 0; i < 4; i++) write(root, `cli/cmd${i}.js`, 'export const run = () => 1; // filler\n'.repeat(64));
  const again = ctx(root, ['playbook', 'refresh']);
  assert.equal(again.code, 0, again.stderr);
  assert.equal(has(root, '.context/modules/cli.md'), true, 'refresh adds a stub for code that appeared since');
  assert.match(again.stdout, /modules\/cli\.md\s+4 files/);
});

// ---------- analyze ----------

test('analyze drives an agent through every phase and leaves a synced knowledge base', () => {
  const root = multiUnitRepo();
  assert.equal(ctx(root, ['init', '--unit-tokens', '2000']).code, 0);
  const dry = ctx(root, ['analyze', '--agent-cmd', STUB_AGENT, '--dry-run']);
  assert.equal(dry.code, 0, dry.stderr);
  assert.match(dry.stdout, /steps\s+map → synthesize → decisions → finalize/);
  assert.match(dry.stdout, /map\s+4 units, ~\d+k tokens of source to read, 3 at a time/);
  assert.match(dry.stdout, /agent runs\s+7 /);
  assert.equal(has(root, '.context/.cache/stub-calls.log'), false, '--dry-run starts nothing');

  const unconfirmed = ctx(root, ['analyze', '--agent-cmd', STUB_AGENT]);
  assert.equal(unconfirmed.code, 1);
  assert.match(unconfirmed.stderr, /pass --yes/);

  const run = ctx(root, ['analyze', '--agent-cmd', STUB_AGENT, '--yes', '--concurrency', '2']);
  assert.equal(run.code, 0, run.stdout + run.stderr);
  for (const label of ['map _root', 'map api', 'map jobs', 'map web', 'synthesize', 'decisions', 'finalize']) assert.match(run.stdout, new RegExp(`✓ ${label}\\b`));
  assert.match(run.stdout, /Memory is in sync with the code\./);
  assert.ok(!/Warning:/.test(run.stdout), run.stdout);

  const log = calls(root);
  assert.deepEqual(log.map((c) => c.playbook), ['map', 'map', 'map', 'map', 'synthesize', 'decisions', 'finalize']);
  assert.deepEqual(log.slice(0, 4).map((c) => c.unit).sort(), ['_root', 'api', 'jobs', 'web']);
  assert.ok(log.every((c) => c.headless), 'every prompt opens with the non-interactive preface');
  assert.ok(log.every((c) => c.ctx.endsWith('.context/.cache/bin/ctx')), 'the agent is given a ctx command that works without any installation');
  assert.match(read(root, 'AGENTS.md'), /## Project memory/);
  assert.match(read(root, '.context/decisions/README.md'), /D-0001/);
  assert.equal(has(root, '.context/.cache/analyze/map_api.log'), true);
  assert.match(read(root, '.context/.cache/analyze/finalize.log'), /Synced\./);

  // Nothing left to do: a second run only re-verifies.
  const again = ctx(root, ['analyze', '--agent-cmd', STUB_AGENT, '--dry-run']);
  assert.match(again.stdout, /steps\s+finalize\n/);
});

test('a repository with too many module docs for one session gets areas, summarized before the synthesis', () => {
  const root = multiUnitRepo();
  assert.equal(ctx(root, ['init', '--unit-tokens', '2000']).code, 0);
  const cfgPath = path.join(root, '.context', 'config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  fs.writeFileSync(cfgPath, JSON.stringify({ ...cfg, areas: { after: 2, size: 2 } }, null, 2) + '\n');

  const dry = ctx(root, ['analyze', '--agent-cmd', STUB_AGENT, '--dry-run']);
  assert.equal(dry.code, 0, dry.stderr);
  assert.match(dry.stdout, /steps\s+map → areas → synthesize → decisions → finalize/);
  assert.match(dry.stdout, /areas\s+2 areas: 4 module docs are too many for one session/);
  assert.match(dry.stdout, /agent runs\s+9 /);

  const run = ctx(root, ['analyze', '--agent-cmd', STUB_AGENT, '--yes']);
  assert.equal(run.code, 0, run.stdout + run.stderr);
  for (const label of ['area _rest-01', 'area _rest-02']) assert.match(run.stdout, new RegExp(`✓ ${label}\\b`));
  assert.match(run.stdout, /Memory is in sync with the code\./);
  const log = calls(root).map((c) => c.playbook);
  assert.deepEqual(log, ['map', 'map', 'map', 'map', 'area', 'area', 'synthesize', 'decisions', 'finalize'], 'every area is summarized after the mapping and before the synthesis');

  const synth = ctx(root, ['playbook', 'synthesize']).stdout;
  assert.match(synth, /\*\*Area docs\*\* — read all of them first/);
  assert.ok(synth.includes('`.context/areas/_rest-01.md`'));
  assert.ok(!/\*\*Module docs\*\* — read all of them/.test(synth), 'the synthesis is not told to read every module doc');
  assert.match(ctx(root, ['playbook', 'decisions']).stdout, /sections of every area doc in `\.context\/areas\/`/);
  const area = ctx(root, ['playbook', 'area', '_rest-01']).stdout;
  assert.match(area, /summarize area `_rest-01`/);
  assert.ok(area.includes('`.context/modules/_root.md`') && area.includes('`.context/modules/api.md`'));
  assert.ok(!/\{\{[^}]*\}\}/.test(area), 'no unrendered placeholder');
  assert.match(read(root, '.context/INDEX.md'), /## Areas[\s\S]*areas\/_rest-02\.md/);
  assert.match(ctx(root, ['playbook', 'area', 'nope']).stderr, /no area "nope"\. Areas: _rest-01, _rest-02/);
  assert.equal(ctx(root, ['check']).code, 0);
  const areaDoc = path.join(root, '.context', 'areas', '_rest-01.md');
  fs.writeFileSync(areaDoc, fs.readFileSync(areaDoc, 'utf8').replace(/^covers: .*$/m, 'covers: []'));
  const bad = ctx(root, ['check']);
  assert.equal(bad.code, 1);
  assert.match(bad.stdout, /areas\/_rest-01\.md:1\s+`covers` is empty — an area doc must say which paths/);
});

test('areas come and go with the partition, and stubs nobody wrote do not outlive it', () => {
  const root = multiUnitRepo();
  ctx(root, ['init', '--unit-tokens', '2000']);
  assert.match(ctx(root, ['playbook', 'area', 'x']).stderr, /this repository has no areas/);
  const cfgPath = path.join(root, '.context', 'config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  fs.writeFileSync(cfgPath, JSON.stringify({ ...cfg, areas: { after: 2, size: 2 } }, null, 2) + '\n');
  assert.match(ctx(root, ['init']).stdout, /2 areas: too many module docs/);
  assert.equal(has(root, '.context/areas/_rest-01.md'), true);

  // An area stub nobody has started follows its area; one with someone's notes in it is left alone.
  fs.writeFileSync(cfgPath, JSON.stringify({ ...cfg, areas: { after: 2, size: 3 } }, null, 2) + '\n');
  ctx(root, ['init']);
  assert.match(read(root, '.context/areas/_rest-01.md'), /modules\/jobs\.md/, 'the untouched stub was written again for its new members');
  fs.appendFileSync(path.join(root, '.context', 'areas', '_rest-02.md'), '\nNotes so far: web is the front end.\n');

  // jobs/ leaves the analysis; its unwritten stub goes, and so do the untouched area stubs of the old grouping.
  write(root, '.contextignore', 'jobs/\n');
  fs.writeFileSync(cfgPath, JSON.stringify({ ...cfg, areas: { after: 10 } }, null, 2) + '\n');
  ctx(root, ['init']);
  assert.equal(has(root, '.context/modules/jobs.md'), false);
  assert.equal(has(root, '.context/areas/_rest-01.md'), false);
  assert.equal(has(root, '.context/areas/_rest-02.md'), true, 'a stub someone has started writing in is never removed');
  assert.equal(has(root, '.context/modules/api.md'), true);
  fs.rmSync(path.join(root, '.context', 'areas'), { recursive: true });
  assert.equal(ctx(root, ['check']).code, 0);
});

test('the plan estimates the time, and the cost for models it knows', () => {
  // The rates are calibrated on two measured runs: Express (182k tokens of source, 8 units, $2.95, 11.5 minutes) and
  // Django without tests/ and docs/ (3.88M tokens, 149 units, 17 areas, $42.72, 154 minutes). Each must stay within 15%.
  const express = estimateRun({ mapTokens: 182_000, mapSessions: 8, areaSessions: 0, later: ['synthesize', 'decisions', 'finalize'], concurrency: 3, model: 'claude-sonnet-5-5', mapModel: 'claude-haiku-5-5' });
  assert.ok(Math.abs(express.dollars / 2.95 - 1) < 0.15, `Express estimate ${express.dollars}`);
  assert.ok(Math.abs(express.minutes / 11.5 - 1) < 0.3, `Express time ${express.minutes}`);
  const django = estimateRun({ mapTokens: 3_875_315, mapSessions: 149, areaSessions: 17, concurrency: 3, model: 'claude-sonnet-5-5', mapModel: 'claude-haiku-5-5' });
  assert.ok(Math.abs(django.dollars / 42.72 - 1) < 0.15, `Django estimate ${django.dollars}`);
  assert.ok(Math.abs(django.minutes / 154 - 1) < 0.15, `Django time ${django.minutes}`);
  const withAreas = estimateRun({ mapTokens: 182_000, mapSessions: 8, areaSessions: 3, concurrency: 3, model: 'claude-sonnet-5-5', mapModel: 'claude-haiku-5-5' });
  assert.ok(withAreas.dollars > express.dollars && withAreas.minutes > express.minutes, 'area sessions add time and cost');
  const root = multiUnitRepo();
  const known = ctx(root, ['analyze', '--agent', 'claude', '--model', 'claude-sonnet-5-5', '--map-model', 'claude-haiku-5-5', '--dry-run']);
  assert.match(known.stdout, /estimate\s+~\d+ minutes, \$\d+\.\d\d–\$\d+\.\d\d at API list prices \(scaled from one measured run/);
  assert.match(ctx(root, ['analyze', '--agent', 'claude', '--model', 'opus', '--dry-run']).stdout, /estimate\s+~\d+ minutes, \$/);
  assert.match(ctx(root, ['analyze', '--agent', 'claude', '--model', 'mystery-1', '--dry-run']).stdout, /estimate\s+~\d+ minutes; no dollar estimate for model "mystery-1"/);
  assert.match(ctx(root, ['analyze', '--agent', 'claude', '--dry-run']).stdout, /pass --model \(and --map-model\) for a dollar estimate/);
  assert.match(ctx(root, ['analyze', '--agent-cmd', STUB_AGENT, '--dry-run']).stdout, /no dollar estimate for this agent/);
});

test('analyze stops at a failed unit, and a re-run resumes instead of starting over', () => {
  const root = multiUnitRepo();
  ctx(root, ['init', '--unit-tokens', '2000']);
  const failed = ctx(root, ['analyze', '--agent-cmd', STUB_AGENT, '--yes', '--retries', '0'], { env: { STUB_FAIL_UNIT: 'web' } });
  assert.equal(failed.code, 1);
  assert.match(failed.stdout, /✗ map web\s+agent exited with code 3\s+\(log: \.context\/\.cache\/analyze\/map_web\.log\)/);
  assert.match(failed.stdout, /1 unit could not be mapped\. Run `ctx analyze` again to resume/);
  assert.ok(!calls(root).some((c) => c.playbook === 'synthesize'), 'later phases do not run on top of a hole');
  assert.match(read(root, '.context/.cache/analyze/map_web.log'), /refusing to map web/);

  fs.rmSync(path.join(root, '.context/.cache/stub-calls.log'));
  const resumed = ctx(root, ['analyze', '--agent-cmd', STUB_AGENT, '--yes']);
  assert.equal(resumed.code, 0, resumed.stdout + resumed.stderr);
  assert.deepEqual(calls(root).map((c) => c.playbook + (c.unit ? ` ${c.unit}` : '')), ['map web', 'synthesize', 'decisions', 'finalize']);
});

test('analyze does not take an agent\'s word for it', () => {
  const root = multiUnitRepo();
  ctx(root, ['init', '--unit-tokens', '2000']);
  // The agent exits 0 but writes nothing: that is a failure, and it is retried once.
  const lazy = ctx(root, ['analyze', '--agent-cmd', STUB_AGENT, '--yes', '--only', 'map', '--units', 'api'], { env: { STUB_LAZY_UNIT: 'api' } });
  assert.equal(lazy.code, 1);
  assert.match(lazy.stdout, /✗ map api\s+agent finished but the expected docs are still unwritten — retrying/);
  assert.equal(calls(root).length, 2);

  // The agent edits a source file: analysis must never do that, so it is reported.
  const touched = ctx(root, ['analyze', '--agent-cmd', STUB_AGENT, '--yes', '--only', 'map'], { env: { STUB_TOUCH_SOURCE: 'jobs' } });
  assert.equal(touched.code, 0, touched.stdout);
  assert.match(touched.stdout, /Warning: 1 file outside \.context\/ changed during the run[^\n]*\n\s+package\.json/);

  assert.match(ctx(root, ['analyze', '--only', 'mapping', '--yes']).stderr, /unknown phase "mapping"/);
  assert.match(ctx(root, ['analyze', '--agent', 'hal9000', '--yes']).stderr, /unknown agent "hal9000"/);
  // An agent that cannot be started is reported as such, once: retrying would not help.
  const missing = ctx(root, ['analyze', '--agent-cmd', '/nonexistent/agent-binary', '--yes', '--only', 'synthesize']);
  assert.equal(missing.code, 1);
  assert.match(missing.stdout, /✗ synthesize\s+the agent command could not be started/);
  assert.ok(!/retrying/.test(missing.stdout));
  const noCodex = ctx(root, ['analyze', '--agent', 'codex', '--yes', '--only', 'synthesize']);
  assert.equal(noCodex.code, 1);
  assert.match(noCodex.stderr, /^ctx: `codex` was not found on PATH/, 'checked before any session starts');
});

test('analyze: a dry run and a declined run write nothing, and bad numbers are usage errors', () => {
  const root = multiUnitRepo();
  const dry = ctx(root, ['analyze', '--agent-cmd', STUB_AGENT, '--dry-run']);
  assert.equal(dry.code, 0, dry.stderr);
  assert.match(dry.stdout, /steps\s+map → synthesize → decisions → finalize/);
  assert.match(dry.stdout, /nothing was started and nothing was written/);
  assert.equal(has(root, '.context'), false, 'planning a run in a repository without a knowledge base must not create one');
  const declined = ctx(root, ['analyze', '--agent-cmd', STUB_AGENT]);
  assert.equal(declined.code, 1);
  assert.equal(has(root, '.context'), false);

  for (const [flag, value] of [['--retries', 'abc'], ['--retries', '-1'], ['--concurrency', '0'], ['--concurrency', '1.5'], ['--timeout', 'soon']]) {
    const r = ctx(root, ['analyze', '--agent-cmd', STUB_AGENT, '--yes', flag, value]);
    assert.equal(r.code, 1, `${flag} ${value}`);
    assert.match(r.stderr, new RegExp(`^ctx: ${flag} must be `), `${flag} ${value}`);
    assert.ok(!/\n\s+at /.test(r.stderr), 'a usage error, not a stack trace');
  }
  assert.equal(has(root, '.context'), false);
  const home = tmpDir();
  assert.match(ctx(home, ['analyze', '--agent-cmd', STUB_AGENT, '--yes'], { env: { HOME: home } }).stderr, /is not a project directory/);
  assert.match(ctx(home, ['playbook', 'init'], { env: { HOME: home } }).stderr, /is not a project directory/);

  const models = ctx(root, ['analyze', '--agent', 'claude', '--model', 'opus', '--map-model', 'haiku', '--dry-run']);
  assert.match(models.stdout, /agent\s+claude \(opus\) · mapping with haiku/);
});

test('analyze gives up on a session that runs past its time limit', () => {
  const root = multiUnitRepo();
  ctx(root, ['init', '--unit-tokens', '2000']);
  const slow = ctx(root, ['analyze', '--agent-cmd', STUB_AGENT, '--yes', '--only', 'map', '--units', 'api', '--timeout', '0.01', '--retries', '0'], { env: { STUB_SLEEP_MS: '4000' } });
  assert.equal(slow.code, 1);
  assert.match(slow.stdout, /✗ map api\s+timed out after 0\.6s/);
  assert.match(ctx(root, ['analyze', '--agent-cmd', STUB_AGENT, '--units', 'nope', '--dry-run']).stderr, /no unit "nope"\. Units: _root, api, jobs, web/);
});

test('agent adapters: Claude gets an allow-list and hard denials for secret files; Codex gets a sandbox', () => {
  const claude = makeAdapter({ agent: 'claude', model: 'haiku', budget: 2, ctxCmd: '/repo/.context/.cache/bin/ctx', secrets: ['.env', 'config/prod.tfvars', 'odd(1).pem'], probe: () => true });
  assert.deepEqual(claude.args.slice(4, 6), ['--permission-prompts', 'none']);
  assert.ok(!makeAdapter({ agent: 'claude', ctxCmd: 'ctx', probe: () => false }).args.includes('--permission-prompts'), 'older Claude Code does not know the flag');
  assert.equal(claude.cmd, 'claude');
  const a = claude.args;
  assert.deepEqual(a.slice(0, 4), ['-p', 'Follow the instructions provided on standard input exactly and completely.', '--permission-mode', 'acceptEdits']);
  assert.deepEqual(a.slice(a.indexOf('--model'), a.indexOf('--model') + 2), ['--model', 'haiku']);
  assert.deepEqual(a.slice(a.indexOf('--max-budget-usd'), a.indexOf('--max-budget-usd') + 2), ['--max-budget-usd', '2']);
  const allow = a.slice(a.indexOf('--allowedTools') + 1, a.indexOf('--disallowedTools'));
  assert.ok(allow.includes('Bash(/repo/.context/.cache/bin/ctx *)'));
  assert.ok(allow.includes('Bash(git log *)') && allow.includes('Write') && allow.includes('Edit'));
  assert.ok(!allow.some((r) => /^Bash\((cat|head|tail|grep|rg|sort|uniq|cut|sed|awk|less|more|find|xargs|rm|npm|node|sh|bash|curl|git (commit|push|checkout|reset|add))\b/.test(r)), 'none of the usual ways to print a file, mutate the repo or reach the network');
  assert.deepEqual(allow.filter((r) => r.startsWith('Bash(') && !r.startsWith('Bash(git ') && !r.includes('/ctx ')), ['Bash(ls *)', 'Bash(wc *)']);
  assert.ok(!allow.includes('Bash') && !allow.includes('Bash(*)'));
  assert.deepEqual(a.slice(a.indexOf('--disallowedTools') + 1), ['Read(./.env)', 'Read(./config/prod.tfvars)']);
  assert.deepEqual([claude.guarded, claude.unguarded], [2, ['odd(1).pem']], 'a path that cannot be written as a rule is reported, not silently dropped');
  assert.match(claude.note, /Files the scan lists as secret are blocked/);
  assert.ok(!makeAdapter({ agent: 'claude', ctxCmd: 'ctx', probe: () => true }).args.includes('--disallowedTools'), 'no secrets, no deny list');

  const codex = makeAdapter({ agent: 'codex', model: 'gpt-x', ctxCmd: 'ctx', secrets: ['.env'] });
  assert.deepEqual([codex.cmd, ...codex.args], ['codex', 'exec', '--sandbox', 'workspace-write', '--skip-git-repo-check', '-m', 'gpt-x', '-']);
  assert.deepEqual(codex.unguarded, ['.env'], 'Codex has no deny rules: only the instructions keep it away from secret files');
  const custom = makeAdapter({ agentCmd: 'my-agent --stdin', ctxCmd: 'ctx' });
  assert.deepEqual([custom.cmd, custom.shell], ['exec my-agent --stdin', true]);
  assert.equal(makeAdapter({ agentCmd: 'filter | my-agent', ctxCmd: 'ctx' }).cmd, 'filter | my-agent', 'a pipeline is left as written');
  assert.throws(() => makeAdapter({ agent: 'hal9000', ctxCmd: 'ctx' }), /unknown agent/);
});

// ---------- setup ----------

test('setup installs the skill and a launcher, and uninstall removes exactly those', () => {
  const home = tmpDir('ctx-home-');
  fs.mkdirSync(path.join(home, '.claude'));
  fs.mkdirSync(path.join(home, '.codex'));
  fs.mkdirSync(path.join(home, '.local', 'bin'), { recursive: true });
  const env = { HOME: home, PATH: `${path.join(home, '.local', 'bin')}:${CLEAN_PATH}` };
  const r = ctx(home, ['setup'], { env });
  assert.equal(r.code, 0, r.stderr);
  for (const agent of ['.claude', '.codex']) {
    const skill = read(home, `${agent}/skills/ctx/SKILL.md`);
    assert.match(skill, /^---\nname: ctx\ndescription: /);
    assert.ok(!/\{\{/.test(skill), 'placeholders are filled in');
    assert.ok(skill.includes(NODE_CTX), 'the skill knows where the CLI lives even if PATH does not');
  }
  const shim = path.join(home, '.local', 'bin', 'ctx');
  assert.ok(fs.statSync(shim).mode & 0o100, 'the launcher is executable');
  const viaShim = spawnSync(shim, ['--version'], { encoding: 'utf8', env: { ...process.env, ...env } });
  assert.match(viaShim.stdout, /^\d+\.\d+\.\d+\n$/);
  assert.match(r.stdout, /`ctx` now works in any directory/);
  assert.match(ctx(home, ['setup'], { env }).stdout, /up to date \(Claude Code skill\)[\s\S]*up to date \(launcher\)/);

  // Uninstall takes back the files setup wrote. A skill folder that has gained other files keeps them.
  write(home, '.codex/skills/ctx/notes.md', 'mine\n');
  const un = ctx(home, ['setup', '--uninstall'], { env });
  assert.equal(un.code, 0, un.stderr);
  assert.equal(has(home, '.claude/skills/ctx'), false);
  assert.equal(has(home, '.codex/skills/ctx/SKILL.md'), false);
  assert.equal(read(home, '.codex/skills/ctx/notes.md'), 'mine\n');
  assert.match(un.stdout, /the folder stays: it holds 1 other file/);
  assert.equal(fs.existsSync(shim), false);
  assert.equal(has(home, '.claude'), true);
});

test('setup never overwrites something it did not install', () => {
  const home = tmpDir('ctx-home-');
  write(home, '.claude/skills/ctx/SKILL.md', '---\nname: ctx\ndescription: somebody else\'s skill\n---\n');
  write(home, '.local/bin/ctx', '#!/bin/sh\necho other tool\n');
  const env = { HOME: home, PATH: CLEAN_PATH };
  const r = ctx(home, ['setup'], { env });
  assert.match(r.stdout, /skipped — a different "ctx" skill is already there/);
  assert.match(r.stdout, /skipped — a different `ctx` is already there/);
  assert.match(read(home, '.claude/skills/ctx/SKILL.md'), /somebody else/);
  const un = ctx(home, ['setup', '--uninstall'], { env });
  assert.match(un.stdout, /left alone — not installed by ctx/);
  assert.equal(read(home, '.local/bin/ctx'), '#!/bin/sh\necho other tool\n');

  const only = tmpDir('ctx-home-');
  const custom = ctx(only, ['setup', '--dir', path.join(only, 'skills'), '--no-bin'], { env: { HOME: only, PATH: CLEAN_PATH } });
  assert.equal(custom.code, 0, custom.stderr);
  assert.equal(has(only, 'skills/ctx/SKILL.md'), true);
  assert.equal(has(only, '.local'), false);
  assert.equal(has(only, '.claude'), false);
});

test('check can report on one doc, and analyze can start from a later phase', () => {
  const { root, shas } = makeFixture();
  ctx(root, ['init']);
  fillKb(root, shas);
  write(root, '.context/glossary.md', read(root, '.context/glossary.md') + '\nSee `src/gone/away.js:3`.\n');
  const all = ctx(root, ['check']);
  assert.equal(all.code, 1);
  const one = ctx(root, ['check', '.context/modules/_root.md']);
  assert.equal(one.code, 0, 'another doc\'s error does not fail this one');
  assert.match(one.stdout, /No problems found\./);
  assert.match(one.stdout, /Showing findings for modules\/_root\.md only/);
  assert.equal(ctx(root, ['check', 'glossary.md']).code, 1);
  assert.equal(JSON.parse(ctx(root, ['check', 'modules', '--json']).stdout).errors.length, 0, 'a folder of docs works too');
  assert.match(ctx(root, ['check', 'modules/nope.md']).stderr, /no doc "modules\/nope\.md" in \.context\//);

  const later = ctx(root, ['analyze', '--agent-cmd', STUB_AGENT, '--from', 'decisions', '--dry-run']);
  assert.match(later.stdout, /steps\s+decisions → finalize\n/);
  assert.match(ctx(root, ['analyze', '--agent-cmd', STUB_AGENT, '--from', 'later', '--dry-run']).stderr, /unknown phase "later"/);
});

test('a Node older than 18 is told so, and nothing is loaded', () => {
  const dir = tmpDir();
  // The version this process reports, as an older Node would report it.
  write(dir, 'old-node.cjs', "Object.defineProperty(process, 'versions', { value: Object.assign({}, process.versions, { node: '16.20.2' }) });\n");
  const r = spawnSync(process.execPath, ['-r', path.join(dir, 'old-node.cjs'), SCRIPT, 'scan'], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^ctx needs Node 18 or later; this is v/);
  assert.equal(r.stdout, '');
  assert.equal(has(dir, '.context'), false);
});
