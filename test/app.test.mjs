import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { serve } from '../src/server.mjs';
import { folder } from './helpers.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), bin = path.join(here, '../bin/whoasked.mjs');
const demo = () => ({ agent: 'claude', id: 'demo', file: path.join(here, '../src/demo/session.jsonl'), at: 1, cwd: '/home/asha/corner-shop', title: 'Demo', demo: true });
async function up(more = {}) {
  const first = more.first ?? demo(), app = await serve({ home: '/nowhere', sessions: [first], first, ...more });
  const call = async (route, body, headers = {}) => { const r = await fetch(`http://127.0.0.1:${app.port}/api/${route}`, { method: body ? 'POST' : 'GET', headers: { 'x-whoasked-key': app.token, ...headers }, body: body && JSON.stringify(body) }); return { status: r.status, data: await r.json() }; };
  return { ...app, call };
}

test('the page: only with the key, only by its own name, nothing outside its folder', async (t) => {
  const app = await up(); t.after(app.close);
  assert.equal((await app.call('state', null, { 'x-whoasked-key': 'nope' })).status, 401);
  const named = await new Promise((ok) => http.get({ port: app.port, host: '127.0.0.1', path: '/', headers: { host: 'evil.example' } }, (r) => { r.resume(); ok(r.statusCode); }));
  assert.equal(named, 403);
  for (const p of ['/../package.json', '/%2e%2e/server.mjs', '/find.mjs']) assert.equal((await fetch(`http://127.0.0.1:${app.port}${p}`)).status, 404);
  const page = await fetch(`http://127.0.0.1:${app.port}/`);
  assert.equal(page.status, 200); assert.match(page.headers.get('content-security-policy'), /default-src 'none'/);
});
test('deciding, changing your mind, and the reply that follows', async (t) => {
  const app = await up(); t.after(app.close);
  const { data } = await app.call('state'); assert.equal(data.cards.length, 12);
  const id = data.cards[0].id;
  assert.match((await app.call('verdict', { id, verdict: 'undo' })).data.reply, /Undo this:\n1\. Committed to git/);
  assert.equal((await app.call('verdict', { id, verdict: null })).data.reply, '');
  assert.equal((await app.call('verdict', { id: 'nope', verdict: 'undo' })).status, 400);
  assert.equal((await app.call('verdict', { id, verdict: 'explode' })).status, 400);
  assert.equal((await app.call('state?session=claude:other')).status, 404);
});
test('the deeper look adds slips, and a pasted reply works too', async (t) => {
  const app = await up(); t.after(app.close);
  assert.equal((await app.call('deeper', { with: 'claude' })).data.deep.status, 'running');
  let s; for (let i = 0; i < 40; i++) { s = (await app.call('state')).data; if (s.deep.status === 'done') break; await new Promise((r) => setTimeout(r, 100)); }
  assert.equal(s.deep.added, 4); assert.equal(s.deep.dropped, 0); assert.equal(s.cards.length, 16);
  assert.equal((await app.call('answer', { text: 'no idea' })).status, 422);
  const pasted = await app.call('answer', { text: '{"decisions":[{"title":"Kept logins in memory","evidence":{"step":3,"quote":"const sessions = new Map();"}}]}' });
  assert.equal(pasted.data.cards.length, 13);
});
test('what you decided is still there next time', async (t) => {
  const around = folder(); process.env.WHOASKED_HOME = path.join(around, 'mine'); t.after(() => { delete process.env.WHOASKED_HOME; });
  const first = { ...demo(), id: 'x/../../sneaky', demo: false };
  const app = await up({ first }); const { data } = await app.call('state'); await app.call('verdict', { id: data.cards[1].id, verdict: 'why' }); app.close();
  const again = await up({ first }); t.after(again.close);
  assert.equal((await again.call('state')).data.verdicts[data.cards[1].id], 'why');
  assert.deepEqual(fs.readdirSync(around), ['mine'], 'an odd id stays inside the folder');
});

const run = (args, env = {}) => promisify(execFile)(process.execPath, [bin, ...args], { env: { ...process.env, NO_COLOR: '1', ...env } }).then((r) => ({ code: 0, ...r }), (e) => ({ code: e.code, stdout: e.stdout, stderr: e.stderr }));
test('the command: text, JSON, help, mistakes, and nothing to show', async () => {
  const text = await run(['--demo', '--text']); assert.match(text.stdout, /Claude Code made 12 calls\. Who asked\?/); assert.match(text.stdout, /never mentioned 11 of them\. One goes against/);
  assert.equal(JSON.parse((await run(['--demo', '--json'])).stdout).calls.length, 12);
  assert.match((await run(['--help'])).stdout, /--demo/);
  const wrong = await run(['--nope']); assert.equal(wrong.code, 1); assert.match(wrong.stderr, /--demo/);
  const home = folder(), none = await run([], { HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: '', CODEX_HOME: '' }); assert.equal(none.code, 1); assert.match(none.stderr, /whoasked --demo/);
});
test('the command: a long answer arrives whole', async () => {
  const row = (type, content, n) => JSON.stringify({ type, timestamp: new Date(1.79e12 + n).toISOString(), cwd: '/nowhere/shop', message: { role: type, content } });
  const rows = [row('user', 'Go', 0)];
  for (let n = 1; n <= 1500; n++) rows.push(row('assistant', [{ type: 'tool_use', id: `t${n}`, name: 'Bash', input: { command: `npm i package-number-${n}` } }], n * 2), row('user', [{ type: 'tool_result', tool_use_id: `t${n}`, content: 'ok' }], n * 2 + 1));
  const home = folder({ '.claude/projects/a/long.jsonl': rows.join('\n') }), env = { ...process.env, HOME: home, USERPROFILE: home }; delete env.CLAUDE_CONFIG_DIR; delete env.CODEX_HOME;
  const { stdout } = await promisify(execFile)(process.execPath, [bin, '--json'], { env, maxBuffer: 1e8 });
  assert.ok(stdout.length > 500_000); assert.equal(JSON.parse(stdout).calls.length, 1500);
});
test('the command: picks the session for the folder you are in', async () => {
  const row = (cwd, text) => JSON.stringify({ type: 'user', timestamp: '2026-12-24T10:00:00Z', cwd, message: { role: 'user', content: text } }) + '\n' + JSON.stringify({ type: 'assistant', timestamp: '2026-12-24T10:00:01Z', cwd, message: { role: 'assistant', content: [{ type: 'tool_use', id: 'a', name: 'Bash', input: { command: 'npm i dayjs' } }] } }) + '\n' + JSON.stringify({ type: 'user', timestamp: '2026-12-24T10:00:02Z', cwd, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'a', content: 'ok' }] } });
  const work = fs.realpathSync.native(folder()), home = folder({ '.claude/projects/a/here.jsonl': row(work, 'This folder'), '.claude/projects/b/newer.jsonl': row('/elsewhere', 'Another folder') });
  fs.utimesSync(path.join(home, '.claude/projects/a/here.jsonl'), 1e9, 1e9);
  const env = { ...process.env, HOME: home, USERPROFILE: home, NO_COLOR: '1' }; delete env.CLAUDE_CONFIG_DIR; delete env.CODEX_HOME;
  const out = await promisify(execFile)(process.execPath, [bin, '--text'], { env, cwd: work }); assert.match(out.stdout, /This folder/);
  assert.match((await promisify(execFile)(process.execPath, [bin, '--text', '--session', 'new'], { env, cwd: work })).stdout, /Another folder/);
});
test('the command: opens a page and stops cleanly', { skip: process.platform === 'win32' && 'Windows has no gentle stop signal' }, async () => {
  const p = spawn(process.execPath, [bin, '--demo', '--no-open'], { env: { ...process.env, NO_COLOR: '1' } });
  const url = await new Promise((ok) => { let s = ''; p.stdout.on('data', (d) => { s += d; const m = /http:\/\/\S+/.exec(s); if (m) ok(m[0]); }); });
  assert.equal((await fetch(url)).status, 200);
  p.kill('SIGINT'); assert.equal(await new Promise((ok) => p.on('exit', ok)), 0);
});
