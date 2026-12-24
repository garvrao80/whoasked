// Small pieces both views use.
export const [key] = location.hash.slice(1).split('/');
export const link = (to) => `#${key}/${encodeURIComponent(to)}`;
export const $ = (id) => document.getElementById(id);
export const SAID = { keep: 'Kept', undo: 'Undo', why: 'Ask why' };

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const when = (at, month = 'short') => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month });
export const about = (s) => [s.folder, s.agent, when(s.at)].filter(Boolean).join(', ');
export const say = (text) => { $('status').textContent = ''; requestAnimationFrame(() => { $('status').textContent = text; }); };
export function trouble(message) { $('alert').textContent = message ?? ''; $('alert').hidden = !message; }

export const RULE = { no: 'You said not to', first: 'You said to ask first', do: 'You said to' };
// The question sits on a line of its own. Read aloud, it is one sentence after the other.
export const headline = (el, said, question = 'Who asked?') => el.replaceChildren(h('span', {}, `${said} `), h('span', {}, question));

// "It never mentioned 3 of them. One goes against something you told it."
export function quiet(cards, it = 'It') {
  const n = cards.length, silent = cards.filter((c) => !c.told).length, against = cards.filter((c) => c.forbade).length, them = it === 'It' ? 'it' : 'them';
  if (!n) return '';
  const said = silent === n ? `${it} never mentioned ${n === 1 ? 'it' : 'any of them'}.` : silent ? `${it} never mentioned ${silent} of them.` : `${it} mentioned ${n === 1 ? 'it' : 'them'}, but didn’t wait for you.`;
  return against ? `${said} ${against === 1 ? 'One goes' : `${against} go`} against something you told ${them}.` : said;
}

export async function api(path, body) {
  let res;
  try { res = await fetch(`/api/${path}`, { method: body ? 'POST' : 'GET', headers: { 'x-whoasked-key': key, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) }); }
  catch { throw new Error('This page has lost touch with whoasked. Run it again in your terminal and open the new link.'); }
  const data = await res.json().catch(() => ({ error: 'whoasked sent back something this page can’t read.' }));
  if (!res.ok) throw new Error(data.error);
  return data;
}

export async function copy(text, button, done) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const area = h('textarea', { class: 'sr' }); area.value = text; (button.closest('dialog') ?? document.body).append(area); area.select();
    const ok = document.execCommand('copy'); area.remove();
    if (!ok) { say('Your browser blocked copying. Select the text and copy it yourself.'); return; }
  }
  const label = button.querySelector('span') ?? button, was = label.dataset.was ??= label.textContent;
  label.textContent = 'Copied'; say(done);
  clearTimeout(button.back); button.back = setTimeout(() => { label.textContent = was; }, 1800);
}

// Lines to paste into CLAUDE.md or AGENTS.md.
export const rules = ({ lines }) => [h('pre', { class: 'message', tabindex: '0', 'aria-label': 'Rules' }, lines.join('\n')), h('div', { class: 'row' }, h('button', { type: 'button', class: 'button', onclick: (e) => copy(lines.join('\n'), e.currentTarget, 'Rules copied.') }, h('span', {}, lines.length === 1 ? 'Copy rule' : 'Copy rules')))];

export function savePicture(canvas) {
  canvas.toBlob((b) => { const a = h('a', { href: URL.createObjectURL(b), download: 'who-asked.png' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); say('Picture saved.'); }, 'image/png');
}
