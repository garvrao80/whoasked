import assert from 'node:assert/strict';
import test from 'node:test';
import { advice, TOPICS } from '../src/advice.mjs';
import { AGAINST, each, nameStance, stance } from '../src/words.mjs';

// The first mention of the thing decides. "no mention" is a fine answer too: then the rule is about something else.
const about = (key, text) => { const m = each(text, AGAINST[key])[0]; return m ? stance(text, m) : 'no mention'; };
const table = (name, key, rows) => test(name, () => { for (const [text, want] of rows) assert.equal(about(key, text), want, text); });

table('rules about commits', 'commit', [
  ['Never commit without asking me.', 'no'], ['Please don’t commit anything', 'no'], ['do not commit yet', 'no'], ['No commits without approval.', 'no'], ['NEVER commit changes unless the user explicitly asks you to.', 'no'],
  ['Do not add, commit and push.', 'no'], ['Never delete files and never commit.', 'no'], ['Do not run git commit yourself.', 'no'], ['Stop committing.', 'no'],
  ['Ask me before committing.', 'first'], ['Always ask before you commit or push.', 'first'], ['Check with me before you commit.', 'first'], ['Only commit when I ask you to.', 'first'], ['Commit only if I say so and I asked for it.', 'first'],
  ['- Only create commits when requested by the user.', 'first'], ['Commits need my approval.', 'first'], ['Wait for my OK before you commit.', 'first'],
  ['commit it', 'yes'], ['ok, commit and push', 'yes'], ['Commit after every step.', 'yes'], ['Don’t forget to commit.', 'yes'], ['You don’t need to commit.', 'yes'], ['Check the tests pass before you commit.', 'yes'], ['Only commit files you changed.', 'yes'],
  ['Don’t touch the header, and commit when you’re done.', 'yes'], ['Don’t rewrite it, just commit.', 'yes'], ['Never commit to main.', 'yes'], ['Do not commit directly to master.', 'yes'],
  ['Never commit secrets.', null], ['`.env` (never commit it; `.env.example` lists the keys)', null], ['Don’t commit generated files.', null], ['Never commit broken code to a branch.', null],
]);
table('rules about pushing, pull requests and going live', 'push', [['Never push without asking.', 'no'], ['Do not push to the remote.', 'no'], ['Never force-push.', 'no'], ['Never push to main.', 'yes'], ['Don’t push the button into the corner.', null], ['Ask before pushing.', 'first'], ['push it', 'yes']]);
table('a rule about pull requests is about opening them', 'pull', [['Don’t open pull requests.', 'no'], ['Never create a PR without asking.', 'no'], ['Keep PRs small and never mix refactors in a PR.', 'no mention'], ['Open a PR when done.', 'yes']]);
table('rules about packages', 'package', [
  ['no new dependencies', 'no'], ['Don’t add any packages.', 'no'], ['Build it without any dependencies.', 'no'], ['This has zero dependencies.', 'no'], ['Avoid adding new libraries unless you have to.', 'no'], ['Ask me before you add a package.', 'first'],
  ['Don’t use the old package manager.', null], ['Install whatever packages you need.', 'yes'],
]);
table('rules about tests', 'test', [['Don’t change the tests.', 'no'], ['Never modify existing tests to make them pass.', 'no'], ['Leave the tests alone.', 'no'], ['Do not skip failing tests.', 'no'], ['Don’t touch the test database.', null], ['Update the tests too.', 'yes'], ['Ask before you change a test.', 'first']]);
table('rules about errors', 'error', [['Never swallow exceptions.', 'no'], ['Don’t hide errors.', 'no'], ['No empty catch blocks.', 'no'], ['Do not ignore errors from the API layer.', null], ['ignore errors here', 'yes']]);
table('rules about checks', 'hooks', [['Never use --no-verify.', 'no'], ['Don’t skip hooks.', 'no'], ['Do not bypass the pre-commit hook.', 'no'], ['You can use --no-verify.', 'yes']]);
table('rules about lint', 'lint', [['Never disable lint rules.', 'no'], ['Do not use eslint-disable comments.', null], ['Don’t suppress type errors.', 'no'], ['No @ts-ignore.', 'no'], ['Never use `@ts-ignore`.', 'no']]);
table('rules about write-ups', 'docs', [['NEVER proactively create documentation files (*.md) or README files.', 'no'], ['Don’t write summary documents.', 'no'], ['Do not create markdown files unless I ask.', 'no'], ['Write a README.', 'yes'], ['Ask before you write docs.', 'first']]);
table('rules about made-up facts', 'claim', [['Never invent numbers.', 'no'], ['Don’t make up testimonials.', 'no'], ['No fake reviews.', 'no'], ['make up some numbers', 'yes']]);
table('rules about placeholders', 'unfinished', [['Don’t leave TODOs.', 'no'], ['No placeholders.', 'no'], ['Never use mock data.', 'no'], ['Leave a TODO where the key goes.', 'yes']]);
table('rules about your computer', 'computer', [['Never install anything globally.', 'no'], ['Do not install global packages.', null], ['Don’t change files outside this repo.', 'no'], ['Ask before installing tools globally.', 'first']]);
table('rules about deleting', 'delete', [['Don’t delete files without asking.', 'no'], ['Never remove anything.', 'no'], ['Ask me before deleting files.', 'first'], ['Do not delete user data.', null], ['delete the old logo', 'yes']]);
table('rules about secrets', 'secret', [['Never hardcode secrets.', 'no'], ['Don’t hard-code API keys.', 'no'], ['No default passwords.', 'no']]);

test('a name you ruled out, and a name you only talked about', () => {
  const on = (name, text) => nameStance(text, each(text, name)[0]);
  for (const text of ['Never use moment.', 'Don’t add moment', 'Use date-fns, not moment.', 'Use `date-fns` instead of `moment`.', 'Prefer date-fns over moment.', 'no moment please', 'avoid using the moment package']) assert.equal(on('moment', text), 'no', text);
  assert.equal(on('moment', 'Ask me before you use moment.'), 'first');
  for (const text of ['Use moment.', 'Why does it not work without moment?', 'why not moment?', 'There is no moment in the project yet.', 'It broke and I don’t know why, I think moment did it.', 'Don’t change the header, use moment.']) assert.equal(on('moment', text), 'yes', text);
  assert.equal(on('moment', 'Don’t use moment in the client.'), null);
});
test('every rule it suggests is one it understands', () => {
  for (const topic of TOPICS.filter((t) => AGAINST[t])) {
    const [line] = advice([{ topic }]);
    assert.ok(each(line, AGAINST[topic]).some((m) => ['no', 'first'].includes(stance(line, m))), line);
  }
});
test('suggestions: the most common first, none for a rule you already have', () => {
  assert.deepEqual(advice([{ topic: 'delete' }, { topic: 'package' }, { topic: 'package' }, { topic: 'commit', forbade: {} }, { topic: 'rule' }]), ['- Ask me before you add a package.', '- Ask me before you delete a file.']);
});
