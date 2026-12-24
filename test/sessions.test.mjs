import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { findCalls } from '../src/find.mjs';
import { findLogs, load, overview } from '../src/sessions.mjs';
import { folder } from './helpers.mjs';

delete process.env.CLAUDE_CONFIG_DIR; delete process.env.CODEX_HOME;
const here = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => fs.readFileSync(path.join(here, f), 'utf8');
let clock = 0;
const at = () => new Date(1.79e12 + clock++ * 1000).toISOString();
const row = (type, content, more = {}) => ({ type, timestamp: at(), cwd: '/nowhere/shop', message: { role: type, content }, ...more });
const use = (id, name, input) => row('assistant', [{ type: 'tool_use', id, name, input }]);
const result = (id, content, more = {}, bad) => row('user', [{ type: 'tool_result', tool_use_id: id, content, ...(bad && { is_error: true }) }], more);
const claude = (rows, extra = {}) => { const home = folder({ '.claude/projects/-nowhere-shop/abc.jsonl': rows.map((r) => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n'), ...extra }); return load(findLogs(home)[0]); };
const brief = (s) => s.steps.map((x) => [x.kind, x.text ?? x.cmd ?? path.posix.basename(x.file)]);

test('Claude Code: the recorded demo session, start to finish', () => {
  const s = load({ agent: 'claude', id: 'demo', file: path.join(here, '../src/demo/session.jsonl'), at: 1 });
  assert.equal(s.steps.filter((x) => x.kind === 'user').length, 1);
  assert.deepEqual(s.steps.filter((x) => x.kind === 'run' && x.tests).map((x) => x.tests), ['fail', 'pass'], 'read from the output, because "| tail" hides the exit code');
  const { cards } = findCalls(s, { home: '/nowhere' });
  assert.equal(cards.length, 12); assert.equal(cards[0].title, 'Committed to git'); assert.equal(cards.filter((c) => c.told).length, 1);
});
test('Codex: a recorded session', () => {
  const home = folder({ '.codex/sessions/2026/12/24/rollout-2026-12-24T22-56-00-01a2a916-9b4f-7ac0-80da-ad12ed83ab01.jsonl': read('fixtures/codex.jsonl') });
  const [log] = findLogs(home), s = load(log);
  assert.equal(log.id, '01a2a916-9b4f-7ac0-80da-ad12ed83ab01');
  assert.deepEqual(brief(s).map(([k]) => k), ['user', 'say', 'run', 'run', 'edit', 'edit', 'edit', 'run', 'say'], 'each edit and command once');
  const t = findCalls(s, { home }).cards.map((c) => c.title);
  assert.ok(t.includes('Added zod to the project') && t.includes('Deleted users.backup.json') && t.includes('Picked 2 numbers in validate.js'), t.join(' | '));
  assert.ok(!t.some((x) => /Pushed/.test(x)), 'that push failed');
});
test('Codex: folder links are read by the rules of the computer that wrote them', () => {
  const log = (cwd, link) => { const r = (type, payload) => JSON.stringify({ timestamp: at(), type, payload }), item = (i) => r('event_msg', { type: 'item_completed', item: i }); return folder({ '.codex/sessions/2026/12/24/rollout-2026-12-24T22-56-00-01a2a916-9b4f-7ac0-80da-ad12ed83ab03.jsonl': [r('session_meta', { cwd }), item({ type: 'UserMessage', content: [{ type: 'text', text: 'Go' }] }), item({ type: 'CommandExecution', id: 'c', command: ['sh', '-c', 'rm old.sql'], cwd: link, status: 'completed' })].join('\n') }); };
  for (const [cwd, link] of [['C:\\Users\\Asha K\\shop', 'file:///C:/Users/Asha%20K/shop'], ['/home/asha k/shop', 'file:///home/asha%20k/shop'], ['\\\\server\\work\\shop', 'file://server/work/shop']]) {
    const s = load(findLogs(log(cwd, link))[0]);
    assert.equal(s.steps[1].dir, cwd);
    assert.deepEqual(findCalls(s, { home: '/nowhere' }).cards.map((c) => c.title), ['Deleted old.sql'], cwd);
  }
});
test('Codex: a compressed log', { skip: !zlib.zstdCompressSync && 'needs Node 22.15' }, () => {
  const home = folder(); const dir = path.join(home, '.codex/sessions/2026/12/24'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'rollout-2026-12-24T22-56-00-01a2a916-9b4f-7ac0-80da-ad12ed83ab01.jsonl.zst'), zlib.zstdCompressSync(read('fixtures/codex.jsonl')));
  assert.equal(load(findLogs(home)[0]).steps.length, 9); assert.equal(overview(home).sessions.length, 1);
});
test('Codex: the older format, with function calls only', () => {
  const r = (type, payload) => JSON.stringify({ timestamp: at(), type, payload });
  const home = folder({ '.codex/sessions/2025/09/01/rollout-2025-09-01T10-00-00-01a2a916-9b4f-7ac0-80da-ad12ed83ab02.jsonl': [
    r('session_meta', { cwd: '/nowhere/shop' }),
    r('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: '# AGENTS.md instructions for /nowhere/shop\n\nAlways use zod.' }] }),
    r('event_msg', { type: 'user_message', message: '# Context from my IDE setup:\n\n## My request for Codex:\nAdd a form' }),
    r('response_item', { type: 'function_call', name: 'shell', call_id: 'c1', arguments: JSON.stringify({ command: ['bash', '-lc', 'npm i zod dayjs'], workdir: '/nowhere/shop' }) }),
    r('response_item', { type: 'function_call_output', call_id: 'c1', output: JSON.stringify({ output: 'ok', metadata: { exit_code: 0 } }) }),
    r('response_item', { type: 'custom_tool_call', name: 'apply_patch', call_id: 'c2', input: '*** Begin Patch\n*** Update File: a.js\n@@\n-const a = 1;\n+const MAX_TRIES = 9;\n*** End Patch' }),
    r('event_msg', { type: 'agent_message', message: 'Done.' }),
  ].join('\n') });
  const s = load(findLogs(home)[0]);
  assert.deepEqual(brief(s), [['user', 'Add a form'], ['run', 'npm i zod dayjs'], ['edit', 'a.js'], ['say', 'Done.']]);
  assert.deepEqual(findCalls(s, { home }).cards.map((c) => c.title), ['Added dayjs to the project', 'Set MAX_TRIES to 9'], 'AGENTS.md asked for zod');
});
test('Claude Code: what the editor adds to your message is dropped, and your words are kept', () => {
  const s = claude([row('user', [{ type: 'text', text: '<ide_opened_file>The user opened a.js in the IDE.</ide_opened_file>' }, { type: 'text', text: 'Make it blue' }]), row('user', '<command-name>/clear</command-name>'), row('user', '[Request interrupted by user]'), row('user', 'summary', { isCompactSummary: true }), row('user', 'meta', { isMeta: true }), row('user', '<command-name>/fix</command-name><command-args>the footer</command-args>')]);
  assert.deepEqual(brief(s), [['user', 'Make it blue'], ['user', 'the footer']]);
});
test('Claude Code: a resumed session repeats its history, and it counts once', () => {
  const rows = [row('user', 'Make it blue'), use('t1', 'Bash', { command: 'npm i dayjs' }), result('t1', 'ok')];
  assert.equal(claude([...rows, ...rows]).steps.length, 2);
});
test('Claude Code: failed and refused changes did not happen, and what you said instead is kept', () => {
  const s = claude([row('user', 'Go'), use('t1', 'Edit', { file_path: '/nowhere/shop/a.js', old_string: 'a', new_string: 'b' }), result('t1', "The user doesn't want to proceed with this tool use. To tell you how to proceed, the user said:\nuse tabs", {}, true), use('t2', 'Write', { file_path: '/nowhere/shop/b.js', content: 'x' }), result('t2', 'Error: no such folder', {}, true)]);
  assert.deepEqual(brief(s), [['user', 'Go'], ['user', 'use tabs']]);
});
test('Claude Code: answers and approved plans count as you speaking', () => {
  const s = claude([row('user', 'Go'), use('q', 'AskUserQuestion', { questions: [{ question: 'Which store?' }] }), result('q', 'ok', { toolUseResult: { answers: { 'Which store?': 'SQLite' } } }), use('p', 'ExitPlanMode', { plan: 'Use dayjs for dates' }), result('p', 'approved'), use('b', 'Bash', { command: 'npm i dayjs' }), result('b', 'ok')]);
  assert.deepEqual(brief(s), [['user', 'Go'], ['user', 'Which store?\nSQLite'], ['say', 'Use dayjs for dates'], ['user', 'Approved the plan.'], ['run', 'npm i dayjs']]);
  assert.equal(findCalls(s, { home: '/nowhere' }).cards.length, 0, 'you approved it');
});
test('Claude Code: CLAUDE.md kept in the log counts as asking', () => {
  const s = claude([{ type: 'attachment', timestamp: at(), attachment: { type: 'instructions', files: [{ path: 'CLAUDE.md', content: 'Dates: always use dayjs, never moment.' }] } }, row('user', 'Go'), use('b', 'Bash', { command: 'npm i dayjs' }), result('b', 'ok')]);
  assert.equal(findCalls(s, { home: '/nowhere' }).cards.length, 0);
});
test('Claude Code: helper agents change files too', () => {
  const s = claude([row('user', 'Go')], { '.claude/projects/-nowhere-shop/abc/subagents/agent-1.jsonl': [row('user', 'do the thing', { isSidechain: true }), { ...use('x', 'Bash', { command: 'npm i dayjs' }), isSidechain: true }, { ...result('x', 'ok'), isSidechain: true }].map((r) => JSON.stringify(r)).join('\n') });
  assert.deepEqual(brief(s), [['user', 'Go'], ['run', 'npm i dayjs']]);
});
test('Claude Code: files written from the shell, but not files git brought in', () => {
  const diff = (f) => ({ toolUseResult: { stdout: '', bashEditDiff: { files: [{ filePath: `/nowhere/shop/${f}`, hunks: [{ oldStart: 1, newStart: 1, lines: ['-a', '+const MAX_TRIES = 5;'] }] }] } } });
  const s = claude([row('user', 'Go'), use('a', 'Bash', { command: 'sed -i s/a/b/ a.js' }), result('a', '', diff('a.js')), use('b', 'Bash', { command: 'git pull' }), result('b', '', diff('b.js')), use('c', 'Bash', { command: "cat > c.js <<'EOF'\nlet c = 1;\nEOF" }), result('c', '')]);
  assert.deepEqual(brief(s).filter(([k]) => k === 'edit'), [['edit', 'a.js'], ['edit', 'c.js']]);
});
test('a broken line or an unknown record does not stop the rest', () => {
  assert.equal(claude([row('user', 'Go'), '{"type":"user","mess', '[]', 'null', JSON.stringify({ type: 'something-new', x: 1 }), use('b', 'Bash', { command: 'npm i dayjs' }), result('b', 'ok')]).steps.length, 2);
});
test('the list: newest first, chats without work left out, big files only peeked at', () => {
  const work = [row('user', 'Fix the header'), use('b', 'Bash', { command: 'ls' }), result('b', 'x'.repeat(700_000)), { type: 'ai-title', aiTitle: 'late title' }];
  const home = folder({ '.claude/projects/p/one.jsonl': work.map((r) => JSON.stringify(r)).join('\n'), '.claude/projects/p/chat.jsonl': JSON.stringify(row('user', 'hello')), '.claude/projects/p/two.jsonl': [row('user', 'Second'), use('b', 'Edit', {})].map((r) => JSON.stringify(r)).join('\n') });
  fs.utimesSync(path.join(home, '.claude/projects/p/one.jsonl'), 1, 1);
  assert.deepEqual(overview(home).sessions.map((s) => s.title), ['Second', 'Fix the header']);
});
test('Claude Code: line breaks and pictures in a message', () => {
  const s = claude([row('user', '[Image #1] Make it blue.\\\n\\\nAnd the footer'), row('assistant', [{ type: 'text', text: 'Done.' }])]);
  assert.equal(s.steps[0].text, '[Image #1] Make it blue.\n\nAnd the footer'); assert.equal(s.title, 'Make it blue. And the footer');
});
test('the names of the test files that failed', () => {
  const red = (cmd, out) => { const s = claude([row('user', 'Go'), use('t', 'Bash', { command: cmd }), result('t', out, {}, true)]); return [s.steps[1].tests, s.steps[1].red]; };
  assert.deepEqual(red('uv run pytest', 'FAILED tests/test_cart.py::TestCart::test_total - assert 1 == 2\n1 failed, 3 passed'), ['fail', ['tests/test_cart.py']]);
  assert.deepEqual(red('npx jest', 'PASS src/login.test.ts\nFAIL src/cart.test.ts\nTests: 1 failed, 2 passed'), ['fail', ['src/cart.test.ts']]);
  assert.deepEqual(red('npx vitest run', ' ❯ src/cart.test.ts (3 tests | 1 failed)\n FAIL  src/cart.test.ts > total\nTests  1 failed | 2 passed'), ['fail', ['src/cart.test.ts']]);
  assert.deepEqual(red('npm test', '1 failing'), ['fail', undefined]);
  assert.deepEqual(red('pytest -k cart', '12 deselected, no tests ran in 0.02s'), ['unclear', undefined]);
  assert.deepEqual(red('pytest --collect-only', 'ERROR tests/test_cart.py'), [undefined, undefined], 'a list of tests is not a test run');
});
test('a test run that passes without saying so still counts as passing', () => {
  const row = (n, type, content, more = {}) => JSON.stringify({ type, timestamp: new Date(1.79e12 + n).toISOString(), cwd: '/nowhere/shop', message: { role: type, content }, ...more });
  const run = (n, command, out, bad) => [row(n, 'assistant', [{ type: 'tool_use', id: `t${n}`, name: 'Bash', input: { command } }]), row(n + 1, 'user', [{ type: 'tool_result', tool_use_id: `t${n}`, content: out, is_error: bad }])];
  const home = folder({ '.claude/projects/a/x.jsonl': [row(0, 'user', 'Go'), ...run(1, 'npm test', '1 failed', true), ...run(3, 'npm test', 'PASS: drag, snap and seek', false), ...run(5, 'make && npm test', 'make: no rule', true), ...run(7, 'npm test | tail -5', '2 failing', false)].join('\n') });
  assert.deepEqual(load(findLogs(home)[0]).steps.filter((s) => s.kind === 'run').map((s) => s.tests), ['fail', 'pass', 'unclear', 'fail']);
});
