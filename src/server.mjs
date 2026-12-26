// The page's own little server. Only this computer can reach it, and only with the key in the link.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { advice, FILES } from './advice.mjs';
import { ask, check, findCli, parseReply, prompt } from './deep.mjs';
import { findCalls, order } from './find.mjs';
import { base } from './paths.mjs';
import { AGENTS } from './print.mjs';
import { redact } from './redact.mjs';
import { reply } from './reply.mjs';
import { load } from './sessions.mjs';
import { recall, remember } from './store.mjs';
import { book, keyOf, tally } from './tally.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const PAGES = { '/': 'index.html', ...Object.fromEntries(['app.css', 'app.js', 'all.js', 'kit.js', 'picture.js', 'archivo.woff2', 'icon.svg', 'asleep.svg', 'signed.svg'].map((f) => [`/${f}`, f])) };

// Everything known about one session: what the log shows, what the deeper pass added, what you decided.
export function review(session, home) {
  const { cards, ctx } = findCalls(session, { home });
  const memory = recall(session);
  const extra = (memory.deep?.cards ?? []).filter((c) => !cards.some((k) => k.id === c.id));
  return { session, ctx, memory, cards: order([...cards, ...extra]) };
}

// look finds the sessions again, so one that started after the page opened turns up too.
export function serve({ home, sessions, unread = [], look, first, model, port = 0 }) {
  const token = crypto.randomBytes(18).toString('base64url');
  const jobs = new Map(), clis = {};
  let counting = null;
  const cli = (a) => (clis[a] ??= Boolean(findCli(a)));
  const find = (key) => [first, ...sessions].find((s) => keyOf(s) === key) ?? null;
  const fresh = (log) => { let at = log.at; if (!log.demo) { try { at = fs.statSync(log.file).mtimeMs; } catch { /* keep what we knew */ } } const s = load({ ...log, at }); if (log.demo) { s.demo = true; } return s; };

  // What to send back now, and what to write down for next time.
  const answer = (s, cards, verdicts) => ({ reply: reply(cards, verdicts), rules: { file: FILES[s.agent], lines: advice(cards.filter((c) => ['undo', 'why'].includes(verdicts[c.id]))) } });
  const describe = (r) => {
    const { session: s, memory } = r, job = jobs.get(keyOf(s));
    const other = s.agent === 'claude' ? 'codex' : 'claude';
    return {
      demo: Boolean(s.demo), agent: AGENTS[s.agent], key: keyOf(s), others: sessions.length > 1,
      title: redact(s.title), folder: base(s.cwd), at: s.at, steps: s.steps.length,
      resume: s.demo ? null : s.agent === 'claude' ? `claude --resume ${s.id}` : `codex resume ${s.id}`,
      cards: r.cards, verdicts: memory.verdicts, ...answer(s, r.cards, memory.verdicts),
      deep: {
        status: job?.status ?? (memory.deep ? 'done' : 'idle'), error: job?.error ?? null, since: job?.since ?? null,
        by: job?.by ?? memory.deep?.by ?? null, added: memory.deep?.cards.length ?? 0, dropped: memory.deep?.dropped ?? 0, steps: memory.deep?.steps ?? 0,
        with: s.demo ? 'claude' : cli(s.agent) ? s.agent : cli(other) ? other : null,
      },
    };
  };
  const everything = (again) => {
    if (again && look) {
      const was = JSON.stringify(sessions.map((s) => [keyOf(s), s.at]));
      ({ sessions, unread } = look());
      if (counting && was !== JSON.stringify(sessions.map((s) => [keyOf(s), s.at]))) { counting.stop(); counting = null; }
    }
    counting ??= tally(sessions, home);
    const { rows, cards, read } = book(sessions, counting.counts);
    return {
      read, total: sessions.length, cards, rules: { file: [...new Set(rows.filter((r) => r.cards?.length).map((r) => FILES[r.session.agent]))].join(' or '), lines: advice(cards.filter((c) => c.verdict !== 'keep')) },
      sessions: rows.map(({ session: s, cards: c, why }) => ({ key: keyOf(s), title: redact(s.title) || 'Untitled', folder: base(s.cwd), agent: AGENTS[s.agent], at: s.at, cards: c, why })),
      unread: unread.map((u) => ({ file: base(u.file), why: u.why })),
    };
  };
  const keep = (session, r, text, by) => {
    const { cards, dropped } = check(session, parseReply(text), r.ctx);
    const memory = recall(session);
    remember(session, { ...memory, deep: { by, cards, dropped, steps: session.steps.length } });
  };
  const deeper = (session, r, by) => {
    const key = keyOf(session);
    if (jobs.get(key)?.status === 'running') return;
    const job = { status: 'running', since: Date.now(), by: AGENTS[by], error: null };
    jobs.set(key, job);
    const run = session.demo
      ? { done: new Promise((ok) => setTimeout(() => ok(fs.readFileSync(path.join(here, 'demo', 'deep.json'), 'utf8')), 1400)), cancel() {} }
      : ask(by, prompt(session, r.cards.filter((c) => c.source === 'log').map((c) => c.title)), { model });
    job.cancel = () => { job.stopped = true; run.cancel(); jobs.delete(key); };
    run.done.then((text) => { if (!job.stopped) { keep(session, r, text, AGENTS[by]); jobs.delete(key); } })
      .catch((e) => { if (!job.stopped) Object.assign(job, { status: 'error', error: redact(e.message) }); });
  };

  const server = http.createServer(async (req, res) => {
    const send = (code, body, type = 'application/json; charset=utf-8') => res.writeHead(code, {
      'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    }).end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
    try {
      // A web page elsewhere can point its own name at this address. Only answer to ours.
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? '')) return send(403, { error: 'Not allowed.' });
      const url = new URL(req.url, 'http://127.0.0.1');
      if (req.method === 'GET' && PAGES[url.pathname]) { const f = PAGES[url.pathname]; return send(200, fs.readFileSync(path.join(here, 'ui', f)), TYPES[path.extname(f)]); }
      if (!url.pathname.startsWith('/api/')) return send(404, { error: 'Nothing here.' });
      const given = Buffer.from(String(req.headers['x-whoasked-key'] ?? '')), want = Buffer.from(token);
      if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) return send(401, { error: 'This page has lost its key. Open the link from your terminal again.' });

      let body = {};
      if (req.method === 'POST') {
        const parts = []; let size = 0;
        for await (const c of req) { size += c.length; if (size > 2e6) return send(413, { error: 'That is too long.' }); parts.push(c); }
        try { body = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); } catch { return send(400, { error: 'That request wasn’t readable.' }); }
      }
      if (req.method === 'GET' && url.pathname === '/api/sessions') return send(200, everything(url.searchParams.has('again')));
      const log = find(url.searchParams.get('session') || body.session || keyOf(first));
      if (!log) return send(404, { error: 'That session isn’t on this computer any more.' });
      const session = fresh(log), r = review(session, home);
      if (!session.demo) counting?.update(session, r.cards.filter((c) => c.source === 'log'));
      const route = `${req.method} ${url.pathname}`;

      if (route === 'GET /api/state') return send(200, describe(r));
      if (route === 'GET /api/prompt') return send(200, { prompt: prompt(session, r.cards.filter((c) => c.source === 'log').map((c) => c.title)) });
      if (route === 'POST /api/verdict') {
        if (!r.cards.some((c) => c.id === body.id) || ![null, 'keep', 'undo', 'why'].includes(body.verdict)) return send(400, { error: 'That slip isn’t in this session.' });
        const verdicts = { ...r.memory.verdicts };
        if (body.verdict) verdicts[body.id] = body.verdict; else delete verdicts[body.id];
        remember(session, { ...r.memory, verdicts });
        return send(200, { verdicts, ...answer(session, r.cards, verdicts) });
      }
      if (route === 'POST /api/deeper') { const by = session.demo ? 'claude' : AGENTS[body.with] ? body.with : session.agent; deeper(session, r, by); return send(200, describe(review(session, home))); }
      if (route === 'POST /api/stop') { jobs.get(keyOf(session))?.cancel?.(); jobs.delete(keyOf(session)); return send(200, describe(r)); }
      if (route === 'POST /api/answer') {
        try { keep(session, r, body.text, 'your other AI'); } catch (e) { return send(422, { error: e.message }); }
        jobs.delete(keyOf(session));
        return send(200, describe(review(session, home)));
      }
      return send(404, { error: 'Nothing here.' });
    } catch (e) { if (!res.headersSent) send(500, { error: `Something went wrong while reading this session: ${redact(e.message)}` }); else res.end(); }
  });
  const close = () => { for (const j of jobs.values()) j.cancel?.(); counting?.stop(); server.close(); server.closeAllConnections?.(); };
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}/#${token}`, port: server.address().port, token, close }));
  });
}
