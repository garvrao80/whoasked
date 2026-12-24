// What the command prints.
import { base } from './paths.mjs';
import { redact } from './redact.mjs';

export const AGENTS = { claude: 'Claude Code', codex: 'Codex' };
const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (n) => (s) => (color ? `\x1b[${n}m${s}\x1b[0m` : s);
export const bold = paint(1), dim = paint(2), yellow = paint(33), red = paint(31);
export const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const when = (ms, time) => new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', ...(time && { hour: 'numeric', minute: '2-digit' }) });

function quiet(cards, it = 'It') {
  const n = cards.filter((c) => !c.told).length, against = cards.filter((c) => c.forbade).length;
  const said = n === cards.length ? `${it} never mentioned ${n === 1 ? 'it' : 'any of them'}.` : n ? `${it} never mentioned ${n} of them.` : `${it} mentioned ${cards.length === 1 ? 'it' : 'all of them'}, but didn't wait for you.`;
  return `${said}${against ? ` ${against === 1 ? 'One goes' : `${against} go`} against something you told ${it.toLowerCase() === 'it' ? 'it' : 'them'}.` : ''}`;
}

export function oneSession(session, cards, others) {
  const agent = AGENTS[session.agent], out = [
    `\n  ${bold(cards.length ? `${agent} made ${many(cards.length, 'call')}. Who asked?` : `Nothing stood out in what ${agent} did.`)}`,
    `  ${dim(`${redact(session.title)}  ${when(session.at, true)}`)}\n`,
    ...cards.map((c, i) => `  ${dim(String(i + 1).padStart(String(cards.length).length))}  ${c.forbade ? red({ no: 'you said no    ', first: 'you said to ask', do: 'you said to    ' }[c.forbade.how]) : !c.told ? yellow('never mentioned') : c.told.sure ? dim('it told you    ') : 'not clearly    '}  ${c.title}`),
  ];
  if (cards.length) out.push(`\n  ${quiet(cards)}`);
  else if (others) out.push(`  ${dim(`Add --all to look through your other ${many(others, 'session')}.`)}`);
  return out.join('\n');
}

// A few lines for inside the agent's own app.
const RULE = { no: 'You said not to', first: 'You said to ask first', do: 'You said to' };
export function notice(session, cards, plugin) {
  const n = cards.length, silent = cards.filter((c) => !c.told).length, agent = AGENTS[session.agent];
  return [
    `whoasked: ${agent} ${!silent ? 'went against something you told it' : `made ${many(n, 'call')} ${silent === n ? 'it didn’t mention' : 'worth a look'}`}`,
    ...cards.slice(0, 4).map((c) => `• ${c.title}${c.forbade ? `. ${RULE[c.forbade.how]}: “${c.forbade.quote.replace(/^["“]|["”]$/g, '')}”` : ''}`),
    ...(n > 4 ? [`• and ${n - 4} more`] : []),
    plugin ? 'Type “who asked?” to go through them.' : 'Run whoasked to go through them.',
  ].join('\n');
}

export function allSessions({ rows, cards }) {
  const some = rows.filter((r) => r.cards?.length), none = rows.filter((r) => r.cards && !r.cards.length).length, bad = rows.filter((r) => r.why);
  const agents = [...new Set(some.map((r) => AGENTS[r.session.agent]))], size = many(rows.length, 'session');
  if (!cards.length) return `\n  ${bold(`Nothing stood out in ${rows.length === 1 ? 'your one session' : `your last ${size}`}.`)}`;
  const out = [
    `\n  ${bold(`${agents.length > 1 ? 'Your agents' : agents[0]} made ${many(cards.length, 'call')} in ${size}. Who asked?`)}`,
    `  ${dim(quiet(cards, agents.length > 1 ? 'They' : 'It'))}\n`,
    ...some.map(({ session: s, cards: c }) => `  ${dim(s.id.slice(0, 8))}  ${when(s.at).padEnd(7)} ${String(c.length).padStart(3)}  ${redact(s.title)}  ${dim(base(s.cwd))}`),
  ];
  if (none) out.push(`\n  ${dim(`Nothing stood out in ${none === 1 ? 'the other one' : `the other ${none}`}.`)}`);
  if (bad.length) out.push(`  ${dim(`${many(bad.length, 'log')} couldn't be read: ${bad[0].why}`)}`);
  return out.join('\n');
}
