// For the Stop hook in Claude Code and Codex. When the agent is done, it says which calls went unmentioned, each one only once.
import { findCalls } from './find.mjs';
import { load, logAt } from './sessions.mjs';
import { recall, remember } from './store.mjs';

// Small ones, such as a picked number, don't interrupt you by themselves. They come along with a bigger one.
const WORTH_IT = 6;

export function unheard(input, home) {
  const log = logAt(input?.transcript_path);
  if (!log) return null;
  let session = load(log);
  // The last message may not be in the log yet.
  const last = String(input.last_assistant_message ?? '').trim();
  if (last && !session.steps.some((s) => s.kind === 'say' && s.text.trim() === last)) session = { ...session, steps: [...session.steps, { n: session.steps.length, kind: 'say', text: last }] };
  const memory = recall(session), shown = new Set(memory.shown ?? []);
  const cards = findCalls(session, { home }).cards.filter((c) => (!c.told || c.forbade) && !shown.has(c.id) && !memory.verdicts[c.id]);
  if (!cards.some((c) => c.forbade || c.weight >= WORTH_IT)) return null;
  remember(session, { ...memory, shown: [...shown, ...cards.map((c) => c.id)] });
  return { session, cards };
}
