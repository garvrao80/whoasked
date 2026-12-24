import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findCalls } from '../src/find.mjs';

const lines = (s) => (Array.isArray(s) ? s : String(s).split('\n'));
export const you = (text) => ({ kind: 'user', text });
export const says = (text) => ({ kind: 'say', text });
export const ran = (cmd, more = {}) => ({ kind: 'run', cmd, failed: false, ...more });
export const wrote = (file, added, more = {}) => ({ kind: 'edit', file, added: lines(added), removed: [], create: true, ...more });
export const edited = (file, removed, added, more = {}) => ({ kind: 'edit', file, added: added ? lines(added) : [], removed: removed ? lines(removed) : [], create: false, ...more });

export function session(steps, { cwd = '/nowhere/shop', rules = [] } = {}) {
  const sep = /^[A-Za-z]:/.test(cwd) ? '\\' : '/';
  return { agent: 'claude', id: 'test', cwd, rules, title: 'test', steps: steps.map((s, n) => ({ n, ts: n, sub: false, ...s, ...(s.file && !/^(\/|[A-Za-z]:|~)/.test(s.file) && { file: `${cwd}${sep}${s.file}` }) })) };
}
export const calls = (steps, options) => findCalls(session(steps, options), { home: options?.home ?? '/nowhere' }).cards;
export const titles = (steps, options) => calls(steps, options).map((c) => c.title);

export function folder(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'whoasked-test-'));
  for (const [f, text] of Object.entries(files)) { const to = path.join(dir, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text); }
  return dir;
}
