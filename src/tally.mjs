// How many calls each session has, for the list of all of them. Months of logs take a while to read, so a worker does it,
// newest first. What it counted is remembered until that log changes, or whoasked itself does.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parentPort, Worker, workerData } from 'node:worker_threads';
import { findCalls } from './find.mjs';
import { load } from './sessions.mjs';
import { recall, recallCounts, rememberCounts } from './store.mjs';

export const keyOf = (s) => `${s.agent}:${s.id}`;
// Enough to count and colour a slip. The titles and the code stay in the log.
export const brief = (cards) => cards.map((c) => ({ id: c.id, kind: c.kind, topic: c.topic, count: c.count, told: c.told && { sure: c.told.sure }, forbade: Boolean(c.forbade) }));

if (workerData?.count) {
  for (const log of workerData.count) {
    let cards = null, why = null;
    try { cards = brief(findCalls(load(log), { home: workerData.home }).cards); } catch (e) { why = e.message; }
    parentPort.postMessage({ key: keyOf(log), at: log.at, cards, why });
  }
}

const rules = () => crypto.createHash('sha1').update(['find', 'house', 'words', 'sessions', 'shell', 'paths', 'tally'].map((f) => fs.readFileSync(new URL(`./${f}.mjs`, import.meta.url), 'utf8')).join('')).digest('hex').slice(0, 12);

export function tally(sessions, home, onEach = () => {}) {
  const version = rules(), known = recallCounts(version), counts = new Map(sessions.filter((s) => known[keyOf(s)]?.at === s.at).map((s) => [keyOf(s), known[keyOf(s)]]));
  let worker = null, over = false;
  const save = () => rememberCounts(version, Object.fromEntries([...new Map([...Object.entries(known), ...counts])].filter(([, c]) => c.cards).sort((a, b) => b[1].at - a[1].at).slice(0, 500)));
  const run = (queue) => new Promise((resolve) => {
    if (!queue.length || over) return resolve();
    let why = 'it is too big to read here';
    worker = new Worker(fileURLToPath(import.meta.url), { workerData: { count: queue, home } });
    worker.on('message', ({ key, ...c }) => { counts.set(key, c); onEach(counts.size); });
    worker.on('error', (e) => { why = e.message; });
    worker.on('exit', () => {
      // One log it can't get through shouldn't cost you the rest.
      const left = queue.filter((s) => !counts.has(keyOf(s)));
      if (left.length && !over) counts.set(keyOf(left[0]), { at: left[0].at, cards: null, why });
      resolve(run(left.slice(1)));
    });
  });
  return {
    counts,
    done: run(sessions.filter((s) => !counts.has(keyOf(s)))).then(save),
    update(session, cards) { counts.set(keyOf(session), { at: session.at, cards: brief(cards) }); },
    stop() { over = true; save(); worker?.terminate(); },
  };
}

// Each session with its slips and what you decided about them, and every call once. A session that was continued elsewhere has a
// copy of the old calls.
export function book(sessions, counts) {
  const all = new Map(), rows = sessions.map((s) => {
    const c = counts.get(keyOf(s)), memory = c?.cards ? recall(s) : null;
    const cards = memory && [...new Map([...c.cards, ...brief(memory.deep?.cards ?? [])].map((x) => [x.id, { ...x, verdict: memory.verdicts[x.id] ?? null }])).values()];
    for (const x of cards ?? []) if (!all.has(`${s.cwd} ${x.id}`)) all.set(`${s.cwd} ${x.id}`, x);
    return { session: s, cards, why: c?.why ?? null };
  });
  return { rows, cards: [...all.values()], read: rows.filter((r) => r.cards || r.why).length };
}
