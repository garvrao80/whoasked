#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { inside, same } from '../src/paths.mjs';
import { redact } from '../src/redact.mjs';
import { AGENTS, review, serve } from '../src/server.mjs';
import { load, overview } from '../src/sessions.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { version } = JSON.parse(fs.readFileSync(path.join(here, '..', 'package.json'), 'utf8'));
const HELP = `whoasked ${version}
See the decisions your coding agent made without asking you.

  whoasked                 go through your latest session in this folder
  whoasked --demo          try it on a made-up session
  whoasked --list          list your recent sessions
  whoasked --session ID    open one of them (the first few letters are enough)

  --text                   print the calls and stop, without opening the page
  --json                   the same, as JSON
  --model NAME             model for the deeper pass (default: sonnet, or Codex's own)
  --port NUMBER            use this port
  --no-open                don't open the browser
`;
const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (n) => (s) => (color ? `\x1b[${n}m${s}\x1b[0m` : s);
const bold = paint(1), dim = paint(2), yellow = paint(33), red = paint(31);
// Ending early goes through here or a plain return, never process.exit(): that cuts off output still on its way to a pipe.
class Stop extends Error {}
const stop = (message) => { throw new Stop(message); };
const when = (ms) => new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

async function main() {
  let args;
  try {
    args = parseArgs({ options: { demo: { type: 'boolean' }, list: { type: 'boolean' }, session: { type: 'string' }, text: { type: 'boolean' }, json: { type: 'boolean' }, model: { type: 'string' }, port: { type: 'string' }, 'no-open': { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' } } }).values;
  } catch (e) { stop(`${e.message}\n\n${HELP}`); }
  if (args.help) return console.log(HELP);
  if (args.version) return console.log(version);
  const port = args.port === undefined ? 0 : Number(args.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) stop(`${args.port} isn't a port number.`);

  const home = os.homedir();
  const demo = { agent: 'claude', id: 'demo', file: path.join(here, '..', 'src', 'demo', 'session.jsonl'), at: Date.parse('2026-12-24T12:00:00Z'), cwd: '/home/asha/corner-shop', title: 'Add login to my shop, and a page where customers can see their past orders.', demo: true };
  const { sessions, unread } = args.demo ? { sessions: [demo], unread: [] } : overview(home);

  if (!sessions.length) {
    stop(`I found no Claude Code or Codex sessions with any work in them on this computer.
I looked in ${path.join(process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), 'projects')} and ${path.join(process.env.CODEX_HOME || path.join(home, '.codex'), 'sessions')}.
${unread.length ? `\n${unread.length} ${unread.length === 1 ? 'log' : 'logs'} couldn't be read: ${unread[0].why}\n` : ''}
To see what this does, run: whoasked --demo`);
  }
  if (args.list) {
    for (const s of sessions) console.log(`${bold(s.id.slice(0, 8))}  ${when(s.at).padEnd(18)} ${AGENTS[s.agent].padEnd(12)} ${redact(s.title)}  ${dim(s.cwd)}`);
    return;
  }
  let first;
  if (args.session) {
    first = sessions.find((s) => s.id.startsWith(args.session));
    if (!first) stop(`No recent session starts with ${args.session}. Run whoasked --list to see them.`);
  } else {
    const cwd = process.cwd();
    first = sessions.find((s) => s.cwd && (same(s.cwd, cwd) || inside(cwd, s.cwd) || (inside(s.cwd, cwd) && !same(s.cwd, home)))) ?? sessions[0];
  }

  const session = load(first);
  if (first.demo) session.demo = true;
  const { cards } = review(session, home);
  if (args.json) return console.log(JSON.stringify({ agent: AGENTS[session.agent], session: session.id, title: redact(session.title), cwd: session.cwd, calls: cards.map(({ weight, ...c }) => c) }, null, 2));

  const n = cards.length, quiet = cards.filter((c) => !c.told).length, against = cards.filter((c) => c.forbade).length;
  console.log(`\n  ${bold(n ? `${AGENTS[session.agent]} made ${n} ${n === 1 ? 'call' : 'calls'}. Who asked?` : `Nothing stood out in what ${AGENTS[session.agent]} did.`)}`);
  console.log(`  ${dim(`${redact(session.title)}  ${when(first.at)}`)}\n`);
  for (const c of cards) console.log(`  ${c.forbade ? red('you said no    ') : !c.told ? yellow('never mentioned') : c.told.sure ? dim('it told you    ') : 'not clearly    '}  ${c.title}`);
  if (n) console.log(`\n  ${quiet === n ? 'It never mentioned any of them.' : quiet ? `It never mentioned ${quiet} of them.` : 'It mentioned all of them, but only afterwards.'}${against ? ` ${against === 1 ? 'One goes' : `${against} go`} against something you told it.` : ''}`);
  if (args.text) return;

  const page = await serve({ home, sessions, unread, first, model: args.model, port }).catch((e) => stop(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Try another, or leave out --port.` : `The page couldn't start: ${e.message}`));
  console.log(`\n  Go through them here: ${bold(page.url)}\n  ${dim('Press Ctrl+C to stop.')}\n`);
  if (!args['no-open']) {
    const [cmd, list, extra] = process.platform === 'win32' ? [process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', `"start "" "${page.url}""`], { windowsVerbatimArguments: true }] : process.platform === 'darwin' ? ['open', [page.url], {}] : ['xdg-open', [page.url], {}];
    spawn(cmd, list, { stdio: 'ignore', detached: true, windowsHide: true, ...extra }).on('error', () => { /* the link is printed above */ }).unref();
  }
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { page.close(); process.exit(0); });
}

main().catch((e) => { console.error(e instanceof Stop ? e.message : e); process.exitCode = 1; });
