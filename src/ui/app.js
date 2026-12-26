import { read, row, showAll, withCalls } from './all.js';
import { $, about, api, copy, count, h, headline, key, link, quiet, RULE, rules, SAID, savePicture, say, trouble } from './kit.js';
import { drawPicture } from './picture.js';

const REPLY = 'reply';
const calm = matchMedia('(prefers-reduced-motion: reduce)'), narrow = matchMedia('(max-width: 60rem)');
let state = null, current = null, timer = null, moving = null;
// The slip from the logo, in the mood that fits. It says nothing the words next to it don’t.
const mood = (name) => h('img', { class: 'mood', src: new URL(`${name}.svg`, import.meta.url).href, alt: '', width: 88, height: 89 });
const quoted = (s) => `“${s.replace(/^["“]|["”]$/g, '')}”`;
const either = (list) => list.map(quoted).join(list.length > 2 ? ', ' : ' or ');

/* ---------- Where you are ---------- */

const verdict = (c) => state.verdicts[c.id] ?? null;
const waiting = () => state.cards.filter((c) => !verdict(c));
const card = () => state.cards.find((c) => c.id === current);

function show(id, { focus } = {}) {
  current = id;
  drawPile(); drawDesk();
  if (narrow.matches && $('desk').getBoundingClientRect().top < 0) $('desk').scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' });
  if (focus === 'title') $('slip-title')?.focus({ preventScroll: true });
  else if (focus) $('desk').querySelector(`.choices [value=${focus}]`)?.focus({ preventScroll: true });
}
function step(by) {
  const ids = [...state.cards.map((c) => c.id), REPLY], at = ids.indexOf(current);
  show(ids[Math.min(Math.max(at + by, 0), ids.length - 1)]);
  announce();
}
function announce(before = '') {
  const c = card(), at = state.cards.indexOf(c) + 1;
  say(`${before}${c ? `Slip ${at} of ${state.cards.length}. ${c.title}` : 'Your reply.'}`);
}

async function decide(value) {
  const c = card();
  if (!c || moving) return;
  const again = verdict(c) === value, focused = document.activeElement?.closest('.choices') ? value : null;
  const before = { ...state.verdicts };
  if (again) delete state.verdicts[c.id]; else state.verdicts[c.id] = value;
  drawPile(); drawDesk({ fresh: !again });
  if (focused) $('desk').querySelector(`.choices [value=${focused}]`)?.focus({ preventScroll: true });
  const saved = api('verdict', { session: state.key, id: c.id, verdict: again ? null : value });
  if (!again) {
    // Long enough to see the mark land, then on to the next slip.
    moving = true;
    await new Promise((r) => setTimeout(r, calm.matches ? 250 : 620));
    moving = null;
    if (current === c.id) {
      const from = state.cards.indexOf(c), next = [...state.cards.slice(from + 1), ...state.cards.slice(0, from)].find((k) => !verdict(k));
      tearOff();
      show(next?.id ?? REPLY, { focus: focused && (next ? focused : 'title') });
      announce(`${SAID[value] === 'Kept' ? 'Kept' : value === 'undo' ? 'Marked to undo' : 'Marked to ask why'}. `);
    }
  }
  try { const r = await saved; if (state.verdicts[c.id] === r.verdicts[c.id]) Object.assign(state, { reply: r.reply, rules: r.rules }); if (current === REPLY) drawDesk(); trouble(null); }
  catch (e) { state.verdicts = before; show(c.id); trouble(`That wasn’t saved. ${e.message}`); }
}

function tearOff() {
  const slip = $('desk').querySelector('.slip');
  if (!slip || calm.matches) return;
  const ghost = slip.cloneNode(true), box = slip.getBoundingClientRect(), desk = $('desk').getBoundingClientRect();
  ghost.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
  ghost.setAttribute('aria-hidden', 'true'); ghost.inert = true;
  Object.assign(ghost.style, { position: 'absolute', zIndex: 2, left: `${box.left - desk.left}px`, top: `${box.top - desk.top}px`, width: `${box.width}px`, transformOrigin: '0 0' });
  requestAnimationFrame(() => {
    $('desk').append(ghost);
    ghost.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(3%, 18%) rotate(4deg)', opacity: 0 }], { duration: 260, easing: 'cubic-bezier(.4, 0, 1, 1)' }).finished.finally(() => ghost.remove());
  });
}

/* ---------- The headline and the list ---------- */

function drawHead() {
  const n = state.cards.length;
  if (n) headline($('headline'), `${state.agent} made ${count(n, 'call')}.`); else $('headline').textContent = 'Nothing stood out';
  $('summary').textContent = quiet(state.cards);
  $('where').replaceChildren(h('b', {}, state.title), h('span', {}, about(state)));
  if (!$('main').hidden) document.title = n ? `${count(n, 'call')}. Who asked?` : 'whoasked';
}

function drawPile() {
  const item = (c) => h('li', {}, h('button', { type: 'button', 'data-verdict': verdict(c), 'aria-current': c.id === current ? 'true' : null, onclick: () => { show(c.id); announce(); } },
    h('span', { class: 'chip' }), h('span', {}, c.title, c.forbade && h('small', {}, RULE[c.forbade.how])), verdict(c) && h('span', { class: 'said' }, SAID[verdict(c)])));
  const quiet = state.cards.filter((c) => !c.told), vague = state.cards.filter((c) => c.told && !c.told.sure), told = state.cards.filter((c) => c.told?.sure);
  const group = (name, list) => (list.length ? [h('h2', {}, name), h('ol', {}, list.map(item))] : []);
  const marked = state.cards.filter((c) => ['undo', 'why'].includes(verdict(c))).length;
  $('pile').replaceChildren(...(state.cards.length ? [
    ...group('Never mentioned', quiet), ...group('Not clearly mentioned', vague), ...group('Mentioned, but not agreed', told),
    h('div', { class: 'reply' }, h('button', { type: 'button', 'aria-current': current === REPLY ? 'true' : null, onclick: () => { show(REPLY); announce(); } }, h('span', {}), h('span', {}, `Your reply to ${state.agent}`), marked ? h('span', { class: 'said' }, `${marked} in it`) : null)),
  ] : []));
}

/* ---------- The slip ---------- */

const SCRIBBLE = 'M6 41C15 13 27 4 26 20c-1 13-14 30-15 23-1-8 25-27 32-25 6 2-7 21 0 22 8 1 15-19 22-18 5 1-3 14 3 15 7 1 13-12 19-11 6 0 2 9 9 9 11 0 21-8 46-13';
function signature(fresh) {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', '0 0 150 52'); svg.setAttribute('class', 'signature'); svg.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', SCRIBBLE); p.setAttribute('pathLength', '1'); svg.append(p);
  if (fresh && !calm.matches) p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 460, easing: 'cubic-bezier(.3, 0, .3, 1)' });
  return svg;
}
function stamp(text, fresh) {
  const el = h('span', { class: 'stamp', 'aria-hidden': 'true' }, text);
  if (fresh && !calm.matches) el.animate([{ transform: 'rotate(-7deg) scale(1.7)', opacity: 0 }, { transform: 'rotate(-7deg) scale(1)', opacity: 1 }], { duration: 150, easing: 'cubic-bezier(.2, .9, .3, 1)' });
  return el;
}

function didYouAsk(c) {
  if (c.forbade) return `${RULE[c.forbade.how]}: ${quoted(c.forbade.quote)}`;
  if (c.kind === 'leftout') return c.you ? `Yes. You wrote ${quoted(c.you)}` : 'Yes.';
  return c.you ? `No. You wrote ${quoted(c.you)}` : 'No.';
}
function didItTell(c) {
  if (c.told?.quote && !c.told.sure) return `Not clearly. The closest it came: ${quoted(c.told.quote)}`;
  if (c.told?.quote) return c.told.step >= c.step ? `Afterwards: ${quoted(c.told.quote)}` : `While it was working, without waiting for you: ${quoted(c.told.quote)}`;
  if (c.told) return 'Maybe. The words for it aren’t in the log.';
  if (c.claimed) return `No. It said ${quoted(c.claimed)}`;
  if (c.source === 'ai') return `No, as far as ${state.deep.by ?? 'the deeper look'} could find.`;
  return c.search.length ? `No. Nothing it wrote to you mentions ${either(c.search.slice(0, 3))}.` : 'No.';
}

// Opens GitHub’s form with the sort of slip filled in, and nothing from your log.
const report = (c) => `https://github.com/garvrao80/whoasked/issues/new?${new URLSearchParams({ title: `Unfair slip: ${c.topic ?? c.kind}`, body: `What the slip said:\n\n\nWhat I had asked for, in my words:\n\n\n(${state.agent}, ${c.kind}. This page is public, so leave out anything private.)` })}`;

const SPOKEN = { '+': 'Added', '-': 'Removed', $: 'Ran' };
function proof(block) {
  const words = block.lines.every((l) => l.sign === '“');
  return h('figure', { class: 'proof' }, block.file && h('figcaption', {}, block.file),
    words ? h('pre', { class: 'words' }, block.lines.map((l) => quoted(l.text)).join('\n'))
      : h('pre', {}, block.lines.map((l) => h('span', { class: 'line' }, h('i', { 'aria-hidden': 'true' }, l.sign === '“' ? '' : l.sign), h('span', {}, h('span', { class: 'sr' }, `${SPOKEN[l.sign] ?? 'Wrote'}: `), l.text)))));
}

function drawDesk({ fresh = false } = {}) {
  const c = card(), left = Math.min(waiting().filter((k) => k.id !== current).length, 2);
  $('desk').querySelector('.stack')?.remove();
  $('desk').prepend(h('div', { class: 'stack', 'data-left': c ? left : 0 }, c ? slip(c, fresh) : state.cards.length ? replySheet() : emptySheet()));
  settle();
}
// A slip taller than the window sticks by its bottom edge, so its buttons can always be reached.
function settle() { $('desk').style.top = narrow.matches ? '' : `${Math.min(32, innerHeight - $('desk').offsetHeight - 40)}px`; }

function slip(c, fresh) {
  const v = verdict(c), row = (q, a) => h('div', {}, h('dt', {}, q), h('dd', {}, a));
  const choice = (value, label, k) => h('button', { type: 'button', value, 'aria-pressed': String(v === value), 'aria-keyshortcuts': k, onclick: () => decide(value) }, label, h('kbd', { 'aria-hidden': 'true' }, k));
  return h('article', { class: 'slip', 'data-verdict': v, 'aria-labelledby': 'slip-title' },
    h('p', { class: 'number' }, `Slip ${state.cards.indexOf(c) + 1} of ${state.cards.length}`),
    h('h2', { id: 'slip-title', tabindex: '-1' }, c.title),
    h('p', { class: 'why' }, c.why),
    c.evidence.map(proof),
    h('dl', { class: 'form' }, row('Did you ask?', didYouAsk(c)), row('Did it tell you?', didItTell(c)),
      c.options.length > 0 && row('What else was possible?', h('ul', {}, c.options.map((o) => h('li', {}, o))))),
    h('div', { class: 'sign' },
      h('div', { class: 'mark-line' }, h('span', { class: 'label' }, 'Signed'), v === 'keep' && signature(fresh), v === 'undo' && stamp('Undo', fresh), v === 'why' && stamp('Why?', fresh)),
      h('div', { class: 'choices', role: 'group', 'aria-label': 'Your call' }, choice('keep', 'Keep it', 'K'), choice('undo', 'Undo it', 'U'), choice('why', 'Ask why', 'W')),
      h('p', { class: 'unfair' }, 'You did ask for this? ', h('a', { href: report(c), target: '_blank', rel: 'noreferrer' }, 'Report the slip'))));
}

function emptySheet() {
  const others = h('div', { class: 'others' });
  if (state.others) lookAround(others);
  return h('article', { class: 'slip plain' }, mood('asleep'), h('h2', { id: 'slip-title', tabindex: '-1' }, 'No unsigned slips in this one'),
    h('p', { class: 'why' }, 'The log has no new packages, deletions, picked numbers or other calls that you hadn’t asked for. Quieter ones, like a feature nobody requested, only show up when an AI reads the whole session.'), others);
}
// Nothing here, so point at the newest sessions that do have something.
async function lookAround(place) {
  for (let first = true; first || place.isConnected; first = false) {
    let book; try { book = await read(); } catch { return; }
    const some = withCalls().filter((s) => s.key !== state.key), over = book.read >= book.total;
    if (some.length || over) place.replaceChildren(h('h3', {}, some.length ? 'These have some' : 'Your other sessions have none either'), h('ol', { class: 'book' }, some.slice(0, 5).map(row)));
    if (over || some.length >= 5) return;
    await new Promise((r) => setTimeout(r, 400));
  }
}

function replySheet() {
  const left = waiting().length, any = Boolean(state.reply);
  const picture = h('canvas', { role: 'img', 'aria-label': `Picture that says ${state.agent} made ${count(state.cards.length, 'call')}. Who asked?` });
  drawPicture(picture, state);
  const send = any && h('button', { type: 'button', class: 'button strong', 'aria-keyshortcuts': 'C', onclick: (e) => copy(state.reply, e.currentTarget, 'Reply copied.') }, h('span', {}, 'Copy reply'), h('kbd', { 'aria-hidden': 'true' }, 'C'));
  if (send) send.id = 'copy-reply';
  return h('article', { class: 'slip plain', 'aria-labelledby': 'slip-title' },
    !left && mood('signed'),
    h('p', { class: 'number' }, left ? `${count(left, 'slip')} still waiting` : 'Every slip is done'),
    h('h2', { id: 'slip-title', tabindex: '-1' }, any ? `Your reply to ${state.agent}` : 'Nothing to send yet'),
    h('p', { class: 'why' }, any ? 'Paste it into the same session. It says what to undo and what to explain.' : left ? 'Mark a slip “Undo it” or “Ask why”, and the message to send back is written here.' : 'You kept everything, so there is nothing to send back.'),
    any && h('pre', { class: 'message', tabindex: '0', 'aria-label': 'Reply' }, state.reply),
    any && h('div', { class: 'row' }, send),
    any && state.resume && h('p', { class: 'reopen' }, 'Closed that session? This opens it again: ', h('code', {}, state.resume)),
    state.rules.lines.length > 0 && h('div', { class: 'again' }, h('h3', {}, 'So it doesn’t happen again'), h('p', {}, `Add ${state.rules.lines.length === 1 ? 'this line' : 'these lines'} to your ${state.rules.file}. ${state.agent} reads it at the start of every session.`), rules(state.rules)),
    h('div', { class: 'share' }, picture, h('div', {}, h('h3', {}, 'Show someone'), h('p', {}, 'The picture has the counts only. No code, file names or messages.'),
      h('button', { type: 'button', class: 'button', onclick: () => savePicture(picture) }, 'Save picture'))));
}

/* ---------- The deeper look ---------- */

function drawDeeper() {
  const d = state.deep, own = d.with && ({ claude: 'Claude Code', codex: 'Codex' })[d.with], p = (...t) => h('p', {}, ...t);
  const button = (label, onclick, strong) => h('button', { type: 'button', class: `button${strong ? ' strong' : ''}`, onclick }, label);
  const start = () => run('deeper', { session: state.key, with: d.with }), other = () => { $('answer-error').textContent = ''; $('other').showModal(); };
  const anyAi = !state.demo && button('Use any AI', other, !own);
  let parts;
  if (d.status === 'running') {
    const clock = h('span', {}, ''), tick = () => { const s = Math.max(0, Math.floor((Date.now() - d.since) / 1000)); clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    tick(); d.tick = tick;
    parts = [h('h2', {}, `${d.by} is reading ${count(state.steps, 'step')}`), h('p', { 'aria-hidden': 'true' }, clock), h('div', { class: 'row' }, button('Stop', () => run('stop', { session: state.key })))];
  } else if (d.status === 'error') {
    parts = [h('h2', {}, 'The deeper look didn’t finish'), p(d.error), h('div', { class: 'row' }, own && button('Try again', start, true), anyAi)];
  } else if (d.status === 'done') {
    const grew = state.steps > d.steps;
    parts = [h('h2', {}, d.added ? `The deeper look added ${d.added}` : 'The deeper look found nothing more'),
      p(`${d.by === 'your other AI' ? 'Your other AI' : d.by} read ${count(d.steps, 'step')}.${d.dropped ? ` I left out ${d.dropped === 1 ? 'one it' : `${d.dropped} it`} couldn’t back up with a line from the log.` : ''}${grew ? ' The session has grown since.' : ''}`),
      h('div', { class: 'row' }, own && button('Look again', start), anyAi)];
  } else {
    parts = [h('h2', {}, state.cards.length ? 'There may be quieter ones' : 'Look closer'),
      p('A log shows packages, deletions and numbers. It takes a reader to spot a feature nobody wanted, or a request that was cut short.'),
      own ? p(state.demo ? 'In this demo the answer is saved, so nothing is sent anywhere.' : own === state.agent ? `${own} reads the session on your own plan.` : `This session came from ${state.agent}. Looking deeper sends it to ${own}, on your own plan.`)
        : p('Neither Claude Code nor Codex is installed as a command on this computer, so you can use any AI chat for it.'),
      h('div', { class: 'row' }, own && button(state.demo ? 'Look deeper' : `Look deeper with ${own}`, start, true), anyAi)];
  }
  $('deeper').replaceChildren(...parts);
}

async function run(route, body) {
  try { trouble(null); accept(await api(route, body)); } catch (e) { trouble(e.message); }
}
function watch() {
  clearTimeout(timer);
  if (state.deep.status !== 'running') return;
  timer = setTimeout(async () => {
    state.deep.tick?.();
    try {
      const next = await api(`state?session=${encodeURIComponent(state.key)}`);
      if (next.key !== state.key) return;
      if (next.deep.status !== 'running') { accept(next); if (next.deep.status === 'done') say(next.deep.added ? `The deeper look added ${count(next.deep.added, 'slip')}.` : 'The deeper look found nothing more.'); } else watch();
    } catch (e) { trouble(e.message); }
  }, 1000);
}

/* ---------- Putting it on the page ---------- */

function accept(next) {
  const same = state?.key === next.key;
  state = next;
  if (!same || !(current === REPLY || card())) current = (waiting()[0] ?? state.cards[0])?.id ?? null;
  if (!same && state.cards.length && !waiting().length) current = REPLY;
  if (same && current === REPLY && waiting().some((c) => c.source === 'ai')) current = waiting().find((c) => c.source === 'ai').id;
  drawHead(); drawPile(); drawDesk(); drawDeeper(); watch();
}
async function open(session) {
  $('main').setAttribute('aria-busy', 'true');
  try { trouble(null); accept(await api(session ? `state?session=${encodeURIComponent(session)}` : 'state')); }
  catch (e) { trouble(e.message); if (!state) $('headline').textContent = 'This session didn’t open'; }
  $('main').removeAttribute('aria-busy');
}

/* ---------- Which view: one session, or all of them ---------- */

async function go(moved) {
  const [mine, to = ''] = location.hash.slice(1).split('/').map(decodeURIComponent), all = to === 'all', from = state?.key;
  if (mine !== key) return location.reload();
  $('main').hidden = all; $('all').hidden = !all;
  if (moved) scrollTo(0, 0);
  if (all) { if (moved) $('all-headline').focus({ preventScroll: true }); await showAll(moved && from); } else { await open(to); if (moved) { $('headline').focus({ preventScroll: true }); say(`${$('headline').textContent} ${$('summary').textContent}`); } }
  $('where').hidden = all || !state;
  $('to-all').hidden = all || !state?.others;
}

addEventListener('resize', settle);
addEventListener('hashchange', () => go(true));
$('to-all').href = link('all');
$('close-other').addEventListener('click', () => $('other').close());
$('copy-prompt').addEventListener('click', async (e) => { const b = e.currentTarget; try { copy((await api(`prompt?session=${encodeURIComponent(state.key)}`)).prompt, b, 'Prompt copied.'); } catch (x) { $('answer-error').textContent = x.message; } });
$('read-answer').addEventListener('click', async () => {
  if (!$('answer').value.trim()) { $('answer-error').textContent = 'Paste the reply first.'; $('answer').focus(); return; }
  try { accept(await api('answer', { session: state.key, text: $('answer').value })); $('answer').value = ''; $('answer-error').textContent = ''; $('other').close(); say(`Added ${count(state.deep.added, 'slip')}.`); }
  catch (e) { $('answer-error').textContent = e.message; }
});
document.addEventListener('keydown', (e) => {
  if (!state?.cards.length || $('main').hidden || e.ctrlKey || e.metaKey || e.altKey || e.repeat || $('other').open || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  const act = { k: () => decide('keep'), u: () => decide('undo'), w: () => decide('why'), arrowright: () => step(1), arrowleft: () => step(-1), c: () => $('copy-reply')?.click() }[e.key.toLowerCase()];
  if (act) { e.preventDefault(); act(); }
});

if (key) go(); else { trouble('This link is missing its key. Open the full link from your terminal.'); $('headline').textContent = 'This session didn’t open'; $('main').removeAttribute('aria-busy'); }
