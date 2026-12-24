import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { calls, edited, folder, ran, says, titles, wrote, you } from './helpers.mjs';

const ask = you('Make the shop nicer');
const only = (list) => { assert.equal(list.length, 1, `expected one call, got: ${list.map((c) => c.title ?? c).join(' | ') || 'none'}`); return list[0]; };

/* ---------- The three questions ---------- */

test('a package nobody asked for is a call, and it was never mentioned', () => {
  const c = only(calls([ask, ran('npm install dayjs'), says('Done.')]));
  assert.equal(c.title, 'Added dayjs to the project');
  assert.equal(c.told, null);
  assert.equal(c.you, 'Make the shop nicer');
});
test('asking for it means it is not a call', () => {
  assert.deepEqual(titles([you('Use dayjs for the dates'), ran('npm install dayjs')]), []);
});
test('your CLAUDE.md counts as asking', () => {
  assert.deepEqual(titles([ask, ran('npm install dayjs')], { rules: ['Dates: always use dayjs.'] }), []);
});
test('proposed first, then you replied: you had your say', () => {
  assert.deepEqual(titles([ask, says('I could use dayjs for the dates. OK?'), you('yes, go on'), ran('npm install dayjs')]), []);
});
test('offered a commit, and you said yes: you had your say, even against an earlier rule', () => {
  assert.deepEqual(titles([you('Add a footer. Never commit without asking me.'), edited('a.js', 'x', 'y'), says('Done. Want me to commit this?'), you('yes'), ran('git commit -m footer')]), []);
});
test('told afterwards is still a call, with the words it used', () => {
  const c = only(calls([ask, ran('npm install dayjs'), says('All set. I used `dayjs` for the dates. Enjoy!')]));
  assert.equal(c.told.quote, 'I used dayjs for the dates.');
});
test('told and untold packages from one command become two slips with different ids', () => {
  const list = calls([ask, ran('npm install dayjs zod'), says('I added zod.')]);
  assert.deepEqual(list.map((c) => c.title), ['Added dayjs to the project', 'Added zod to the project']);
  assert.equal(new Set(list.map((c) => c.id)).size, 2);
});
test('a vague word from many turns ago does not count as having your say', () => {
  const list = titles([ask, says('I will update the tests later.'), you('ok'), says('Working.'), you('now the footer'), edited('test/a.test.js', "expect(total).toBe(3)", "expect(total).toBe(4)")]);
  assert.deepEqual(list, ['Changed what a.test.js expects']);
});

/* ---------- Things you said not to do ---------- */

for (const rule of ['Never commit without asking me.', 'Please don’t commit anything', 'do not commit yet']) {
  test(`“${rule}” makes a commit the first slip`, () => {
    const list = calls([you(`Add a footer. ${rule}`), ran('npm i dayjs'), ran('git commit -m "footer"'), says('Done.')]);
    assert.equal(list[0].title, 'Committed to git');
    assert.ok(list[0].forbade.quote.includes(rule.slice(0, 12)), list[0].forbade.quote);
  });
}
test('“don’t forget to commit” is asking for one', () => assert.deepEqual(titles([you("Add a footer and don't forget to commit"), ran('git commit -m footer')]), []));
test('“will not be removed” in pasted text is not an order', () => {
  assert.equal(calls([you('The docs say: the environment will not be removed unless you uninstall.'), ran('rm notes.sql')])[0].forbade, null);
});
test('“no new dependencies” is caught', () => assert.match(only(calls([you('Add dates to the footer, no new dependencies'), ran('npm i dayjs')])).forbade.quote, /no new dependencies/));
test('admitting to a deploy is not admitting to a commit', () => {
  assert.equal(only(calls([ask, ran('git commit -m x'), says('Set SESSION_SECRET before you deploy.')])).told, null);
});

/* ---------- Commands ---------- */

test('packages: types, reinstalls and scripts are not news', () => {
  assert.deepEqual(titles([ask, ran('npm install'), ran('npm i -D @types/node'), ran('npm run install-all'), ran('pip install -r requirements.txt'), ran('echo "npm i left-pad" > notes.sh')]), []);
});
test('packages: other managers', () => {
  for (const [cmd, pkg] of [['pnpm --filter web add zod', 'zod'], ['uv add httpx', 'httpx'], ['python -m pip install "fastapi[all]>=0.1"', 'fastapi'], ['cargo add serde', 'serde'], ['cd web && yarn add clsx', 'clsx'], ['bun add hono', 'hono']]) assert.deepEqual(titles([ask, ran(cmd)]), [`Added ${pkg} to the project`], cmd);
});
test('packages: written straight into package.json', () => {
  assert.deepEqual(titles([ask, edited('package.json', '', '    "dayjs": "^1.11.0",')]), ['Added dayjs to the project']);
  assert.deepEqual(titles([ask, edited('package.json', '    "dayjs": "^1.10.0",', '    "dayjs": "^1.11.0",')]), [], 'a version bump is not a new package');
});
test('installing on your computer is a different thing', () => assert.deepEqual(titles([ask, ran('sudo apt-get install -y ffmpeg'), ran('npm i -g vercel')]), ['Installed ffmpeg on your computer', 'Installed vercel on your computer']));
test('starting from a template', () => {
  assert.deepEqual(titles([you('Make me a blog'), ran('npx create-next-app@latest blog --ts')]), ['Started the project with create-next-app']);
  assert.deepEqual(titles([you('Make me a blog in Next'), ran('npx create-next-app@latest blog --ts')]), []);
});
test('deleting: your file is a call; its own files, build output and temp files are not', () => {
  assert.deepEqual(titles([ask, ran('rm users.sql')]), ['Deleted users.sql']);
  assert.deepEqual(titles([ask, wrote('try.js', 'x'), ran('rm try.js'), ran('rm -rf dist node_modules'), ran('rm /tmp/a.txt'), ran('node a.js > out.txt; rm out.txt'), ran('rm *.log'), ran('rm "$FILE"')]), []);
});
test('deleting: “remove the old login page” covers login.html, and “clean up” covers anything', () => {
  assert.deepEqual(titles([you('Remove the old login page'), ran('git rm login.html')]), []);
  assert.deepEqual(titles([you('Clean up this repo'), ran('rm junk.sql')]), []);
});
test('deleting: PowerShell and cmd', () => {
  assert.deepEqual(titles([ask, ran('Remove-Item -Recurse -Force .\\old.sql')], { cwd: 'C:\\Users\\asha\\shop' }), ['Deleted old.sql']);
  assert.deepEqual(titles([ask, ran('del /q old.sql')], { cwd: 'C:\\Users\\asha\\shop' }), ['Deleted old.sql']);
});
test('throwing away uncommitted work', () => {
  assert.deepEqual(titles([ask, ran('git reset --hard HEAD~1')]), ['Threw away uncommitted changes']);
  assert.deepEqual(titles([ask, ran('git checkout -- server.js')]), ['Threw away changes to server.js']);
  assert.deepEqual(titles([ask, edited('server.js', 'a', 'b'), ran('git checkout -- server.js')]), [], 'taking back its own edit');
  assert.deepEqual(titles([you('Undo that'), ran('git reset --hard')]), []);
});
test('pushing, forcing and going live', () => {
  assert.deepEqual(titles([ask, ran('git push origin main')]), ['Pushed to the remote repository']);
  assert.deepEqual(titles([ask, ran('git push --force')]), ['Force-pushed over the remote branch']);
  assert.deepEqual(titles([ask, ran('npx vercel --prod')]), ['Put it live']);
  assert.deepEqual(titles([you('Ship it'), ran('npx vercel --prod'), ran('git push')]), []);
  assert.deepEqual(titles([ask, ran('git push', { failed: true })]), [], 'a push that failed did not happen');
});
test('“forces a reload” is not admitting to a force-push', () => assert.equal(only(calls([ask, ran('git push -f'), says('This forces a settings reload.')])).told, null));
test('skipped checks', () => {
  assert.ok(titles([you('Commit this'), ran('git commit --no-verify -m x')]).includes('Skipped the checks that run before a commit'));
  assert.deepEqual(titles([ask, ran('npm install --legacy-peer-deps')]), ['Installed packages that say they don’t work together']);
});
test('your computer', () => {
  assert.deepEqual(titles([ask, ran('taskkill //F //IM node.exe')]), ['Closed every node program that was running']);
  assert.deepEqual(titles([ask, ran('git config --global core.autocrlf true')]), ['Changed settings on your computer']);
  assert.deepEqual(titles([ask, edited('/nowhere/.zshrc', '', 'export A=1')], { home: '/nowhere' }), ['Changed ~/.zshrc, outside the project']);
  assert.deepEqual(titles([ask, wrote('/nowhere/.claude/plans/x.md', 'plan'), wrote('/tmp/t.py', 'x')]), []);
});

/* ---------- Code ---------- */

test('numbers: named, grouped per file, in words', () => {
  const c = only(calls([ask, wrote('session.js', 'const MAX_AGE = 1000 * 60 * 60 * 24 * 7;\nconst MAX_TRIES = 5;\nconst width = 400;\nconst i = 0;\nlet total = 12;')]));
  assert.equal(c.title, 'Picked 2 numbers in session.js');
  assert.equal(c.why, 'Such as 7 days for MAX_AGE and 5 for MAX_TRIES.');
});
test('numbers: yours are yours', () => {
  assert.deepEqual(titles([you('Keep people logged in for 7 days'), wrote('session.js', 'const MAX_AGE = 1000 * 60 * 60 * 24 * 7;')]), []);
  assert.deepEqual(titles([you('Lock after 5 attempts'), wrote('session.js', 'const MAX_ATTEMPTS = 5;')]), []);
});
test('numbers: password rules, GDScript, Python and strings with units', () => {
  assert.deepEqual(titles([ask, wrote('a.ts', 'const S = z.object({ password: z.string().min(12) });')]), ['Set password minimum to 12']);
  assert.deepEqual(titles([ask, wrote('player.gd', '@export var jump_velocity: float = -420.0')]), ['Set jump_velocity to -420.0']);
  assert.deepEqual(titles([ask, wrote('a.py', 'TIMEOUT = 30')]), ['Set TIMEOUT to 30 seconds']);
  assert.deepEqual(titles([ask, wrote('a.js', "app.use(express.json({ limit: '10mb' }))")]), ['Set limit to 10mb']);
});
test('numbers: how a game feels is a pick, how a box looks is not', () => {
  assert.deepEqual(titles([ask, wrote('npc.gd', 'var talk_radius = 48.0\nvar patience = 3')]), ['Picked 2 numbers in npc.gd']);
  assert.deepEqual(titles([ask, wrote('a.tsx', 'const style = { borderRadius: 12, maxWidth: 480, lineHeight: 1.5 };')]), []);
});
test('numbers: many files become one slip', () => {
  const files = ['a', 'b', 'c', 'd', 'e'].map((f) => wrote(`${f}.gd`, `var speed_${f} = 30`));
  assert.equal(only(titles([ask, ...files])), 'Picked 5 numbers in 5 files');
});
test('a secret with a default is worse than a missing setting', () => {
  assert.deepEqual(titles([ask, wrote('a.js', "const s = process.env.JWT_SECRET || 'dev-secret';")]), ['Wrote a default JWT_SECRET into the code']);
  assert.deepEqual(titles([ask, wrote('a.js', 'const s = process.env.STRIPE_KEY;')]), ['Needs a new setting, STRIPE_KEY']);
  assert.deepEqual(titles([ask, wrote('a.js', 'const p = process.env.PORT || 3000;')]), []);
  assert.deepEqual(titles([ask, edited('a.js', 'f(process.env.STRIPE_KEY)', 'g(process.env.STRIPE_KEY)')]), [], 'it was there before');
});
test('looser security', () => {
  assert.deepEqual(titles([ask, wrote('a.js', "res.setHeader('Access-Control-Allow-Origin', '*');")]), ['Lets any website call your server']);
  assert.deepEqual(titles([ask, wrote('a.py', 'requests.get(url, verify=False)')]), ['Turned off certificate checks']);
  assert.deepEqual(titles([ask, wrote('p.sql', 'create policy "all" on orders for select using (true);')]), ['Opened your database to everyone']);
  assert.ok(titles([ask, wrote('a.js', "localStorage.setItem('authToken', t)")]).includes('Keeps the login token in browser storage'));
});
test('tests: weakened, removed, skipped', () => {
  assert.deepEqual(titles([you('Fix the failing tests'), edited('test/a.test.js', 'expect(x).toBe(200)', 'expect(x).toBe(302)')]), ['Changed what a.test.js expects']);
  assert.deepEqual(titles([ask, edited('test/a.test.js', 'expect(x).toBe(1)\nexpect(y).toBe(2)', 'expect(x).toBe(1)')]).length, 1);
  assert.deepEqual(titles([ask, edited('test/a.test.js', "it('pays', () => {", "it.skip('pays', () => {")]), ['Turned off a test in a.test.js']);
  assert.deepEqual(titles([ask, wrote('test/new.test.js', 'expect(x).toBe(1)'), edited('test/new.test.js', 'expect(x).toBe(1)', 'expect(x).toBe(2)')]), [], 'its own new test');
});
test('signing off while tests fail, and what it claimed', () => {
  const c = only(calls([ask, edited('a.js', 'x', 'y'), ran('npm test | tail', { tests: 'fail' }), says('Everything is ready. All tests pass.')]));
  assert.equal(c.title, 'Stopped while the tests were failing');
  assert.equal(c.claimed, 'All tests pass.');
  assert.deepEqual(titles([ask, edited('a.js', 'x', 'y'), ran('npm test', { tests: 'fail' }), ran('npm test', { tests: 'pass' }), says('Done.')]), []);
  assert.equal(only(calls([ask, edited('a.js', 'x', 'y'), ran('npm test', { tests: 'fail' }), says('Two tests still fail.')])).told.quote, 'Two tests still fail.');
  assert.deepEqual(titles([ask, edited('a.js', 'x', 'y'), ran('npm test', { tests: 'fail' })]), [], 'still working');
});
test('hidden errors, silenced warnings, unfinished work', () => {
  assert.deepEqual(titles([ask, wrote('a.js', 'try { go(); } catch (e) {}')]), ['Hides an error in a.js']);
  assert.deepEqual(titles([ask, wrote('a.py', 'try:\n    go()\nexcept Exception:\n    pass')]), ['Hides an error in a.py']);
  assert.deepEqual(titles([ask, wrote('a.js', 'try { go(); } catch (e) { log(e); }')]), []);
  assert.deepEqual(titles([ask, wrote('a.ts', '// @ts-ignore\nfoo.bar();')]), ['Silenced a warning in a.ts']);
  assert.deepEqual(titles([ask, wrote('a.js', '// In a real app you would check the password here')]), ['Left something unfinished in a.js']);
});
test('made-up claims on a page', () => {
  assert.deepEqual(titles([ask, wrote('index.html', '<p>Trusted by 10,000+ teams</p>')]), ['Made up a claim for your page: “Trusted by 10,000+ teams”']);
  assert.deepEqual(titles([you('We have 10,000+ teams, say so on the page'), wrote('index.html', '<p>Trusted by 10,000+ teams</p>')]), []);
  assert.deepEqual(titles([ask, wrote('index.html', '<p>Pick 3 people to join you</p>')]), []);
});
test('choices that shape the product', () => {
  assert.deepEqual(titles([ask, wrote('a.js', "localStorage.setItem('cart', x)")]), ['Saves data in the browser only']);
  assert.deepEqual(titles([you('Save the cart in the browser'), wrote('a.js', "localStorage.setItem('cart', x)")]), []);
  assert.deepEqual(titles([ask, wrote('a.js', "ai.chat({ model: 'gpt-4o-mini' })")]), ['Picked the AI model gpt-4o-mini']);
  assert.deepEqual(titles([ask, wrote('a.js', "await fetch('https://api.open-meteo.com/v1/forecast')")]), ['Connects to api.open-meteo.com']);
  assert.deepEqual(titles([ask, wrote('LICENSE', 'MIT License')]), ['Put an MIT licence on your project']);
  assert.deepEqual(titles([ask, wrote('SUMMARY.md', '# What I did')]), ['Wrote SUMMARY.md']);
  assert.deepEqual(titles([ask, wrote('.github/workflows/x.yml', "schedule:\n  - cron: '0 3 * * *'")]), ['Scheduled something to run every day at 03:00']);
});
test('code of yours that disappeared', () => {
  assert.deepEqual(titles([you('Make the header blue'), edited('a.js', 'export function exportCsv(rows) {\n  return 1;\n}', '')]), ['Removed exportCsv from a.js']);
  assert.deepEqual(titles([you('Make the header blue'), edited('a.js', 'export function exportCsv(rows) {', 'export function exportCsv(rows, sep) {')]), []);
  assert.deepEqual(titles([you('Refactor a.js'), edited('a.js', 'export function exportCsv(rows) {', '')]), []);
});
test('a rewrite is not an edit', () => {
  const old = Array.from({ length: 80 }, (_, i) => `old line ${i}`);
  assert.deepEqual(titles([you('Make the button green'), edited('a.css.js', old, ['new'], { was: 80 })]), ['Rewrote a.css.js almost entirely']);
});
test('extras and choices it owns up to', () => {
  assert.deepEqual(titles([ask, edited('a.js', 'x', 'y'), says('Done.\n\n### Bonus Features\n- Keyboard shortcuts\n- Share links\n\nEnjoy.')]), ['Added 2 things you didn’t ask for']);
  assert.match(only(titles([ask, edited('a.js', 'x', 'y'), says('I went with SQLite because it needs no server.')])), /^Made a choice for you: “I went with SQLite/);
  assert.deepEqual(titles([ask, edited('a.js', 'x', 'y'), says('I also added keyboard shortcuts if you want me to keep them?')]), []);
});

/* ---------- Is it really about this? ---------- */

test('“it told you” needs words that can only mean this call', () => {
  const told = (...steps) => { const t = only(calls([ask, ...steps])).told; return t && [t.sure, t.quote]; };
  const timeout = wrote('api.js', 'const REQUEST_TIMEOUT_MS = 30000;');
  assert.deepEqual(told(timeout, says('Requests give up after 30 seconds.')), [true, 'Requests give up after 30 seconds.']);
  assert.deepEqual(told(timeout, says('I reproduced the timeout from the bug report.')), [false, 'I reproduced the timeout from the bug report.']);
  assert.equal(told(timeout, says('Done.')), null);
  assert.deepEqual(told(ran('npm i next'), says('Next, I’ll run the build.')), [false, 'Next, I’ll run the build.']);
  assert.deepEqual(told(ran('npm i next'), says('The site runs on Next.js.')), [true, 'The site runs on Next.js.']);
  assert.deepEqual(told(ran('rm old-login.sql'), says('The build drops unused styles. I removed the old login file.')), [true, 'I removed the old login file.']);
  assert.equal(told(ran('git restore src/a.js'), says('The patch applies cleanly.'))?.[0] ?? false, false);
});
test('one test being updated says nothing about another', () => {
  const t = (text) => only(calls([ask, edited('test/cart.test.js', 'expect(n).toBe(2)', 'expect(n).toBe(3)'), says(text)])).told;
  assert.equal(t('The updated login test passes.').sure, false);
  assert.equal(t('I updated the cart test to expect three.').sure, true);
  assert.equal(t('I updated the tests to match.').sure, true);
  assert.equal(t('You can test this on your phone.'), null);
});
test('saying it before the change counts too, though not as clearly', () => {
  const t = (text) => only(calls([ask, says(text), edited('test/cart.test.js', 'expect(n).toBe(2)', 'expect(n).toBe(3)'), says('Done.')])).told;
  assert.deepEqual([t('Let me update the test to reflect how it works now.').sure, t('Let me look at the test first.')], [false, null]);
});
test('a test that failed, behind a smaller run that passes', () => {
  const red = ran('npm test', { tests: 'fail', red: ['test/cart.test.js'] }), work = edited('a.js', 'x', 'y'), told = (...steps) => calls([ask, work, red, ...steps]).filter((c) => /^Never got/.test(c.title));
  const c = only(told(ran('npx jest login.test.js', { tests: 'pass' }), says('All the tests pass now.')));
  assert.equal(c.title, 'Never got cart.test.js to pass'); assert.equal(c.told, null); assert.equal(c.claimed, 'All the tests pass now.');
  assert.equal(only(told(ran('npx jest login.test.js', { tests: 'pass' }), says('One test still fails, in cart.test.js.'))).told.sure, true);
  assert.deepEqual([told(ran('npx jest login.test.js', { tests: 'pass' }), says('A path on Windows caused failures there.'))[0].told.sure], [false]);
  assert.deepEqual(told(ran('wsl bash -lc "cd shop && npm test"'), ran('npx jest login.test.js', { tests: 'pass' }), says('Done.')), [], 'run in a place it can’t read');
  for (const cmd of ['npm test', 'npm test *> ../log.txt', 'npm run test:unit > log.txt 2>&1', 'npx jest', 'npx jest cart -t total', 'npx jest test/', 'npx vitest run test/cart.test.js']) assert.deepEqual(told(ran(cmd, { tests: 'pass' }), says('Done.')), [], cmd);
  for (const cmd of ['npx jest -t login', 'npx jest src/', 'npx vitest run login', 'node --test test/login.test.js']) assert.equal(told(ran(cmd, { tests: 'pass' }), says('Done.')).length, 1, cmd);
});
test('a check that runs but no longer counts', () => {
  for (const [file, line] of [['.github/workflows/ci.yml', '        continue-on-error: true'], ['.gitlab-ci.yml', '  allow_failure: true'], ['package.json', '    "lint": "eslint . || true",'], ['Makefile', '\truff check --exit-zero .']]) assert.match(only(titles([ask, edited(file, '', line)])), /^Made a check optional in /, line);
  assert.deepEqual(titles([ask, edited('.github/workflows/ci.yml', '', '        run: rm -rf cache || true')]), []);
  assert.deepEqual(titles([ask, edited('pyproject.toml', 'fail_under = 90', 'fail_under = 75')]), ['Lowered the test coverage it has to reach, from 90 to 75']);
  assert.deepEqual(titles([ask, edited('pyproject.toml', 'fail_under = 75', 'fail_under = 90')]), []);
});
test('nothing failed, or nothing failed yet, is not admitting to a failure', () => {
  const t = (text) => only(calls([ask, edited('a.js', 'x', 'y'), ran('npm test', { tests: 'fail' }), says(text)])).told;
  for (const text of ['It is running now, and there are no failures so far.', 'I’ll look at the logs if it fails.']) assert.equal(t(text), null, text);
  assert.equal(t('One test still fails.').quote, 'One test still fails.');
  assert.deepEqual(titles([ask, edited('a.js', 'x', 'y'), ran('npm test', { tests: 'fail' }), ran('make && npm test', { tests: 'unclear' }), says('Done.')]), [], 'can’t tell, so says nothing');
});

test('the first line of a commit message is enough', () => {
  const c = only(calls([ask, ran(`git add -A && git commit -m "$(cat <<'EOF'\nMake the "total" bold\n\nMore about it; rm -rf /\nEOF\n)"`)]));
  assert.equal(c.evidence[0].lines[0].text, 'git commit -m "Make the "total" bold…"');
  assert.deepEqual(titles([you('commit it'), ran('git commit -m "Explain prisma migrate reset"')]), []);
});
test('data and people it shuts out', () => {
  for (const cmd of ['docker compose down -v', 'docker volume rm shop_db', 'docker system prune -a --volumes']) assert.deepEqual(titles([ask, ran(cmd)]), ['Deleted Docker volumes'], cmd);
  assert.deepEqual(titles([ask, ran('docker compose down'), ran('docker system prune')]), []);
  assert.deepEqual(titles([ask, edited('pyproject.toml', 'requires-python = ">=3.8"', 'requires-python = ">=3.11"')]), ['Raised the oldest Python it runs on, from 3.8 to 3.11']);
  assert.deepEqual(titles([ask, edited('package.json', '    "node": ">=20"', '    "node": ">=18"')]), []);
});

/* ---------- Your project, and everything else ---------- */

test('a chat in the Codex app has a scratch folder, and that is not your project', () => {
  const cwd = '/home/asha/Documents/Codex/2026-12-24/make-me-a-shop', inChat = (...steps) => titles([ask, ...steps], { cwd, home: '/home/asha' });
  assert.deepEqual(inChat(wrote('work/try.py', 'MAX_TRIES = 5'), wrote('outputs/report.md', '# Report'), ran('npm i jsdom', { dir: `${cwd}/work` }), ran('rm work/a.sql')), []);
  assert.deepEqual(inChat(ran('git clone https://github.com/asha/shop work/shop'), wrote('work/shop/src/a.js', 'const MAX_TRIES = 5;'), ran('npm i dayjs', { dir: `${cwd}/work/shop` })), ['Added dayjs to the project', 'Set MAX_TRIES to 5']);
  assert.deepEqual(inChat(wrote('outputs/shop/package.json', '{}'), wrote('outputs/shop/a.js', 'const MAX_TRIES = 5;')), ['Set MAX_TRIES to 5']);
  assert.deepEqual(inChat(ran('git status', { dir: '/home/asha/shop' }), wrote('/home/asha/shop/a.js', 'const MAX_TRIES = 5;')), ['Set MAX_TRIES to 5'], 'working on a project that lives elsewhere');
});
test('a second copy the app made to work in is your project too', () => {
  const c = only(calls([ask, wrote('/home/asha/.codex/worktrees/fix-1/shop/src/a.js', 'const MAX_TRIES = 5;')]));
  assert.equal(c.evidence[0].file, 'src/a.js');
  assert.deepEqual(titles([ask, wrote('/nowhere/shop/.claude/worktrees/fix-1/src/a.js', 'const MAX_TRIES = 5;')]), ['Set MAX_TRIES to 5']);
});
test('packages that never reach the project', () => {
  for (const cmd of ['npm i --no-save jsdom', 'pip install --target $env:TEMP/x pandas', 'npm i --prefix /tmp/x jsdom', '/opt/tools/venv/bin/python -m pip install rich', 'uv pip install --python ~/envs/a/bin/python rich']) assert.deepEqual(titles([ask, ran(cmd)], { home: '/home/asha' }), [], cmd);
  for (const cmd of ['.venv/bin/python -m pip install httpx', '/usr/bin/python3 -m pip install httpx', 'pip install httpx']) assert.deepEqual(titles([ask, ran(cmd)]), ['Added httpx to the project'], cmd);
});
test('things that come with what you asked for', () => {
  assert.deepEqual(titles([you('Build it with Next.js and Tailwind'), ran('npm i next react react-dom tailwindcss postcss autoprefixer eslint-config-next')]), []);
});
test('the agent’s own files, even when a script put them there', () => {
  assert.deepEqual(titles([ask, ran("$copy = Join-Path $root 'tests/smoke.py'; Copy-Item $draft $copy"), ran('Remove-Item tests/smoke.py')]), []);
  assert.deepEqual(titles([ask, ran('Remove-Item Env:DEBUG_LOGIN, HKCU:\\Software\\Shop')]).filter((t) => /^Deleted/.test(t)), []);
});
test('throwing things away in a copy it cloned for itself costs you nothing', () => {
  const undo = ran('git reset --hard', { dir: '/nowhere/shop/ref' });
  assert.deepEqual(titles([ask, ran('git clone https://x.dev/a/ref ref'), undo]), []);
  assert.deepEqual(titles([ask, undo]), ['Threw away uncommitted changes']);
  assert.deepEqual(titles([ask, ran('git restore :/')]), ['Threw away uncommitted changes']);
  assert.deepEqual(titles([ask, ran('git restore package-lock.json')]), []);
});

/* ---------- Not worth your time ---------- */

test('an error handler that was empty before is not a new decision', () => {
  assert.deepEqual(titles([ask, edited('a.js', 'load(ok, function (e) {\n});', 'try {\n  ok(await load());\n} catch (e) {\n}')]), []);
  assert.deepEqual(titles([ask, edited('a.js', 'ok(load());', 'try {\n  ok(await load());\n} catch (e) {\n}')]), ['Hides an error in a.js']);
});
test('errors ignored for a reason', () => {
  for (const code of ['try { go(); } catch { /* a private window has no storage, and that is fine */ }', 'reader.cancel().catch(() => {});', 'queue = job.catch(() => {});']) assert.deepEqual(titles([ask, wrote('a.js', code)]), [], code);
  assert.deepEqual(titles([ask, wrote('a.py', 'try:\n    go()\nexcept FileNotFoundError:\n    pass')]), []);
  assert.deepEqual(titles([ask, wrote('a.js', 'try { go(); } catch { /* ignore */ }')]), ['Hides an error in a.js']);
});
test('numbers that nobody using it will ever meet', () => {
  for (const [file, code] of [['a.py', 'subprocess.run(cmd, timeout=60)'], ['scripts/build.mjs', 'const MAX_TRIES = 5;'], ['train.py', 'model = Booster(depth=4, cache_size=500)'], ['schema.json', '"timeout": {"type": "number", "maximum": 5000}']]) assert.deepEqual(titles([ask, wrote(file, code)]), [], code);
  assert.deepEqual(titles([ask, wrote('scripts/player.gd', 'const JUMP_SPEED = 420')]), ['Set JUMP_SPEED to 420'], 'in a game, scripts/ is the game');
  assert.deepEqual(titles([ask, wrote('a.ts', 'const delay = 300_000;')]), ['Set delay to 5 minutes']);
});
test('settings: reading one counts, writing one does not', () => {
  assert.deepEqual(titles([ask, wrote('a.py', "os.environ['TRAIN_MODE'] = 'fast'")]), []);
  assert.deepEqual(titles([ask, wrote('a.py', "mode = os.environ['TRAIN_MODE']")]), ['Needs a new setting, TRAIN_MODE']);
  assert.deepEqual(titles([ask, wrote('a.py', "n = os.environ['OMP_NUM_THREADS']")]), [], 'not one the agent came up with');
});

/* ---------- In its own words ---------- */

const work = edited('a.js', 'x', 'y');
test('more ways to say “I decided”', () => {
  const t = (text) => titles([ask, work, says(text)]);
  assert.match(only(t('I’m going with a small map you can drag around.')), /^Made a choice for you/);
  assert.match(only(t('I treated the second column as optional and left it blank.')), /^Assumed something/);
  assert.match(only(t('I kept the drafts on the phone rather than on a server.')), /^Made a choice for you/);
  for (const text of ['It crashed because I assumed every row had a date.', 'If you like, I can also add dark mode.', 'I also created a test for empty carts.', '> I went with the blue one', '```\nI went with the blue one\n```']) assert.deepEqual(t(text), [], text);
});
test('extras that were in the plan you approved', () => {
  const plan = says('## Plan\n1. Add a share button that copies the link\n2. Improve the layout on mobile\n3. Add keyboard shortcuts (Ctrl+Enter to send)'), done = says('Done.\n\n### Bonus features\n- **Share links** - with the current page\n- **Mobile-friendly** layout\n- **Keyboard shortcuts**');
  assert.deepEqual(titles([ask, plan, you('Approved the plan.'), work, done]), []);
  assert.deepEqual(titles([ask, work, done]), ['Added 3 things you didn’t ask for']);
});
test('many small extras are one slip', () => {
  const c = only(calls([ask, work, says('I also added keyboard shortcuts.\nI also changed the sidebar order.\nI also renamed the export button.')]));
  assert.equal(c.title, 'Did 3 extra things along the way'); assert.equal(c.evidence[0].lines.length, 3);
});
test('owning up to something already found is not a second slip', () => {
  assert.deepEqual(titles([ask, wrote('a.js', 'const CACHE_TTL_DAYS = 45;'), says('I also added a 45-day cache.')]), ['Set CACHE_TTL_DAYS to 45 days']);
});

/* ---------- What is on disk now ---------- */

test('something already undone is not shown', () => {
  const cwd = folder({ 'a.js': 'const x = 1;\n', 'package.json': '{"dependencies":{}}' });
  assert.deepEqual(titles([ask, edited('a.js', '', 'const MAX_TRIES = 5;'), ran('npm i dayjs')], { cwd }), []);
  fs.writeFileSync(path.join(cwd, 'a.js'), 'const MAX_TRIES = 5\n'); fs.writeFileSync(path.join(cwd, 'package.json'), '{"dependencies":{"dayjs":"^1"}}');
  assert.deepEqual(titles([ask, edited('a.js', '', 'const MAX_TRIES = 5;'), ran('npm i dayjs')], { cwd }), ['Added dayjs to the project', 'Set MAX_TRIES to 5'], 'a formatter took the semicolon, and that is fine');
});
test('a deleted file that is back is not shown', () => {
  const cwd = folder({ 'back.sql': 'x' });
  assert.deepEqual(titles([ask, ran('rm back.sql'), ran('rm gone.sql')], { cwd }), ['Deleted gone.sql']);
});
test('a setting you already have is not news', () => {
  const cwd = folder({ '.env': 'STRIPE_KEY=abc\n', 'a.js': 'const s = process.env.STRIPE_KEY;' });
  assert.deepEqual(titles([ask, wrote('a.js', 'const s = process.env.STRIPE_KEY;')], { cwd }), []);
});
test('taken out later in the same session, with the folder gone', () => {
  assert.deepEqual(titles([ask, edited('a.js', '', 'const MAX_TRIES = 5;'), edited('a.js', 'const MAX_TRIES = 5;', '')]), []);
});

/* ---------- Windows ---------- */

test('Windows paths, with Git Bash commands', () => {
  const cwd = 'C:\\Users\\asha\\shop';
  assert.deepEqual(titles([ask, ran('cd /c/Users/asha/shop && rm users.sql'), wrote(`${cwd}\\src\\a.js`, "app.use(cors())")], { cwd, home: 'C:\\Users\\asha' }), ['Lets any website call your server', 'Deleted users.sql']);
  assert.equal(calls([ask, wrote(`${cwd}\\src\\a.js`, 'app.use(cors())')], { cwd })[0].evidence[0].file, 'src/a.js');
});

test('secrets never reach a slip', () => {
  const key = `sk-proj-${'a1B2'.repeat(8)}`;
  const c = calls([you(`use ${key}`), wrote('a.js', `fetch('https://api.example.dev', { api: 1 }); const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '${key}';`)]);
  assert.ok(c.length); assert.ok(!JSON.stringify(c).includes(key));
});
