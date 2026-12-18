// Bridges: the managed block in AGENTS.md / CLAUDE.md that puts the brief in front of every agent, every session.
//
// AGENTS.md is the cross-agent standard (Codex, Cursor, Copilot, Gemini CLI, …) and has no import syntax, so the
// brief is inlined there. Claude Code (2.1.277 and later) reads AGENTS.md by itself only when the repository has
// neither a CLAUDE.md nor a CLAUDE.local.md; when one of those exists, the block goes into it as an
// `@.context/BRIEF.md` import instead — unless that CLAUDE.md already imports AGENTS.md.
import fs from 'node:fs';
import path from 'node:path';
import { KB_DIR, BRIDGE_BEGIN, BRIDGE_END } from './files.mjs';
import { kbPath, loadConfig, isStub } from './kb.mjs';
import { exists, readText, writeText, parseFrontmatter } from './util.mjs';

export const BEGIN = BRIDGE_BEGIN;
export const END = BRIDGE_END;

const PROTOCOL = `## Project memory

This repository keeps a maintained knowledge base in \`${KB_DIR}/\` — what the project does, how it is built, and why. Use it instead of re-exploring the codebase.

- **Orient**: the brief below is the always-loaded summary. \`${KB_DIR}/INDEX.md\` maps every other doc; open only what the task needs.
- **Before changing code**: read the module doc for that area and the decisions that govern it — \`ctx about <path>\` lists both.
- **Decisions** (\`${KB_DIR}/decisions/\`): \`confirmed\` and \`accepted\` records are binding — do not contradict them without the user's agreement. \`inferred\` records are evidence-based hypotheses about choices nobody documented: weigh their stated confidence, treat them as cautions, and say so when a change conflicts with one.
- **Trust but verify**: memory can trail the code. \`ctx status\` shows what is stale. When a doc and the code disagree, the code wins and the doc gets fixed.
- **Keep it current**: when you change behavior or structure, or make a design choice, run \`ctx relocate\` (it re-points the citations your edits moved), update the affected docs, record the decision (\`ctx playbook record\`), then run \`ctx sync\`.

If the \`ctx\` command is unavailable, the knowledge base is plain markdown: read and edit it directly.`;

/** The brief as it appears inside AGENTS.md: no frontmatter, no title, headings one level down, no comments. */
export function inlineBrief(briefText) {
  const body = parseFrontmatter(briefText).body.replace(/<!--[\s\S]*?-->/g, '');
  const out = [];
  let fence = false;
  let droppedTitle = false;
  for (const line of body.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; out.push(line); continue; }
    if (!fence) {
      if (!droppedTitle && /^#\s+/.test(line)) { droppedTitle = true; continue; }
      const h = /^(#{2,5})(\s+.*)$/.exec(line);
      if (h) { out.push('#' + h[1] + h[2]); continue; }
    }
    out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function renderBlock(kind, briefText, { importAgents = false } = {}) {
  const parts = [BEGIN, '<!-- Managed by `ctx sync`. Edit .context/BRIEF.md, not this block. -->', PROTOCOL, ''];
  if (kind === 'inline') parts.push(inlineBrief(briefText));
  else parts.push(`@${KB_DIR}/BRIEF.md`);
  if (importAgents) parts.push('', '@AGENTS.md');
  parts.push(END);
  return parts.join('\n');
}

/** Insert or replace the managed block, leaving the rest of the file exactly as it was. */
export function upsertBlock(text, block) {
  const start = text.indexOf(BEGIN);
  const end = text.indexOf(END);
  if (start >= 0 && end > start) return text.slice(0, start) + block + text.slice(end + END.length);
  const base = text.replace(/\s+$/, '');
  return (base ? base + '\n\n' : '') + block + '\n';
}

export function removeBlock(text) {
  const start = text.indexOf(BEGIN);
  const end = text.indexOf(END);
  if (start < 0 || end <= start) return text;
  const out = (text.slice(0, start).replace(/\s+$/, '') + '\n' + text.slice(end + END.length).replace(/^\s+/, '\n')).trim();
  return out ? out + '\n' : '';
}

const importsAgents = (text) => /(^|\s)@(\.\/)?AGENTS\.md(\s|$)/m.test(text);

function apply(root, file, block) {
  const abs = path.join(root, file);
  const before = readText(abs);
  if (block == null) {
    if (before == null || !before.includes(BEGIN)) return null;
    const after = removeBlock(before);
    if (after.trim()) writeText(abs, after); else fs.rmSync(abs);
    return { file, action: after.trim() ? 'removed block' : 'deleted (held only the block)' };
  }
  const after = upsertBlock(before || '', block);
  if (after === before) return { file, action: 'unchanged' };
  writeText(abs, after);
  return { file, action: before == null ? 'created' : before.includes(BEGIN) ? 'updated' : 'block added' };
}

/**
 * Bring AGENTS.md / CLAUDE.md in line with the brief and the configured bridge policy.
 * Returns a list of { file, action } describing what changed. Does nothing while the brief is still a stub.
 */
export function writeBridges(root, { remove = false } = {}) {
  const cfg = loadConfig(root);
  const brief = readText(kbPath(root, 'BRIEF.md'));
  const results = [];
  const note = (r) => { if (r) results.push(r); };
  if (remove) {
    for (const f of ['AGENTS.md', 'CLAUDE.md', 'CLAUDE.local.md']) note(apply(root, f, null));
    return results;
  }
  if (!brief || isStub(brief)) return [{ file: 'AGENTS.md / CLAUDE.md', action: 'skipped — BRIEF.md is not written yet' }];

  const hasClaude = exists(path.join(root, 'CLAUDE.md'));
  const hasAgents = exists(path.join(root, 'AGENTS.md'));
  if (cfg.local) {
    // Local mode keeps the repo's tracked files untouched: everything goes through the git-excluded CLAUDE.local.md.
    // A CLAUDE.local.md stops Claude Code from reading AGENTS.md natively, so re-import it when there is no CLAUDE.md.
    note(apply(root, 'CLAUDE.local.md', renderBlock('import', brief, { importAgents: hasAgents && !hasClaude })));
    note(apply(root, 'AGENTS.md', null));
    note(apply(root, 'CLAUDE.md', null));
    return results;
  }
  const agentsOn = Boolean(cfg.bridges.agents_md);
  note(apply(root, 'AGENTS.md', agentsOn ? renderBlock('inline', brief) : null));
  const claudeText = hasClaude ? readText(path.join(root, 'CLAUDE.md')) || '' : '';
  const viaAgents = agentsOn && hasClaude && importsAgents(claudeText.replace(new RegExp(`${BEGIN}[\\s\\S]*?${END}`), ''));
  const mode = cfg.bridges.claude_md;
  const claudeOn = mode === true ? !viaAgents : mode === 'auto' ? hasClaude && !viaAgents : false;
  note(apply(root, 'CLAUDE.md', claudeOn ? renderBlock('import', brief) : null));
  // Someone's own CLAUDE.local.md with no CLAUDE.md: Claude Code then skips AGENTS.md, so the brief has to be imported there.
  const ownLocal = removeBlock(readText(path.join(root, 'CLAUDE.local.md')) || '').trim() !== '';
  const localOn = mode === 'auto' && !hasClaude && ownLocal;
  note(apply(root, 'CLAUDE.local.md', localOn ? renderBlock('import', brief) : null));
  return results;
}
