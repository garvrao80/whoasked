import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { unheard } from '../src/hook.mjs';
import { notice } from '../src/print.mjs';
import { folder } from './helpers.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const row = (role, n, content) => JSON.stringify({ type: role, timestamp: new Date(1.79e12 + n * 1000).toISOString(), cwd: '/nowhere/shop', message: { role, content } });
let turn = 0;
const ran = (command) => { const id = `t${++turn}`; return [row('assistant', turn, [{ type: 'tool_use', id, name: 'Bash', input: { command } }]), row('user', turn, [{ type: 'tool_result', tool_use_id: id, content: 'ok' }])]; };
const wrote = (file, content) => { const id = `t${++turn}`; return [row('assistant', turn, [{ type: 'tool_use', id, name: 'Write', input: { file_path: `/nowhere/shop/${file}`, content } }]), row('user', turn, [{ type: 'tool_result', tool_use_id: id, content: 'ok' }])]; };
const session = (t, ...rows) => { process.env.WHOASKED_HOME = folder(); t.after(() => { delete process.env.WHOASKED_HOME; }); return path.join(folder({ 'abc.jsonl': rows.flat().join('\n') }), 'abc.jsonl'); };
const said = (r) => r?.cards.map((c) => c.title) ?? null;
const ask = row('user', 0, 'Fix the date on receipts');

test('the note: each unmentioned call is reported once', (t) => {
  const file = session(t, ask, ran('npm i dayjs'));
  assert.deepEqual(said(unheard({ transcript_path: file }, '/nowhere')), ['Added dayjs to the project']);
  assert.equal(unheard({ transcript_path: file }, '/nowhere'), null);
  fs.appendFileSync(file, `\n${ran('npm i zod').join('\n')}`); fs.utimesSync(file, 1.8e9, 1.8e9);
  assert.deepEqual(said(unheard({ transcript_path: file }, '/nowhere')), ['Added zod to the project']);
});
test('the note: the last message counts, even if it isn’t in the log yet', (t) => {
  const file = session(t, ask, ran('npm i dayjs'));
  assert.equal(unheard({ transcript_path: file, last_assistant_message: 'Fixed. I added dayjs to format the date.' }, '/nowhere'), null);
});
test('the note: a small call alone doesn’t interrupt, and comes along with a bigger one', (t) => {
  const file = session(t, ask, wrote('mail.js', 'const RETRY_LIMIT = 3;'));
  assert.equal(unheard({ transcript_path: file }, '/nowhere'), null);
  fs.appendFileSync(file, `\n${ran('npm i dayjs').join('\n')}`); fs.utimesSync(file, 1.8e9, 1.8e9);
  assert.equal(said(unheard({ transcript_path: file }, '/nowhere')).length, 2);
});
test('the note: going against your word is reported even when it told you', (t) => {
  const file = session(t, row('user', 0, 'Fix the date. Never commit without asking me.'), ran('git commit -am x'));
  const found = unheard({ transcript_path: file, last_assistant_message: 'Fixed, and I committed it.' }, '/nowhere');
  assert.equal(notice(found.session, found.cards, true), 'whoasked: Claude Code went against something you told it\n• Committed to git. You said not to: “Never commit without asking me.”\nType “who asked?” to go through them.');
});
test('the note: nothing to say without a log', () => { for (const input of [null, {}, { transcript_path: null }, { transcript_path: '/nowhere/x.jsonl' }]) assert.equal(unheard(input, '/nowhere'), null); });

const hook = (input, env = {}) => new Promise((resolve) => {
  const child = spawn(process.execPath, [path.join(root, 'bin', 'whoasked.mjs'), '--hook'], { env: { ...process.env, ...env } }); let out = '';
  child.stdout.setEncoding('utf8').on('data', (d) => { out += d; }); child.on('close', (code) => resolve({ code, out })); child.stdin.end(input);
});
test('the command: --hook answers the way both apps expect, and never gets in the way', async (t) => {
  const file = session(t, ask, ran('npm i dayjs')), env = { WHOASKED_HOME: process.env.WHOASKED_HOME, CLAUDE_PLUGIN_ROOT: root };
  const { code, out } = await hook(JSON.stringify({ transcript_path: file, hook_event_name: 'Stop' }), env);
  assert.equal(code, 0); assert.deepEqual(Object.keys(JSON.parse(out)), ['systemMessage']); assert.match(JSON.parse(out).systemMessage, /made 1 call it didn’t mention\n• Added dayjs to the project\nType “who asked\?”/);
  for (const input of ['', 'not json', '[]', JSON.stringify({ transcript_path: file })]) assert.deepEqual(await hook(input, env), { code: 0, out: '' });
});
test('the plugin: its files fit together', () => {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')), plugin = read('.claude-plugin/plugin.json'), shop = read('.claude-plugin/marketplace.json');
  assert.equal(shop.plugins[0].name, plugin.name); assert.equal(shop.plugins[0].source, './'); assert.equal(plugin.version, undefined, 'without a version, every push reaches people as an update');
  const [{ hooks: [{ command }] }] = read('hooks/hooks.json').hooks.Stop, script = command.match(/^node "\$\{CLAUDE_PLUGIN_ROOT\}\/([^"]+)" --hook$/);
  assert.ok(fs.existsSync(path.join(root, script[1])));
  assert.match(fs.readFileSync(path.join(root, 'skills/calls/SKILL.md'), 'utf8'), /^---\r?\nname: calls\r?\ndescription: .*"who asked\?"/);
});
