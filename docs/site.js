// The website runs the tool's own page. There is no server here, so this answers in its place, from a saved session.
// Nothing you press is sent or kept.
import { advice } from './ui/advice.mjs';
import { reply } from './ui/reply.mjs';

const { before, after } = await (await fetch('ui/session.json')).json();
let now = before, looking = 0, verdicts = {};
const answer = () => ({ reply: reply(now.cards, verdicts), rules: { file: now.rules.file, lines: advice(now.cards.filter((c) => ['undo', 'why'].includes(verdicts[c.id]))) } });
const state = () => ({ ...now, verdicts: { ...verdicts }, ...answer() });
const ANSWERS = {
  state() { if (looking && Date.now() - looking > 1400) { now = after; looking = 0; } return state(); },
  verdict({ id, verdict }) { if (verdict) verdicts[id] = verdict; else delete verdicts[id]; return { verdicts: { ...verdicts }, ...answer() }; },
  deeper() { looking = Date.now(); now = { ...now, deep: { ...now.deep, status: 'running', since: looking, by: 'Claude Code' } }; return state(); },
  stop() { looking = 0; now = before; return state(); },
};
const real = window.fetch.bind(window);
window.fetch = async (url, init) => {
  const route = /^\/api\/(\w+)/.exec(url)?.[1];
  if (!ANSWERS[route]) return real(url, init);
  return new Response(JSON.stringify(ANSWERS[route](init?.body ? JSON.parse(init.body) : {})), { headers: { 'Content-Type': 'application/json' } });
};

// The tool keeps its key in the link, and names the tab after what it found. Here both belong to the website.
const link = location.pathname + location.search + location.hash, title = document.title;
Object.defineProperty(document, 'title', { get: () => title, set() {} });
addEventListener('hashchange', (e) => e.stopImmediatePropagation());
history.replaceState(null, '', '#demo');
await import('./ui/app.js');
history.replaceState(null, '', link);
if (location.hash) requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());

// The slip that asks you.
const $ = (id) => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion: reduce)');
$('sign').addEventListener('click', async () => {
  const line = $('permission').querySelector('.signature'), first = line.hasAttribute('hidden');
  line.removeAttribute('hidden');
  if (first && !calm.matches) line.firstElementChild.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 460, easing: 'cubic-bezier(.3, 0, .3, 1)' });
  $('face').toggleAttribute('data-signed', true);
  try { await navigator.clipboard.writeText($('command').textContent); $('signed').textContent = 'Copied. Paste it into a terminal.'; }
  catch { getSelection().selectAllChildren($('command')); $('signed').textContent = 'Your browser blocked copying. The command is selected, so copy it yourself.'; }
});

// Its eyes follow the pointer.
if (matchMedia('(hover: hover)').matches && !calm.matches) {
  addEventListener('pointermove', (e) => {
    const box = $('face').getBoundingClientRect(), x = e.clientX - box.left - box.width * .46, y = e.clientY - box.top - box.height * .58, far = Math.hypot(x, y) || 1, by = Math.min(far / 40, 1) * 7;
    $('face').querySelector('.eyes').style.transform = `translate(${(x / far * by).toFixed(1)}px, ${(y / far * by * .7).toFixed(1)}px)`;
  }, { passive: true });
}
