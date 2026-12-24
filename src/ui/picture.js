// A picture of the counts, drawn here in the browser. No code, titles or file names go in it.
const LABELS = {
  package: ['package it added', 'packages it added'], number: ['number it picked', 'numbers it picked'], deleted: ['thing it deleted', 'things it deleted'],
  test: ['test it changed', 'tests it changed'], check: ['check it skipped', 'checks it skipped'], error: ['error it hid', 'errors it hid'],
  security: ['security hole it opened', 'security holes it opened'], setting: ['setting it needs from you', 'settings it needs from you'],
  service: ['outside service it uses', 'outside services it uses'], data: ['database change', 'database changes'], git: ['git move of its own', 'git moves of its own'],
  extra: ['extra it threw in', 'extras it threw in'], unfinished: ['thing it left unfinished', 'things it left unfinished'], computer: ['change to your computer', 'changes to your computer'],
  claim: ['claim it made up', 'claims it made up'], removed: ['piece of your code it dropped', 'pieces of your code it dropped'], approach: ['approach it picked', 'approaches it picked'],
  behaviour: ['behaviour it invented', 'behaviours it invented'], leftout: ['request it cut short', 'requests it cut short'], assumption: ['assumption it made', 'assumptions it made'], design: ['design choice', 'design choices'],
};
const RANK = ['claim', 'security', 'deleted', 'removed', 'test', 'number', 'package', 'git', 'leftout', 'behaviour', 'error', 'check', 'data', 'computer', 'unfinished', 'extra', 'approach', 'assumption', 'service', 'setting', 'design'];

export function tallies(cards, max = 5) {
  const n = {};
  for (const c of cards) n[c.kind] = (n[c.kind] ?? 0) + (c.kind === 'number' || c.kind === 'package' || c.kind === 'claim' ? c.count : 1);
  return RANK.filter((k) => n[k]).slice(0, max).map((k) => [n[k], LABELS[k][n[k] === 1 ? 0 : 1]]);
}

export async function drawPicture(canvas, { agent, cards }) {
  const W = 1200, H = 675, c = canvas.getContext('2d');
  canvas.width = W; canvas.height = H;
  await Promise.all([document.fonts.load('800 64px Archivo'), document.fonts.load('500 30px Archivo')]);
  const type = (weight, size, stretch = 'normal') => { c.font = `${weight} ${size}px Archivo, system-ui, sans-serif`; if ('fontStretch' in c) c.fontStretch = stretch; };
  c.fillStyle = '#2b3990'; c.fillRect(0, 0, W, H);

  c.textBaseline = 'alphabetic';
  const n = cards.length, head = [agent, `made ${n} ${n === 1 ? 'call.' : 'calls.'}`, 'Who asked?'];
  let size = 84;
  do { size -= 1; type(800, size, 'expanded'); } while (Math.max(...head.map((l) => c.measureText(l).width)) > 548);
  let y = 214;
  c.fillStyle = '#fff';
  for (const l of head) { c.fillText(l, 68, y); y += size * 1.12; }
  const quiet = cards.filter((k) => !k.told).length;
  type(450, 30); c.fillStyle = '#ccd3f7';
  if (quiet) c.fillText(quiet === n ? 'It never mentioned any of them.' : `It never mentioned ${quiet} of them.`, 70, y + 2);
  type(800, 30, 'expanded'); c.fillStyle = '#fff'; c.fillText('whoasked', 70, H - 66);

  // The slip, with two more waiting under it.
  c.save(); c.translate(912, 334); c.rotate(-0.035);
  const w = 480, h = 500;
  for (const [d, shade] of [[18, '#bfa94c'], [9, '#ddc565'], [0, '#ffe680']]) { c.fillStyle = shade; c.fillRect(-w / 2 + d, -h / 2 + d, w, h); }
  c.fillStyle = '#2b3990'; for (let x = -w / 2 + 14; x < w / 2; x += 26) { c.beginPath(); c.arc(x, -h / 2, 6.5, 0, Math.PI * 2); c.fill(); }
  const rows = tallies(cards), left = -w / 2 + 40, right = w / 2 - 40;
  let ry = -h / 2 + 78; const gap = Math.min(66, 330 / Math.max(rows.length, 1));
  for (const [count, label] of rows) {
    c.fillStyle = '#181f5c'; type(800, 34, 'expanded'); c.textAlign = 'right'; c.fillText(String(count), left + 44, ry);
    c.textAlign = 'left'; let size = 28; do { type(550, size); size -= 1; } while (c.measureText(label).width > right - left - 66 && size > 18);
    c.fillText(label, left + 66, ry - 1);
    c.strokeStyle = 'rgba(24,31,92,.45)'; c.lineWidth = 1.6; c.setLineDash([2, 5]); c.beginPath(); c.moveTo(left, ry + 20); c.lineTo(right, ry + 20); c.stroke(); c.setLineDash([]);
    ry += gap;
  }
  c.strokeStyle = '#181f5c'; c.lineWidth = 2; c.beginPath(); c.moveTo(left, h / 2 - 52); c.lineTo(right, h / 2 - 52); c.stroke();
  c.fillStyle = '#3b4382'; type(500, 23); c.fillText('Signed', left, h / 2 - 64);
  c.restore();
}
