// Every session at once: how many calls each one had, and the total.
import { $, about, api, count, h, headline, link, quiet, rules, savePicture, say, trouble, when } from './kit.js';
import { drawPicture, tallies } from './picture.js';

let book = null, asking = null, timer = null;
const COLOURS = [[null, 'waiting'], ['keep', 'kept'], ['undo', 'undo'], ['why', 'ask why']];

// One request at a time, however many parts of the page want to know.
export async function read(again) {
  asking ??= api(`sessions${again ? '?again' : ''}`).finally(() => { asking = null; });
  book = await asking;
  return book;
}
export const withCalls = () => book?.sessions.filter((s) => s.cards?.length) ?? [];

export function row(s) {
  const n = s.cards?.length ?? 0, left = s.cards?.filter((c) => !c.verdict).length ?? 0, against = s.cards?.filter((c) => c.forbade).length ?? 0;
  return h('li', {}, h('a', { href: link(s.key), 'data-key': s.key },
    h('span', {}, h('strong', {}, s.title), h('small', {}, about(s)), against > 0 && h('small', { class: 'against' }, against === 1 ? 'One goes against something you told it' : `${against} go against something you told it`)),
    n > 0 && h('span', { class: 'chips', 'aria-hidden': 'true' }, s.cards.slice(0, 14).map((c) => h('i', { class: 'chip', 'data-verdict': c.verdict }))),
    n > 0 && h('span', { class: 'n' }, String(n), h('span', { class: 'sr' }, ` ${n === 1 ? 'call' : 'calls'}, ${left ? `${left} waiting` : 'all done'}`))));
}

function draw() {
  const some = withCalls(), none = book.sessions.filter((s) => s.cards && !s.cards.length), reading = book.read < book.total;
  const { cards } = book, agents = [...new Set(some.map((s) => s.agent))], one = agents.length === 1, oldest = Math.min(...book.sessions.map((s) => s.at));
  if (cards.length) headline($('all-headline'), `${one ? agents[0] : 'Your agents'} made ${count(cards.length, 'call')}.`); else $('all-headline').textContent = reading ? 'Reading your sessions' : 'Nothing stood out';
  const span = `In ${count(book.total, 'session')} since ${when(oldest, 'long')}.`;
  $('all-summary').textContent = reading ? `Read ${book.read} of ${count(book.total, 'session')} so far.` : cards.length ? `${span} ${quiet(cards, one ? 'It' : 'They')}` : `${span} None of them has a package, deletion, picked number or other call you hadn’t asked for.`;
  $('all').toggleAttribute('data-reading', reading);
  document.title = cards.length ? `${count(cards.length, 'call')}. Who asked?` : 'whoasked';

  const open = $('book').querySelector('details')?.open, used = COLOURS.filter(([v]) => cards.some((c) => c.verdict === v));
  $('book').replaceChildren(h('article', { class: 'slip plain', 'aria-labelledby': 'book-title' },
    h('h2', { id: 'book-title' }, some.length ? `${count(some.length, 'session')} with calls` : reading ? 'Nothing so far' : 'No unsigned slips'),
    used.length > 1 && h('p', { class: 'legend' }, used.map(([v, name]) => h('span', {}, h('i', { class: 'chip', 'data-verdict': v }), name))),
    some.length > 0 && h('ol', { class: 'book' }, some.map(row)),
    none.length > 0 && h('details', { open: open ?? (!some.length && !reading) }, h('summary', {}, `Nothing stood out in ${some.length ? (none.length === 1 ? 'one other' : `${none.length} others`) : count(none.length, 'session')}`), h('ol', { class: 'book' }, none.map(row)))));

  const lost = [...book.unread, ...book.sessions.filter((s) => s.why)], picture = cards.length > 0 && !reading && h('canvas', { role: 'img', 'aria-label': `Picture that says ${one ? agents[0] : 'My agents'} made ${count(cards.length, 'call')}. Who asked?` });
  if (picture) drawPicture(picture, { agent: one ? agents[0] : 'My agents', cards });
  $('all-rest').replaceChildren(...[
    cards.length > 0 && h('ul', { class: 'tally' }, tallies(cards, 99).sort((a, b) => b[0] - a[0]).slice(0, 8).map(([n, what]) => h('li', {}, h('b', {}, String(n)), what))),
    book.rules.lines.length > 0 && !reading && h('div', { class: 'show' }, h('h2', {}, book.rules.lines.length === 1 ? 'A rule worth writing down' : 'Rules worth writing down'), h('p', {}, `Put ${book.rules.lines.length === 1 ? 'it' : 'them'} in your ${book.rules.file}. ${one ? `${agents[0]} reads that` : 'Your agents read those'} at the start of every session.`), rules(book.rules)),
    picture && h('div', { class: 'show' }, picture, h('h2', {}, 'Show someone'), h('p', {}, 'The picture has the counts only. No code, file names or messages.'), h('button', { type: 'button', class: 'button', onclick: () => savePicture(picture) }, 'Save picture')),
    lost.length > 0 && h('p', { class: 'unread' }, `${count(lost.length, 'log')} couldn’t be read. ${lost[0].why}`),
  ].filter(Boolean));
}

export async function showAll(from) {
  clearTimeout(timer);
  if (book) draw();
  try { await read(true); trouble(null); } catch (e) { trouble(e.message); if (!book) $('all-headline').textContent = 'Your sessions didn’t open'; return; } finally { $('all').removeAttribute('aria-busy'); }
  draw();
  if (from) $('book').querySelector(`[data-key="${CSS.escape(from)}"]`)?.focus();
  more();
}
// The counts come in while the page is open.
function more() {
  if (book.read >= book.total) return;
  timer = setTimeout(async () => {
    if ($('all').hidden) return;
    try { await read(); } catch (e) { trouble(e.message); return; }
    const held = document.activeElement?.dataset?.key;
    draw();
    if (held) $('book').querySelector(`[data-key="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
    if (book.read >= book.total) say(`${$('all-headline').textContent} ${$('all-summary').textContent}`); else more();
  }, 400);
}
