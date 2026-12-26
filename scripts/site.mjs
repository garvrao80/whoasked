// Puts the tool's own page on the website, with the made-up session in it: npm run site
// The website is the docs folder. Everything in docs/ui, and the marked part of docs/index.html, is written here.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { demo } from '../src/demo.mjs';
import { serve } from '../src/server.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), read = (f) => fs.readFileSync(path.join(root, f));
const PAGE = ['app.css', 'app.js', 'all.js', 'kit.js', 'picture.js', 'archivo.woff2', 'archivo-LICENSE.txt', 'icon.svg', 'asleep.svg', 'signed.svg'], SHARED = ['reply.mjs', 'advice.mjs'];
const PART = /(<!-- The tool’s own page[^>]*-->)[\s\S]*?(\n *<!-- End of it -->)/;

// What the server says about the session, before the deeper look and after it.
async function session() {
  const app = await serve({ home: '/nowhere', sessions: [{ ...demo }], first: { ...demo } });
  const ask = async (route, body) => (await fetch(`http://127.0.0.1:${app.port}/api/${route}`, { method: body ? 'POST' : 'GET', headers: { 'x-whoasked-key': app.token }, body: body && JSON.stringify(body) })).json();
  try {
    const before = await ask('state');
    let after = await ask('deeper', { with: 'claude' });
    while (after.deep.status === 'running') { await new Promise((r) => setTimeout(r, 100)); after = await ask('state'); }
    return { before, after };
  } finally { app.close(); }
}

export async function site() {
  const page = read('src/ui/index.html').toString().replace(/\r/g, ''), index = read('docs/index.html').toString().replace(/\r/g, '');
  const body = /<p id="alert"[\s\S]*<\/dialog>/.exec(page)[0];
  if (!PART.test(index)) throw new Error('docs/index.html has lost the two comments that mark where the page goes.');
  return new Map([
    ['index.html', index.replace(PART, (_, top, end) => `${top}\n  ${body}${end}`)],
    ['ui/session.json', `${JSON.stringify(await session())}\n`],
    ...PAGE.map((f) => [`ui/${f}`, read(`src/ui/${f}`)]), ...SHARED.map((f) => [`ui/${f}`, read(`src/${f}`)]),
  ]);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const [f, text] of await site()) { const to = path.join(root, 'docs', f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text); }
}
