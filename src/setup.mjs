// Setup: install the agent skill for Claude Code and Codex, and a `ctx` launcher on PATH.
// Everything written here carries a marker, and uninstall removes only what carries it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exists, readText, writeText, plural, CtxError, TOOL_ROOT, TOOL_VERSION } from './util.mjs';

const SKILL_MARK = '<!-- ctx-skill';
const SHIM_MARK = '# ctx launcher';

function skillText() {
  const tpl = readText(path.join(TOOL_ROOT, 'skill', 'ctx', 'SKILL.md'));
  if (tpl == null) throw new CtxError(`skill template is missing from the ctx installation at ${TOOL_ROOT}`);
  const script = path.join(TOOL_ROOT, 'bin', 'ctx.mjs');
  return tpl.replace('{{ctx_fallback}}', () => `node ${/\s/.test(script) ? JSON.stringify(script) : script}`).replace('{{version}}', () => TOOL_VERSION);
}

const onPath = (dir) => (process.env.PATH || '').split(path.delimiter).some((d) => d && path.resolve(d) === path.resolve(dir));

function findCtxOnPath() {
  for (const d of (process.env.PATH || '').split(path.delimiter)) {
    if (d && exists(path.join(d, 'ctx'))) return path.join(d, 'ctx');
  }
  return null;
}

/**
 * Install or remove the integrations. Options:
 *   claude / codex   limit skill installation to one agent (default: every agent whose home directory exists)
 *   dir              install the skill into an additional skills directory
 *   bin              true → ~/.local/bin, or a directory path; false → skip the launcher
 *   uninstall        remove what a previous setup installed
 * Returns a list of { target, action } describing exactly what was done.
 */
export function runSetup(opts = {}) {
  const home = os.homedir();
  const results = [];
  const note = (target, action) => results.push({ target, action });

  const explicit = opts.claude || opts.codex || opts.dir;
  const skillDirs = [];
  if (opts.claude || (!explicit && exists(path.join(home, '.claude')))) skillDirs.push(['Claude Code', path.join(home, '.claude', 'skills')]);
  if (opts.codex || (!explicit && exists(path.join(home, '.codex')))) skillDirs.push(['Codex', path.join(home, '.codex', 'skills')]);
  if (typeof opts.dir === 'string') skillDirs.push(['custom', path.resolve(opts.dir)]);

  for (const [agent, dir] of skillDirs) {
    const file = path.join(dir, 'ctx', 'SKILL.md');
    const current = readText(file);
    if (opts.uninstall) {
      if (current == null) continue;
      if (!current.includes(SKILL_MARK)) { note(file, 'left alone — not installed by ctx'); continue; }
      fs.rmSync(file);
      let others = [];
      try { others = fs.readdirSync(path.dirname(file)); } catch { /* the folder is already gone */ }
      if (!others.length) { try { fs.rmdirSync(path.dirname(file)); } catch { /* not ours to insist */ } }
      note(file, `removed (${agent} skill)${others.length ? ` — the folder stays: it holds ${plural(others.length, 'other file')}` : ''}`);
      continue;
    }
    if (current != null && !current.includes(SKILL_MARK)) { note(file, `skipped — a different "ctx" skill is already there`); continue; }
    const text = skillText();
    if (current === text) { note(file, `up to date (${agent} skill)`); continue; }
    writeText(file, text);
    const how = agent === 'Claude Code' ? 'type /ctx, or just ask' : agent === 'Codex' ? 'ask for it by name: "use the ctx skill to …"' : 'skill';
    note(file, `${current == null ? 'installed' : 'updated'} (${agent} skill — ${how})`);
  }
  if (!skillDirs.length && !opts.uninstall) note('skills', 'no agent found (~/.claude or ~/.codex) — pass --claude, --codex or --dir <skills directory>');

  if (opts.bin !== false) {
    const binDir = typeof opts.bin === 'string' ? path.resolve(opts.bin) : path.join(home, '.local', 'bin');
    const file = path.join(binDir, 'ctx');
    const current = readText(file);
    const script = path.join(TOOL_ROOT, 'bin', 'ctx.mjs');
    if (opts.uninstall) {
      if (current != null && current.includes(SHIM_MARK)) { fs.rmSync(file); note(file, 'removed (launcher)'); }
    } else {
      const existing = findCtxOnPath();
      // Prefer the node that ran setup (agents and GUI apps do not always inherit a version manager's PATH);
      // fall back to whatever `node` is on PATH if that binary has since been removed.
      const shim = `#!/bin/sh\n${SHIM_MARK} — runs ${script}; remove with \`ctx setup --uninstall\`\nNODE="${process.execPath}"\n[ -x "$NODE" ] || NODE=node\nexec "$NODE" "${script}" "$@"\n`;
      if (current != null && !current.includes(SHIM_MARK)) {
        note(file, 'skipped — a different `ctx` is already there');
      } else if (current == null && existing && path.resolve(existing) !== path.resolve(file)) {
        note(existing, '`ctx` is already on PATH (for example via `npm link`) — no launcher needed');
      } else if (current === shim) {
        note(file, onPath(binDir) ? 'up to date (launcher)' : `up to date, but ${binDir} is not on your PATH`);
      } else if (typeof opts.bin !== 'string' && !exists(binDir)) {
        note(binDir, 'no launcher installed — this directory does not exist. Run `npm link` in the ctx folder, or `ctx setup --bin <dir on your PATH>`');
      } else {
        fs.mkdirSync(binDir, { recursive: true });
        fs.writeFileSync(file, shim, { mode: 0o755 });
        fs.chmodSync(file, 0o755);
        note(file, onPath(binDir) ? 'installed (launcher — `ctx` now works in any directory)' : `installed, but ${binDir} is not on your PATH — add it, or run \`npm link\` in the ctx folder`);
      }
    }
  }
  return results;
}
