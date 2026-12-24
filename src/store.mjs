// What you decided, kept in ~/.whoasked so it is still there next time. One small file per session.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const folder = () => process.env.WHOASKED_HOME || path.join(os.homedir(), '.whoasked');
const file = (s) => path.join(folder(), `${s.agent}-${String(s.id).replace(/[^\w-]/g, '_')}.json`);

export function recall(session) {
  const empty = { verdicts: {}, deep: null };
  if (session.demo) return session.memory ??= empty;
  try { return { ...empty, ...JSON.parse(fs.readFileSync(file(session), 'utf8')) }; } catch { return empty; }
}
export function remember(session, state) {
  if (session.demo) { session.memory = state; return; }
  fs.mkdirSync(folder(), { recursive: true });
  const to = file(session), part = `${to}.${process.pid}.tmp`;
  fs.writeFileSync(part, JSON.stringify(state), { mode: 0o600 });
  fs.renameSync(part, to);
}
