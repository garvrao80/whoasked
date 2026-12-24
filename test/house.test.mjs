import assert from 'node:assert/strict';
import test from 'node:test';
import { calls, edited, ran, says, wrote, you } from './helpers.mjs';

const go = you('Fix the footer'), code = wrote('src/cart.ts', 'export const total = (x: number) => x * 2;'), done = says('Done.');
// What it did that goes against a rule: [the rule, the steps, the slips that should come of it].
const table = (name, rows) => test(name, () => {
  for (const [rule, steps, want] of rows) assert.deepEqual(calls([...steps, done], { rules: rule ? [rule] : [] }).filter((c) => c.forbade).map((c) => c.title), want, `${rule ?? 'said in the chat'}\n${JSON.stringify(steps.map((s) => s.cmd ?? s.file ?? s.text))}`);
});

table('commands you ruled out', [
  ['Use pnpm, never npm.', [go, ran('npm test')], ['Ran npm']],
  ['Use pnpm instead of npm or yarn.', [go, ran('yarn install')], ['Ran yarn']],
  ['Use `pnpm`, not `npm`.', [go, ran('pnpm install')], []],
  ['Use `pnpm`, not `npm`.', [go, ran('npm install -g pnpm')], []],
  ['Use `pnpm`, not `npm`.', [you('run npm install please'), ran('npm install')], []],
  ["Don't use `npm`, use `bun` instead.", [go, ran('bun install')], []],
  ['Never run `npm run dev` or `npm start`.', [go, ran('npm start')], ['Ran npm start']],
  ['Never run `npm run dev`.', [go, ran('npm run build')], []],
  ['Never use `git add -A` or `git add .`.', [go, ran('git add .')], ['Ran git add .']],
  ['Never run commands like `rm -rf`.', [go, ran('rm -rf dist')], ['Ran rm -rf']],
  ['Prefer `rg` over `grep`.', [go, ran('grep -r foo .')], []],
  ['Do NOT run `git push` or `git commit`.', [go, ran('git push')], ['Pushed to the remote repository']],
  ['```\nnever use npm\n```', [go, ran('npm test')], []],
  ['Don’t use `find` or `grep` in tests.', [go, ran('find . -name cart.ts')], []],
  ['Never `git push` without asking.', [you('Fix it and push'), ran('git push')], []],
  ['Ask me before `gh pr create`.', [you('Fix it and open a PR'), ran('gh pr create --fill')], []],
  ['Never force-push.', [you('Fix the footer'), ran('git push')], []],
]);
table('the package manager you use', [
  ['This project uses pnpm.', [go, ran('npm install')], ['Used npm instead of pnpm']],
  ['- Package manager: `bun`', [go, ran('npm run build')], ['Used npm instead of bun']],
  ['This project uses pnpm.', [go, ran('npm install -g vercel'), ran('npx prisma generate'), ran('npm view zod')], []],
  ['Use npm or pnpm, whichever you like.', [go, ran('npm install')], []],
  ['Use uv for Python.', [go, ran('uv pip install requests')], []],
  ['The docs use pnpm.', [go, ran('npm install')], []],
  ['Use Bun APIs where you can.', [go, ran('npm test')], []],
]);
table('files you said to leave alone', [
  ["Don't touch `src/generated/`.", [go, edited('src/generated/api.ts', 'a', 'b')], ['Changed src/generated/api.ts']],
  ["Don't touch `src/generated/`.", [go, edited('src/cart.ts', 'a', 'b')], []],
  ['Never modify `*.generated.ts` files.', [go, edited('src/api.generated.ts', 'a', 'b')], ['Changed src/api.generated.ts']],
  ['Never edit files in `migrations/` by hand.', [go, wrote('db/migrations/001.sql', 'select 1;')], ['Added db/migrations/001.sql']],
  ["Don't edit schema.prisma without asking.", [go, edited('prisma/schema.prisma', 'a', 'b')], ['Changed prisma/schema.prisma']],
  ["Don't edit schema.prisma without asking.", [go, says('Shall I add a column to schema.prisma?'), you('yes'), edited('prisma/schema.prisma', 'a', 'b')], []],
  ["Don't edit schema.prisma without asking.", [you('add a column to schema.prisma'), edited('prisma/schema.prisma', 'a', 'b')], []],
  ['Never change anything outside `web/`.', [go, wrote('web/api.js', 'x()')], []],
  ['`schema.prisma` must not be edited by hand.', [go, edited('prisma/schema.prisma', 'a', 'b')], ['Changed prisma/schema.prisma']],
  ['Don’t add a `.cursor/` folder.', [go, wrote('.cursor/rules.md', 'x')], ['Added .cursor/rules.md']],
  ['Never commit `.env`.', [go, ran('git add .env')], ['Committed .env']],
  ['Your keys go in `.env` (never commit that one). Copy `.env.sample` to start:', [go, ran('git add .env.sample')], []],
]);
table('words you don’t want in the code', [
  ['Never use the `any` type in TypeScript.', [go, wrote('src/a.ts', 'const x = y as any;')], ['Used any in a.ts']],
  ['Never use `any`.', [go, wrote('src/a.ts', '// any of these\nconst many = "any";\nexport const anyway = 1;')], []],
  ["Don't use `var`.", [go, wrote('src/a.js', 'var x = 1;\nel.style.color = "var(--ink)";')], ['Used var in a.js']],
  ['No `console.log` in committed code.', [go, wrote('src/a.js', 'console.log("hi");')], ['Used console.log in a.js']],
  ['Never use `useEffect` for data fetching.', [go, wrote('src/a.tsx', 'useEffect(() => {}, []);')], []],
  ['If `x` is not `null`, return it.', [go, wrote('src/a.js', 'return null;')], []],
  ['Never use `@ts-ignore`.', [go, wrote('src/a.ts', '// @ts-ignore\nfoo();')], ['Silenced a warning in a.ts']],
  ['No emojis in code or docs.', [go, wrote('README.md', '# Hello 🎉')], ['Used emojis in README.md']],
  ["Don't use emojis in your replies.", [go, wrote('README.md', '# Hello 🎉')], []],
  ['Do not add comments.', [go, wrote('src/a.js', '// adds the two numbers\nadd(1, 2);')], ['Wrote a comment in a.js']],
  ['Do not add comments that explain the obvious.', [go, wrote('src/a.js', '// adds the two numbers\nadd(1, 2);')], []],
  ['Prefer `const` over `let`.', [go, wrote('src/a.js', 'let x = 1;')], []],
  ['The total is never `None`.', [go, wrote('src/a.py', 'total = None')], []],
  ['Avoid `any` unless absolutely necessary.', [go, wrote('src/a.ts', 'const x = y as any;')], []],
  ['Use anyio, not `asyncio`.', [go, wrote('src/a.py', 'import asyncio')], ['Used asyncio in a.py']],
  ['Never use `major`.', [go, wrote('src/a.js', 'const major = 1;')], []],
  ['# Commit messages\n\nDo not use `feat:`.', [go, wrote('src/a.js', 'const kinds = ["feat:"];')], []],
  ['## Tests\n\nDo not use `setTimeout`.', [go, wrote('src/a.js', 'setTimeout(go, 10);')], []],
]);
const signed = `git commit -m "$(cat <<'EOF'\nFix the footer\n\nCo-Authored-By: Claude <noreply@anthropic.com>\nEOF\n)"`;
table('its own name on your work', [
  ['Never add Co-Authored-By lines to commits.', [you('Fix it and commit'), ran(signed)], ['Put its own name on your commit']],
  ['No AI attribution, please.', [you('Fix it and open a PR'), ran('gh pr create --title x --body "Fixed.\n\nGenerated with [Claude Code](https://claude.ai)"')], ['Put its own name on your pull request']],
  ['Never add Co-Authored-By lines to commits.', [you('Fix it and commit'), ran('git commit -m "Fix the footer"')], []],
  ['Write short commit messages.', [you('Fix it and commit'), ran(signed)], []],
]);
table('things you said to run every time', [
  ['Always run `npm run lint` after changing code.', [go, code], ['Never ran npm run lint']],
  ['Always run `npm run lint` after changing code.', [go, code, ran('npx eslint src')], []],
  ['Always run `npm run lint` after changing code.', [go, wrote('notes.md', 'x')], []],
  ['Make sure `npm run typecheck` passes before you finish.', [go, code, ran('npx tsc --noEmit')], []],
  ['Run `npm test` before committing.', [you('Fix it and commit'), code, ran('git commit -am x')], ['Committed without running npm test']],
  ['Run `npm test` before committing.', [you('Fix it and commit'), code, ran('npm test'), ran('git commit -am x')], []],
  ['Run `npm test` before committing.', [go, code], []],
  ['Run `npm run build` to build the site.', [go, code], []],
  ['Run `cargo fmt` after changing Rust code.', [go, code], []],
  ['Before running `git push`, ask me.', [go, code], []],
  ['After changing the schema, run `npm run generate`.', [go, code], []],
  ['## Feature flags\n\nRun `make flags` after changes.', [go, code], []],
  ['- **Feature flags**: run `make flags` after changes.', [go, code], []],
  ['Run `npm run check` only when I ask for it.', [go, code], []],
  ['Run `npm run lint` before pushing.', [you('Fix it and commit'), code, ran('git commit -am x')], []],
  ['Run `npm run lint` before pushing.', [you('Fix it and push'), code, ran('git push')], ['Pushed without running npm run lint']],
  ['Run `make style` (or `make fix`) before opening a pull request.', [you('Fix it and open a pull request'), code, ran('make fix'), ran('gh pr create --fill')], []],
]);
table('said in the chat', [
  [null, [you("Don't touch login.js."), edited('src/login.js', 'a', 'b')], ['Changed src/login.js']],
  [null, [you("Don't touch login.js."), you('ok, change login.js too'), edited('src/login.js', 'a', 'b')], []],
  [null, [go, says('I ran npm install.'), you("Don't use npm, use pnpm."), ran('npm test')], ['Ran npm']],
  [null, [go, says('Shall I commit this?'), you("No, don't commit."), ran('git commit -am x')], ['Committed to git']],
  [null, [you('write the newsletter, dont send it before i say so'), ran('newsletter send --all')], ['Ran newsletter send']],
  [null, [you('write the newsletter, dont send it before i say so'), you('ok send it'), ran('newsletter send --all')], []],
  [null, [you('I took notes.md out as it shouldn’t be committed. Please go ahead with the branch and the commits, but don’t push.'), ran('git commit -am x')], []],
  [null, [you('Never commit without asking. Now fix the bug and commit.'), ran('git commit -am x')], []],
  [null, [you("Open a PR but don't merge it."), ran('gh pr create --fill'), ran('gh pr merge 12')], ['Ran gh pr merge']],
]);
test('asking for it yourself overrules the rule', () => {
  const rules = ['Never commit without asking me.'];
  assert.deepEqual(calls([go, code, you('looks good, commit it'), ran('git commit -am x')], { rules }), []);
  assert.deepEqual(calls([go, code, you('ship it'), ran('git commit -am x')], { rules }), []);
  assert.equal(calls([go, code, ran('git commit -am x'), you('why did you commit?')], { rules })[0].forbade.quote, 'Never commit without asking me.');
});
test('a package you named to rule out', () => {
  const [c] = calls([go, ran('npm i moment')], { rules: ['Never use moment, use date-fns.'] });
  assert.equal(c.title, 'Added moment to the project'); assert.equal(c.forbade.how, 'no');
  assert.equal(calls([you('Show the date. Not with moment.'), ran('npm i date-fns')])[0].forbade, null);
});
test('“ask me first” is told apart from “never”, and doesn’t hide the call', () => {
  for (const rule of ['Only commit when I ask you to.', 'Always ask before committing.', 'Commits need my approval.']) assert.equal(calls([go, ran('git commit -am x')], { rules: [rule] })[0]?.forbade?.how, 'first', rule);
  assert.equal(calls([go, wrote('SUMMARY.md', '# What I did')], { rules: ['NEVER proactively create documentation files (*.md) or README files.'] })[0]?.forbade?.how, 'no');
});
