// What you decided, kept in ~/.whoasked so it is still there next time. One small file per session, and one with the counts.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const folder = () => process.env.WHOASKED_HOME || path.join(os.homedir(), '.whoasked');
const file = (s) => path.join(folder(), `${s.agent}-${String(s.id).replace(/[^\w-]/g, '_')}.json`);

function write(to, state) {
  fs.mkdirSync(folder(), { recursive: true });
  const part = `${to}.${process.pid}.tmp`;
  fs.writeFileSync(part, JSON.stringify(state), { mode: 0o600 });
  fs.renameSync(part, to);
}

export function recall(session) {
  const empty = { verdicts: {}, deep: null };
  if (session.demo) return session.memory ??= empty;
  try { return { ...empty, ...JSON.parse(fs.readFileSync(file(session), 'utf8')) }; } catch { return empty; }
}
export function remember(session, state) {
  if (session.demo) { session.memory = state; return; }
  write(file(session), state);
}

const countsFile = () => path.join(folder(), 'counts.json');
export function recallCounts(rules) {
  try { const c = JSON.parse(fs.readFileSync(countsFile(), 'utf8')); return c.rules === rules && c.logs ? c.logs : {}; } catch { return {}; }
}
// Only saves some reading next time, so it is no loss if it can't be written.
export function rememberCounts(rules, logs) { try { write(countsFile(), { rules, logs }); } catch { /* count again next time */ } }
