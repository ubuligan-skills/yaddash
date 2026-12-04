#!/usr/bin/env node
// yaddash agent-stats: measure real agent workflow cost from Claude Code session transcripts.
// Usage:
//   node agent-stats.mjs                 -> newest session of the current project
//   node agent-stats.mjs --all           -> all sessions of the current project (aggregate)
//   node agent-stats.mjs <file.jsonl>... -> given transcripts
//   add --json for machine-readable output, --cwd <dir> to pick another project
// Read-only. Prints measured values only; nothing is estimated.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const argv = process.argv.slice(2);
const flag = (f) => argv.includes(f);
const opt = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : undefined; };
const cwd = path.resolve(opt('--cwd') || process.cwd());
const files = argv.filter((a, i) => a.endsWith('.jsonl') && argv[i - 1] !== '--cwd');

function projectDir(dir) {
  const base = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
  return path.join(base, dir.replace(/[^a-zA-Z0-9]/g, '-'));
}

let targets = files;
if (!targets.length) {
  const pd = projectDir(cwd);
  if (!fs.existsSync(pd)) { console.error(`No transcripts: ${pd}`); process.exit(2); }
  const all = fs.readdirSync(pd).filter((f) => f.endsWith('.jsonl'))
    .map((f) => path.join(pd, f))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  if (!all.length) { console.error(`No .jsonl in ${pd}`); process.exit(2); }
  targets = flag('--all') ? all : [all[0]];
}

const S = {
  sessions: targets.length, turns: 0, apiCalls: 0, toolCalls: 0, toolErrors: 0,
  tokens: { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 },
  wallMs: 0, byTool: {}, resultChars: {}, dupCalls: {}, fileReads: {}, bigOutputs: [],
};
const norm = (p) => (p || '').replace(/\\/g, '/').toLowerCase();
const keyOf = (name, input) => name + ' ' + JSON.stringify(input);

for (const f of targets) {
  const lines = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean);
  const seenMsg = new Set(); const seenCall = new Map(); const idName = new Map();
  let t0 = null, t1 = null;
  for (const line of lines) {
    let o; try { o = JSON.parse(line); } catch { continue; }
    if (o.isSidechain) continue;
    if (o.timestamp) { const t = Date.parse(o.timestamp); if (!t0 || t < t0) t0 = t; if (!t1 || t > t1) t1 = t; }
    const m = o.message;
    if (o.type === 'user' && typeof m?.content === 'string') S.turns++;
    if (o.type === 'assistant' && m) {
      if (m.id && !seenMsg.has(m.id)) {
        seenMsg.add(m.id); S.apiCalls++;
        const u = m.usage || {};
        S.tokens.input += u.input_tokens || 0;
        S.tokens.cacheWrite += u.cache_creation_input_tokens || 0;
        S.tokens.cacheRead += u.cache_read_input_tokens || 0;
        S.tokens.output += u.output_tokens || 0;
      }
      for (const c of m.content || []) {
        if (c.type !== 'tool_use') continue;
        S.toolCalls++; S.byTool[c.name] = (S.byTool[c.name] || 0) + 1; idName.set(c.id, c.name);
        const k = keyOf(c.name, c.input);
        seenCall.set(k, (seenCall.get(k) || 0) + 1);
        const fp = c.input?.file_path;
        if (c.name === 'Read' && fp) S.fileReads[norm(fp)] = (S.fileReads[norm(fp)] || 0) + 1;
      }
    }
    if (o.type === 'user' && Array.isArray(m?.content)) {
      for (const c of m.content) {
        if (c.type !== 'tool_result') continue;
        if (c.is_error) S.toolErrors++;
        const txt = typeof c.content === 'string' ? c.content
          : (c.content || []).map((x) => x.text || '').join('');
        const name = idName.get(c.tool_use_id) || '?';
        S.resultChars[name] = (S.resultChars[name] || 0) + txt.length;
        if (txt.length > 20000) S.bigOutputs.push({ tool: name, chars: txt.length, session: path.basename(f) });
      }
    }
  }
  for (const [k, n] of seenCall) if (n > 1) S.dupCalls[k.slice(0, 160)] = (S.dupCalls[k.slice(0, 160)] || 0) + n;
  if (t0 && t1) S.wallMs += t1 - t0;
}

const rereads = Object.fromEntries(Object.entries(S.fileReads).filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]));
const dupTotal = Object.values(S.dupCalls).reduce((a, b) => a + b, 0);
const out = {
  measured: {
    sessions: S.sessions, userTurns: S.turns, apiCalls: S.apiCalls,
    toolCalls: S.toolCalls, toolErrors: S.toolErrors, duplicateToolCalls: dupTotal,
    tokens: { ...S.tokens, totalInput: S.tokens.input + S.tokens.cacheWrite + S.tokens.cacheRead },
    wallClockMin: +(S.wallMs / 60000).toFixed(1),
    toolsByCount: Object.fromEntries(Object.entries(S.byTool).sort((a, b) => b[1] - a[1])),
    resultCharsByTool: Object.fromEntries(Object.entries(S.resultChars).sort((a, b) => b[1] - a[1])),
  },
  findings: {
    rereadFiles: rereads,
    duplicateCalls: Object.fromEntries(Object.entries(S.dupCalls).sort((a, b) => b[1] - a[1]).slice(0, 15)),
    outputsOver20kChars: S.bigOutputs.slice(0, 15),
  },
  notes: 'Main thread only (sidechains/subagents excluded). wallClock includes idle time between turns. Chars != tokens.',
};

if (flag('--json')) { console.log(JSON.stringify(out, null, 2)); process.exit(0); }
const M = out.measured, T = M.tokens;
console.log(`sessions ${M.sessions} | turns ${M.userTurns} | api calls ${M.apiCalls} | wall ${M.wallClockMin} min`);
console.log(`tokens  in ${T.input} | cache-write ${T.cacheWrite} | cache-read ${T.cacheRead} | out ${T.output}`);
console.log(`tools   ${M.toolCalls} calls | ${M.toolErrors} errors | ${M.duplicateToolCalls} in duplicate groups`);
console.log('by tool  ' + Object.entries(M.toolsByCount).map(([k, v]) => `${k}:${v}`).join(' '));
console.log('out chars ' + Object.entries(M.resultCharsByTool).map(([k, v]) => `${k}:${v}`).join(' '));
const show = (t, o) => { const e = Object.entries(o); if (e.length) { console.log(t); for (const [k, v] of e) console.log(`  ${v}x ${k}`); } };
show('re-read files:', rereads);
show('duplicate calls:', out.findings.duplicateCalls);
if (S.bigOutputs.length) { console.log('outputs >20k chars:'); for (const b of out.findings.outputsOver20kChars) console.log(`  ${b.tool} ${b.chars} (${b.session})`); }
console.log(out.notes);
