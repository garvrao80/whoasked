// A picture of the counts, drawn here in the browser. No code, titles or file names go in it.
const LABELS = {
  rule: ['rule of yours broken', 'rules of yours broken'],
  package: ['package added', 'packages added'], number: ['number picked', 'numbers picked'], deleted: ['thing deleted', 'things deleted'],
  test: ['test changed', 'tests changed'], check: ['check skipped', 'checks skipped'], error: ['error hidden', 'errors hidden'],
  security: ['security hole opened', 'security holes opened'], setting: ['setting needed from you', 'settings needed from you'],
  service: ['outside service used', 'outside services used'], data: ['database change', 'database changes'], git: ['git move', 'git moves'],
  extra: ['extra thrown in', 'extras thrown in'], unfinished: ['thing left unfinished', 'things left unfinished'], computer: ['change to your computer', 'changes to your computer'],
  claim: ['claim made up', 'claims made up'], removed: ['piece of your code dropped', 'pieces of your code dropped'], approach: ['approach picked', 'approaches picked'],
  behaviour: ['behaviour invented', 'behaviours invented'], leftout: ['request cut short', 'requests cut short'], assumption: ['assumption made', 'assumptions made'], design: ['design choice', 'design choices'],
};
const RANK = ['rule', 'claim', 'security', 'deleted', 'removed', 'test', 'number', 'package', 'git', 'leftout', 'behaviour', 'error', 'check', 'data', 'computer', 'unfinished', 'extra', 'approach', 'assumption', 'service', 'setting', 'design'];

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
  if (quiet) c.fillText(`${/^My/.test(agent) ? 'They' : 'It'} never mentioned ${quiet === n ? (n === 1 ? 'it' : 'any of them') : `${quiet} of them`}.`, 70, y + 2);
  // The logo, as it is at the top of the page.
  const logo = document.querySelector('.mark img');
  await logo?.decode().catch(() => { /* the name alone will do */ });
  let x = 70;
  if (logo?.naturalWidth) { c.drawImage(logo, x, H - 118, 56, 56); x += 74; }
  for (const [part, weight] of [['who', 800], ['asked', 500]]) { type(weight, 36, 'expanded'); c.fillStyle = '#fff'; c.fillText(part, x, H - 80.5); x += c.measureText(part).width; }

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
