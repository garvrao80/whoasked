#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { unheard } from '../src/hook.mjs';
import { inside, same } from '../src/paths.mjs';
import { AGENTS, allSessions, bold, dim, many, notice, oneSession } from '../src/print.mjs';
import { redact } from '../src/redact.mjs';
import { review, serve } from '../src/server.mjs';
import { load, overview } from '../src/sessions.mjs';
import { book, tally } from '../src/tally.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { version } = JSON.parse(fs.readFileSync(path.join(here, '..', 'package.json'), 'utf8'));
const HELP = `whoasked ${version}
See the decisions your coding agent made without asking you.

  whoasked                 go through your latest session in this folder
  whoasked --all           see all your sessions, and how many calls each one had
  whoasked --session ID    open one of them (the first few letters are enough)
  whoasked --demo          try it on a made-up session

  --text                   print it here and stop, without opening the page
  --json                   the same, as JSON
  --model NAME             model for the deeper pass (default: sonnet, or Codex's own)
  --port NUMBER            use this port
  --no-open                don't open the browser
`;
// Ending early goes through here or a plain return, never process.exit(): that cuts off output still on its way to a pipe.
class Stop extends Error {}
const stop = (message) => { throw new Stop(message); };
const json = (x) => console.log(JSON.stringify(x, null, 2));

async function main() {
  let args;
  try {
    args = parseArgs({ options: { demo: { type: 'boolean' }, all: { type: 'boolean' }, session: { type: 'string' }, text: { type: 'boolean' }, hook: { type: 'boolean' }, json: { type: 'boolean' }, model: { type: 'string' }, port: { type: 'string' }, 'no-open': { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' } } }).values;
  } catch (e) { stop(`${e.message}\n\n${HELP}`); }
  if (args.help) return console.log(HELP);
  if (args.version) return console.log(version);
  if (args.hook) return hook();
  const port = args.port === undefined ? 0 : Number(args.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) stop(`${args.port} isn't a port number.`);

  const home = os.homedir(), look = args.demo ? undefined : () => overview(home);
  const demo = { agent: 'claude', id: 'demo', file: path.join(here, '..', 'src', 'demo', 'session.jsonl'), at: Date.parse('2026-12-24T12:00:00Z'), cwd: '/home/asha/corner-shop', title: 'Add login to my shop, and a page where customers can see their past orders.', demo: true };
  const { sessions, unread } = look?.() ?? { sessions: [demo], unread: [] };
  if (!sessions.length) {
    stop(`I found no Claude Code or Codex sessions with any work in them on this computer.
I looked in ${path.join(process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), 'projects')} and ${path.join(process.env.CODEX_HOME || path.join(home, '.codex'), 'sessions')}.
${unread.length ? `\n${many(unread.length, 'log')} couldn't be read: ${unread[0].why}\n` : ''}
To see what this does, add --demo.`);
  }

  if (args.all && (args.text || args.json)) return everySession(sessions, home, args.json);
  const cwd = process.cwd();
  const first = args.session ? sessions.find((s) => s.id.startsWith(args.session))
    : sessions.find((s) => s.cwd && (same(s.cwd, cwd) || inside(cwd, s.cwd) || (inside(s.cwd, cwd) && !same(s.cwd, home)))) ?? sessions[0];
  if (!first) stop(`No recent session starts with ${args.session}. Add --all to see them.`);

  let hello = 'Your sessions';
  if (!args.all) {
    const session = Object.assign(load(first), first.demo && { demo: true }), { cards } = review(session, home);
    if (args.json) return json({ agent: AGENTS[session.agent], session: session.id, title: redact(session.title), cwd: session.cwd, calls: cards.map(({ weight, ...c }) => c) });
    console.log(oneSession(session, cards, sessions.length - 1));
    if (args.text) return;
    hello = cards.length ? 'Go through them here' : 'Look closer here';
  }

  const page = await serve({ home, sessions, unread, look, first, model: args.model, port }).catch((e) => stop(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Try another, or leave out --port.` : `The page couldn't start: ${e.message}`));
  const url = args.all ? `${page.url}/all` : page.url;
  console.log(`\n  ${hello}: ${bold(url)}\n  ${dim('Press Ctrl+C to stop.')}\n`);
  if (!args['no-open']) {
    const [cmd, list, extra] = process.platform === 'win32' ? [process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', `"start "" "${url}""`], { windowsVerbatimArguments: true }] : process.platform === 'darwin' ? ['open', [url], {}] : ['xdg-open', [url], {}];
    spawn(cmd, list, { stdio: 'ignore', detached: true, windowsHide: true, ...extra }).on('error', () => { /* the link is printed above */ }).unref();
  }
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { page.close(); process.exit(0); });
}

// Run by the agent's app each time it finishes. Whatever goes wrong here, it must not get in the way of the work.
async function hook() {
  try {
    let input = '';
    for await (const piece of process.stdin.setEncoding('utf8')) input += piece;
    const found = unheard(JSON.parse(input), os.homedir());
    if (found) console.log(JSON.stringify({ systemMessage: notice(found.session, found.cards, Boolean(process.env.CLAUDE_PLUGIN_ROOT)) }));
  } catch (e) { console.error(`whoasked: ${e.message}`); }
}

async function everySession(sessions, home, asJson) {
  const live = process.stderr.isTTY, counting = tally(sessions, home, (done) => { if (live) process.stderr.write(`\r  Read ${done} of ${many(sessions.length, 'session')}`); });
  await counting.done;
  if (live) process.stderr.write('\r\x1b[K');
  const all = book(sessions, counting.counts);
  if (!asJson) return console.log(allSessions(all));
  json(all.rows.map(({ session: s, cards, why }) => ({ agent: AGENTS[s.agent], session: s.id, title: redact(s.title), cwd: s.cwd, last: new Date(s.at).toISOString(), calls: cards?.length ?? null, neverMentioned: cards?.filter((c) => !c.told).length ?? null, ...(why && { unread: why }) })));
}

main().catch((e) => { console.error(e instanceof Stop ? e.message : e); process.exitCode = 1; });
