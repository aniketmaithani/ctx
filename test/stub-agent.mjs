#!/usr/bin/env node
// A stand-in for a coding agent, used by the tests of `ctx analyze`.
// It reads a playbook on stdin, works out which one it is, and does the minimum an agent would: write the docs
// the playbook asks for and call the ctx commands it names. Every call is appended to .context/.cache/stub-calls.log.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const prompt = fs.readFileSync(0, 'utf8');
const root = process.cwd();
const kb = (...p) => path.join(root, '.context', ...p);
const ctx = (...args) => execFileSync(process.env.CTX_CMD, args, { cwd: root, encoding: 'utf8' });

function finish(rel, summary, edit = (t) => t) {
  let text = fs.readFileSync(kb(rel), 'utf8');
  text = text.replace('<!-- ctx:stub -->\n', '').replace(/<!-- guide[\s\S]*?-->\n?/g, '').replace(/^summary:.*$/m, `summary: ${summary}`).replace(/^coverage:.*$/m, 'coverage: full');
  fs.writeFileSync(kb(rel), edit(text));
}

const title = (/^# ctx playbook · (\w+)/m.exec(prompt) || [])[1] || 'unknown';
const unit = (/document unit `([^`]+)`|summarize area `([^`]+)`/.exec(prompt) || []).slice(1).find(Boolean) || '';
fs.mkdirSync(kb('.cache'), { recursive: true });
fs.appendFileSync(kb('.cache', 'stub-calls.log'), JSON.stringify({ playbook: title, unit, headless: prompt.startsWith('You are running non-interactively'), ctx: process.env.CTX_CMD }) + '\n');

if (process.env.STUB_SLEEP_MS) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Number(process.env.STUB_SLEEP_MS));

if (title === 'map') {
  if (process.env.STUB_FAIL_UNIT === unit) { console.error(`stub agent: refusing to map ${unit}`); process.exit(3); }
  if (process.env.STUB_LAZY_UNIT === unit) { console.log('I looked at it and decided not to write anything.'); process.exit(0); }
  const doc = (/Write the module doc at `\.context\/([^`]+)`/.exec(prompt) || [])[1];
  finish(doc, `Stub summary of ${unit}`);
  if (process.env.STUB_TOUCH_SOURCE === unit) fs.appendFileSync(path.join(root, 'package.json'), '\n');
} else if (title === 'area') {
  const doc = (/Write the area doc at `\.context\/([^`]+)`/.exec(prompt) || [])[1];
  const area = (/summarize area `([^`]+)`/.exec(prompt) || [])[1] || '';
  finish(doc, `Stub summary of area ${area}`);
} else if (title === 'synthesize') {
  for (const f of ['overview.md', 'architecture.md', 'features.md', 'conventions.md', 'operations.md', 'harness.md', 'glossary.md', 'risks.md']) finish(f, `Stub ${f}`);
} else if (title === 'decisions') {
  const out = ctx('decision', 'new', 'Keep every area in its own top-level directory', '--kind', 'architecture', '--confidence', 'low', '--origin', 'default');
  const rel = (/\.context\/(decisions\/\S+\.md)/.exec(out) || [])[1];
  finish(rel, 'Each area lives in its own top-level directory', (t) => t.replace('affects: []', 'affects: ["**"]').replace('## Evidence\n', '## Evidence\n- [code] `package.json:1`\n'));
  finish('open-questions.md', 'What only a maintainer can answer');
} else if (title === 'finalize') {
  finish('BRIEF.md', 'Always-loaded orientation for agents and newcomers');
  console.log(ctx('sync'));
} else {
  console.error(`stub agent: unrecognised prompt (${title})`);
  process.exit(4);
}
console.log(`stub agent: ${title} ${unit} done`);
