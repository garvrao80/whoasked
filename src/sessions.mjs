// Reads Claude Code and Codex session logs into one list of steps. Read-only: never writes to those folders.
//
// Step kinds
//   user  { text }                                    something you typed, or an answer you picked
//   say   { text }                                    something the agent wrote to you
//   edit  { file, added[], removed[], create, gone, was }  a file change that went through; was is its old length in lines
//   run   { cmd, dir, failed, tests, red }            a shell command; tests is 'pass', 'fail' or 'unclear' when it ran them, and red
//                                                     names the test files that failed
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fromFileUrl, isLockfile, resolve } from './paths.mjs';
import { heredocs, isTestRun, name, split, writesByHand } from './shell.mjs';

const json = (s) => { try { return JSON.parse(s); } catch { return null; } };
const titled = (s) => { const t = s.replace(/\[Image #\d+\]/g, ' ').replace(/\s+/g, ' ').trim(); return t.length > 80 ? `${t.slice(0, 80).replace(/\s+\S*$/, '').replace(/[\s.,;:!?]+$/, '')}…` : t.replace(/(?<=\w)\.$/, ''); };
const lines = (s) => String(s ?? '').replace(/\r\n/g, '\n').split('\n');
const list = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } };
const textOf = (c) => typeof c === 'string' ? c : Array.isArray(c) ? c.map((b) => b?.text ?? '').filter(Boolean).join('\n') : '';

const unzip = (raw, options) => {
  if (!zlib.zstdDecompressSync) throw new Error('This Codex log is compressed, and reading it needs Node 22.15 or newer.');
  return zlib.zstdDecompressSync(raw, options);
};
// Half of a long Codex log is copies of the chat, token counts and hidden reasoning. None of it says what was done, so it isn't parsed.
const NOISE = /^\{"timestamp":"[^"]*","type":"(?:(?:compacted|token_usage_record|world_state)"|\w+","payload":\{"type":"(?:reasoning|token_count|thread_settings_applied)")/;
function* records(file) {
  const raw = file.endsWith('.zst') ? unzip(fs.readFileSync(file)) : fs.readFileSync(file);
  for (let from = 0, to; from < raw.length; from = to + 1) {
    to = raw.indexOf(10, from);
    if (to < 0) to = raw.length;
    if (NOISE.test(raw.toString('latin1', from, Math.min(from + 160, to)))) continue;
    const e = json(raw.toString('utf8', from, to));
    if (e) yield e;
  }
}

// The apps put their own text in user messages, inside tags such as <ide_opened_file>. Drop it and keep what the person typed.
function typed(text) {
  const args = String(text ?? '').match(/<command-args>([\s\S]*?)<\/command-args>/)?.[1]?.trim();
  if (args) return args;
  const t = String(text ?? '')
    .replace(/<(system-reminder|ide_\w+|pasted_content\w*|environment_context|user_instructions|turn_aborted|local-command-\w+|command-\w+|bash-\w+|task-notification)\b[^>]*>[\s\S]*?<\/\1>/g, '')
    .split(/^## My request(?: for Codex)?:\s*$/m).at(-1)
    // Claude Code writes a line break in a message as a backslash and a line break.
    .replace(/\\\r?\n/g, '\n')
    .trim();
  if (/^\[Request interrupted/.test(t) || /^<[a-z]+[-_][\w-]*[\s>]/i.test(t) || /^# AGENTS\.md instructions/.test(t)) return '';
  return t;
}
const typedBlocks = (c) => (Array.isArray(c) ? c.filter((b) => b?.type === 'text' || b?.type === 'input_text').map((b) => typed(b.text)).filter(Boolean).join('\n') : typed(textOf(c)));

function diffLines(before, after) {
  const count = new Map();
  for (const l of before) count.set(l, (count.get(l) ?? 0) + 1);
  const added = [];
  for (const l of after) {
    if (count.get(l)) count.set(l, count.get(l) - 1);
    else added.push(l);
  }
  const removed = [];
  for (const l of before) if (count.get(l)) { count.set(l, count.get(l) - 1); removed.push(l); }
  return { added, removed };
}
function fromPatch(patchLines) {
  const added = [], removed = [];
  for (const l of patchLines) {
    if (/^(\+\+\+|---) /.test(l)) continue;
    if (l[0] === '+') added.push(l.slice(1));
    else if (l[0] === '-') removed.push(l.slice(1));
  }
  // A line that only moved, or only changed place in the hunk, is not a change.
  return diffLines(removed, added);
}


// What a test run came to: 'pass', 'fail' or 'unclear'. The output is read first, because a pipe such as "| tail" hides the exit code.
function testResult(cmd, output, failed) {
  const all = split(cmd).filter((w) => !/^(?:cd|set-location|pushd|popd|export|set)$/.test(name(w)));
  if (!all.some(isTestRun)) return undefined;
  const out = String(output ?? '');
  if (/\bno tests? (?:ran|found|collected)|\bno test files found|\bcollected 0 items\b/i.test(out) && !/\b[1-9]\d* (?:failed|passed)\b/.test(out)) return 'unclear';
  if (/^[ \t]*(?:# fail [1-9]|not ok \d|FAILED\b|FAIL\b)|\b[1-9]\d* (?:failed|failing|failures?)\b|\bFAILED \((?:failures|errors)=/m.test(out)) return 'fail';
  if (/^[ \t]*# fail 0\b|\b[1-9]\d* (?:passed|passing)\b|^ok\s+\S+|^OK\b|test result: ok/m.test(out)) return 'pass';
  // No verdict in the output. A failure may then belong to another command on the same line.
  return !failed ? 'pass' : all.length === 1 ? 'fail' : 'unclear';
}

// The test files that failed, by the names in the output: pytest, jest, vitest, node and rspec.
const RED = /^[ \t]*(?:FAILED|ERROR)[ \t]+([^\s:]+\.py)\b|^[ \t]*(?:FAIL|❯)[ \t]+(?:\|[^|\n]*\|[ \t]*)?([^\s:>]+\.(?:test|spec)\.[cm]?[jt]sx?)\b(?![^\n]*\bpassed\b)|^[ \t]*test at ([^\s:]+\.[cm]?[jt]s):\d|^rspec (\S+?_spec\.rb)\b/gm;
const tested = (cmd, output, failed) => {
  const tests = testResult(cmd, output, failed), red = tests === 'fail' ? [...new Set([...String(output ?? '').matchAll(RED)].map((m) => m[1] ?? m[2] ?? m[3] ?? m[4]))].slice(0, 20) : [];
  return red.length ? { tests, red } : { tests };
};

// The file changes a shell command made, where the log or the command itself shows them.
function shellEdits(cmd, dir, diff) {
  const known = (diff?.files ?? []).filter((f) => f?.filePath && !isLockfile(f.filePath) && !/[\\/]node_modules[\\/]/.test(f.filePath));
  if (known.length) {
    if (!writesByHand(cmd)) return [];
    return known.map((f) => ({ file: f.filePath, ...fromPatch((f.hunks ?? []).flatMap((h) => h.lines ?? [])), create: (f.hunks ?? [])[0]?.oldLines === 0 && (f.hunks ?? [])[0]?.oldStart === 0 })).filter((e) => e.added.length || e.removed.length);
  }
  return heredocs(cmd).map((h) => ({ file: resolve(dir || '/', h.file), added: lines(h.content), removed: [], create: true }));
}

/* ---------- Claude Code ---------- */

const claudeRoot = (home) => path.join(process.env.CLAUDE_CONFIG_DIR && home === os.homedir() ? process.env.CLAUDE_CONFIG_DIR : path.join(home, '.claude'), 'projects');

function claudeEdit(tool, i, result) {
  const file = i.file_path ?? i.notebook_path;
  if (!file) return null;
  const patch = result?.structuredPatch;
  const was = typeof result?.originalFile === 'string' ? lines(result.originalFile).length : undefined;
  if (Array.isArray(patch) && patch.length) return { file, ...fromPatch(patch.flatMap((h) => h.lines ?? [])), create: false, was };
  if (tool === 'Write') {
    const before = result?.originalFile;
    return typeof before === 'string'
      ? { file, ...diffLines(lines(before), lines(i.content)), create: false, was }
      : { file, added: lines(i.content), removed: [], create: result?.type ? result.type === 'create' : true };
  }
  const edits = Array.isArray(i.edits) ? i.edits : [i];
  const added = [], removed = [];
  for (const e of edits) {
    const d = diffLines(lines(e?.old_string ?? ''), lines(e?.new_string ?? e?.new_source ?? ''));
    added.push(...d.added); removed.push(...d.removed);
  }
  return { file, added, removed, create: !i.edits && i.old_string === '' };
}

// Every long string inside a record, wherever that version of the app keeps it.
function deepText(x) {
  if (typeof x === 'string') return x.length > 20 ? [x] : [];
  return x && typeof x === 'object' ? Object.values(x).flatMap(deepText) : [];
}

function claudeSteps(file, sub) {
  const steps = [], waiting = new Map(), done = new Set(), rules = [];
  let cwd, title;
  // A resumed session can start with a copy of the one it continues. The copy keeps the old times.
  const push = (ts, step) => {
    const key = ts && `${ts} ${step.kind} ${step.text ?? step.cmd ?? `${step.file} ${step.added.length} ${step.added[0]}`}`;
    if (key && done.has(key)) return;
    done.add(key);
    steps.push({ ts: Date.parse(ts) || 0, sub, ...step });
  };
  for (const e of records(file)) {
    if (e.isSidechain && !sub) continue;
    cwd ||= e.cwd;
    if (e.type === 'ai-title' || e.type === 'custom-title') title = e.customTitle ?? e.aiTitle ?? title;
    const c = e.message?.content;
    if (e.type === 'attachment' && /^(instructions|nested_memory|claude_md)$/.test(e.attachment?.type ?? '')) { rules.push(...deepText(e.attachment)); continue; }
    if (e.type === 'attachment' && e.attachment?.type === 'queued_command' && e.attachment.commandMode === 'prompt') {
      const t = typedBlocks(e.attachment.prompt);
      if (t && !sub) push(e.timestamp, { kind: 'user', text: t });
    } else if (e.type === 'assistant' && Array.isArray(c)) {
      for (const b of c) {
        if (b.type === 'text' && b.text?.trim() && !sub) push(e.timestamp, { kind: 'say', text: b.text });
        if (b.type !== 'tool_use') continue;
        if (b.name === 'ExitPlanMode' && b.input?.plan) push(e.timestamp, { kind: 'say', text: b.input.plan });
        waiting.set(b.id, { ...b, dir: e.cwd });
      }
    } else if (e.type === 'user') {
      const blocks = Array.isArray(c) ? c : [];
      const results = blocks.filter((b) => b.type === 'tool_result');
      for (const r of results) {
        const call = waiting.get(r.tool_use_id);
        if (!call) continue;
        waiting.delete(r.tool_use_id);
        const i = call.input ?? {}, out = textOf(r.content);
        const res = results.length === 1 && e.toolUseResult && typeof e.toolUseResult === 'object' ? e.toolUseResult : null;
        if (r.is_error) {
          const why = out.match(/the user said:\s*([\s\S]*)/i)?.[1]?.trim();
          if (why && !sub) push(e.timestamp, { kind: 'user', text: why });
          if (/^(Bash|PowerShell)$/.test(call.name) && !/doesn't want to proceed/.test(out)) push(e.timestamp, { kind: 'run', cmd: i.command ?? '', dir: call.dir, failed: true, ...tested(i.command, out, true) });
        } else if (/^(Edit|MultiEdit|Write|NotebookEdit)$/.test(call.name)) {
          const edit = claudeEdit(call.name, i, res);
          if (edit) push(e.timestamp, { kind: 'edit', ...edit });
        } else if (/^(Bash|PowerShell)$/.test(call.name)) {
          const cmd = i.command ?? '';
          push(e.timestamp, { kind: 'run', cmd, dir: call.dir, failed: false, ...tested(cmd, res?.stdout ? `${res.stdout}\n${res.stderr ?? ''}` : out, res?.hiddenRunFailure === 'tests') });
          for (const edit of shellEdits(cmd, call.dir, res?.bashEditDiff)) push(e.timestamp, { kind: 'edit', ...edit });
        } else if (call.name === 'AskUserQuestion' && !sub) {
          const qs = (i.questions ?? []).map((q) => q?.question).filter(Boolean).join('\n');
          const as = res?.answers ? Object.values(res.answers).flat().join('\n') : out;
          push(e.timestamp, { kind: 'user', text: `${qs}\n${as}` });
        } else if (call.name === 'ExitPlanMode' && !sub) {
          push(e.timestamp, { kind: 'user', text: 'Approved the plan.' });
        }
      }
      if (results.length || e.isMeta || e.isCompactSummary || sub) continue;
      if (e.origin?.kind && e.origin.kind !== 'human') continue;
      const t = typedBlocks(c);
      if (t) push(e.timestamp, { kind: 'user', text: t });
    }
  }
  return { steps, cwd, title, rules };
}

function subagentLogs(dir) {
  const out = [];
  for (const d of list(dir)) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) out.push(...subagentLogs(p));
    else if (d.name.endsWith('.jsonl')) out.push(p);
  }
  return out;
}

function readClaude(file) {
  const main = claudeSteps(file, false);
  const subs = subagentLogs(path.join(file.replace(/\.jsonl$/, ''), 'subagents'));
  for (const s of subs) { try { main.steps.push(...claudeSteps(s, true).steps); } catch { /* an unreadable helper log should not hide the session */ } }
  if (subs.length) main.steps.sort((a, b) => a.ts - b.ts);
  return main;
}

/* ---------- Codex ---------- */

const codexRoot = (home) => process.env.CODEX_HOME && home === os.homedir() ? process.env.CODEX_HOME : path.join(home, '.codex');
const CODEX_LOG = /^rollout-.*\.jsonl(\.zst)?$/;

function patchEdits(patch, dir) {
  const edits = [];
  let cur = null;
  for (const l of lines(patch)) {
    const head = l.match(/^\*\*\* (Add|Update|Delete) File: (.+)$/);
    if (head) { cur = { file: resolve(dir, head[2].trim()), body: [], create: head[1] === 'Add', gone: head[1] === 'Delete' }; edits.push(cur); }
    else if (/^\*\*\* (End|Begin) Patch/.test(l)) cur = null;
    else if (cur && !/^\*\*\* /.test(l)) cur.body.push(l);
  }
  return edits.map(({ body, ...e }) => ({ ...e, ...fromPatch(body) }));
}

function readCodex(file) {
  const all = [...records(file)], steps = [], rules = [];
  let cwd, sub = false;
  const items = new Set(all.filter((e) => e.payload?.type === 'item_completed').map((e) => e.payload.item?.id).filter(Boolean));
  const hasItems = (type) => all.some((e) => e.payload?.type === 'item_completed' && e.payload.item?.type === type);
  const itemEdits = hasItems('FileChange'), itemRuns = hasItems('CommandExecution');
  const outputs = new Map(all.filter((e) => /call_output$/.test(e.payload?.type ?? '')).map((e) => [e.payload.call_id, textOf(e.payload.output) || String(e.payload.output ?? '')]));
  const push = (e, step) => steps.push({ ts: Date.parse(e.timestamp) || 0, sub, ...step });
  const failed = (id) => {
    const o = outputs.get(id) ?? '';
    const code = json(o)?.metadata?.exit_code ?? o.match(/(?:exited with code|Exit code:?)\s*(\d+)/i)?.[1];
    return code !== undefined && Number(code) !== 0;
  };
  const ran = (e, cmd, dir, bad, output) => {
    push(e, { kind: 'run', cmd, dir, failed: bad, ...tested(cmd, output, bad) });
    if (!bad) for (const edit of shellEdits(cmd, dir)) push(e, { kind: 'edit', ...edit });
  };
  const said = new Set();
  const speak = (e, kind, text) => {
    // Codex can log one message twice, as an event and as an item.
    const key = `${kind}:${text}`;
    if (!text?.trim() || (said.has(key) && steps.slice(-6).some((s) => s.kind === kind && s.text === text))) return;
    said.add(key);
    push(e, { kind, text });
  };
  const hear = (e, text) => {
    const replies = json(text.match(/^\s*<send_user_message_question_reply[^>]*>\s*([\s\S]*?)\s*<\//)?.[1] ?? '');
    if (Array.isArray(replies)) speak(e, 'user', replies.map((r) => `${r?.question}\n${r?.answer}`).join('\n'));
    else speak(e, 'user', typed(text));
  };
  for (const e of all) {
    const p = e.payload ?? {};
    if (e.type === 'session_meta') { cwd ||= p.cwd; sub ||= Boolean(p.source?.subagent); continue; }
    if (e.type === 'turn_context') { cwd ||= p.cwd; if (typeof p.user_instructions === 'string') rules.push(p.user_instructions); continue; }
    if (e.type === 'response_item' && p.type === 'message' && p.role === 'user') { const t = textOf(p.content); if (/^\s*(?:# AGENTS\.md instructions|<user_instructions>)/.test(t)) rules.push(t); continue; }
    if (e.type === 'event_msg' && p.type === 'agent_message') speak(e, 'say', p.message);
    else if (e.type === 'event_msg' && p.type === 'user_message') hear(e, p.message ?? '');
    else if (e.type === 'event_msg' && p.type === 'item_completed') {
      const i = p.item ?? {};
      if (i.type === 'AgentMessage') speak(e, 'say', textOf(i.content));
      else if (i.type === 'UserMessage') hear(e, textOf(i.content));
      else if (i.type === 'FileChange' && (i.status ?? 'completed') === 'completed') {
        for (const [f, c] of Object.entries(i.changes ?? {})) {
          const full = resolve(cwd ?? '/', f);
          if (c?.type === 'add') push(e, { kind: 'edit', file: full, added: lines(c.content), removed: [], create: true });
          else if (c?.type === 'delete') push(e, { kind: 'edit', file: full, added: [], removed: lines(c.content), gone: true });
          else push(e, { kind: 'edit', file: full, ...fromPatch(lines(c?.unified_diff)), create: false });
        }
      } else if (i.type === 'CommandExecution') {
        const cmd = [i.command].flat().at(-1) ?? '';
        const dir = fromFileUrl(i.cwd ?? cwd);
        ran(e, cmd, dir, Boolean(i.exit_code ?? i.exitCode) || /fail|declin/.test(i.status ?? ''), i.aggregated_output ?? i.aggregatedOutput);
      }
    } else if (e.type === 'response_item' && /^(function|custom_tool|local_shell)_call$/.test(p.type ?? '') && !items.has(p.call_id)) {
      const raw = p.arguments ?? p.input ?? '';
      const a = typeof raw === 'string' ? json(raw) ?? raw : raw;
      if (p.name === 'request_user_input') {
        const answers = Object.values(json(outputs.get(p.call_id))?.answers ?? {}).flatMap((x) => x?.answers ?? []);
        if (answers.length) speak(e, 'user', `${(a?.questions ?? []).map((q) => q?.question).join('\n')}\n${answers.join('\n')}`);
        continue;
      }
      const dir = a?.workdir ?? p.action?.working_directory ?? cwd ?? '/';
      const cmd = [a?.cmd, a?.command, p.action?.command].flat().filter((x) => typeof x === 'string').at(-1) ?? '';
      const patch = [typeof a === 'string' ? a : '', a?.input, cmd].find((x) => typeof x === 'string' && x.includes('*** Begin Patch'));
      if (patch) { if (!itemEdits && !failed(p.call_id)) for (const ed of patchEdits(patch, dir)) push(e, { kind: 'edit', ...ed }); }
      else if (cmd && !itemRuns && p.name !== 'write_stdin') ran(e, cmd, dir, failed(p.call_id), outputs.get(p.call_id));
    }
  }
  return { steps, cwd: fromFileUrl(cwd), helper: sub, rules: [...new Set(rules)] };
}

/* ---------- Finding and loading ---------- */

function codexLogs(root) {
  const out = [];
  for (const d of list(root)) {
    const p = path.join(root, d.name);
    if (d.isDirectory()) out.push(...codexLogs(p));
    else if (CODEX_LOG.test(d.name)) out.push(p);
  }
  return out;
}

const codexId = (file) => path.basename(file).replace(/\.jsonl(\.zst)?$/, '').slice(-36);
// One log, by its path.
export function logAt(file) {
  try { const at = fs.statSync(file).mtimeMs; return path.basename(file).startsWith('rollout-') ? { agent: 'codex', id: codexId(file), file, at } : { agent: 'claude', id: path.basename(file, '.jsonl'), file, at }; } catch { return null; }
}
export function findLogs(home = os.homedir()) {
  const found = [];
  const root = claudeRoot(home);
  for (const p of list(root)) {
    if (!p.isDirectory()) continue;
    for (const f of list(path.join(root, p.name))) if (f.name.endsWith('.jsonl')) found.push({ agent: 'claude', id: f.name.slice(0, -6), file: path.join(root, p.name, f.name) });
  }
  const seen = new Set();
  for (const sub of ['sessions', 'archived_sessions']) {
    for (const file of codexLogs(path.join(codexRoot(home), sub)).sort()) {
      const id = codexId(file);
      if (!seen.has(id)) { seen.add(id); found.push({ agent: 'codex', id, file }); }
    }
  }
  for (const f of found) { try { f.at = fs.statSync(f.file).mtimeMs; } catch { f.at = 0; } }
  return found.sort((a, b) => b.at - a.at);
}

const cache = new Map();
export function load(log) {
  const key = `${log.file}:${log.at}`;
  if (cache.has(key)) return cache.get(key);
  const r = log.agent === 'claude' ? readClaude(log.file) : readCodex(log.file);
  const steps = r.steps.map((s, n) => ({ n, ...s }));
  const first = steps.find((s) => s.kind === 'user')?.text ?? '';
  const session = { ...log, cwd: r.cwd ?? '', helper: Boolean(r.helper), rules: r.rules ?? [], title: titled(r.title || first), steps };
  cache.set(key, session);
  if (cache.size > 4) cache.delete(cache.keys().next().value);
  return session;
}

/* ---------- A quick list ---------- */

const HEAD = 512 * 1024;
const WORK = /"name":\s*"(?:Edit|MultiEdit|Write|NotebookEdit|Bash|PowerShell|apply_patch|exec_command|shell|shell_command)"|"type":\s*"(?:FileChange|CommandExecution)"/;

// Title, folder and whether any work happened, from the start of the file. Logs can be huge.
function peek(log) {
  const packed = log.file.endsWith('.zst'), buf = Buffer.alloc(packed ? HEAD / 2 : HEAD), fd = fs.openSync(log.file, 'r');
  let n;
  try { n = fs.readSync(fd, buf, 0, buf.length, 0); } finally { fs.closeSync(fd); }
  const whole = n < buf.length, raw = buf.subarray(0, n);
  let text = (packed ? unzip(raw, { finishFlush: zlib.constants.ZSTD_e_flush }) : raw).toString('utf8');
  if (!whole) text = text.slice(0, text.lastIndexOf('\n'));
  let cwd = '', title = '', first = '', helper = false;
  for (const l of text.split('\n')) {
    const e = l && json(l);
    if (!e) continue;
    const p = e.payload ?? {};
    cwd ||= e.cwd ?? (/^(session_meta|turn_context)$/.test(e.type) ? p.cwd : '') ?? '';
    if (e.type === 'session_meta' && p.source?.subagent) helper = true;
    if (e.type === 'ai-title' || e.type === 'custom-title') title = e.customTitle ?? e.aiTitle ?? title;
    if (first) continue;
    if (e.type === 'user' && !e.isMeta && !e.isSidechain && !e.toolUseResult) first = typedBlocks(e.message?.content);
    else if (e.type === 'event_msg' && p.type === 'user_message') first = typed(p.message);
    else if (e.type === 'event_msg' && p.item?.type === 'UserMessage') first = typed(textOf(p.item.content));
  }
  return { ...log, cwd: fromFileUrl(cwd), helper, title: titled(title || first), worth: !helper && Boolean(first) && (!whole || WORK.test(text)) };
}

export function overview(home = os.homedir(), { limit = 100, scan = 1000 } = {}) {
  const sessions = [], unread = [];
  for (const log of findLogs(home).slice(0, scan)) {
    if (sessions.length >= limit) break;
    try { const p = peek(log); if (p.worth) sessions.push(p); } catch (err) { unread.push({ file: log.file, why: err.message }); }
  }
  return { sessions, unread };
}
