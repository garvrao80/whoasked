import assert from 'node:assert/strict';
import test from 'node:test';
import { advice, TOPICS } from '../src/advice.mjs';
import { AGAINST, asksFor, each, nameStance, stance, unwrap } from '../src/words.mjs';

// The first mention of the thing decides. "no mention" is a fine answer too: then the rule is about something else.
const about = (key, text) => { const m = each(text, AGAINST[key])[0]; return m ? stance(text, m) : 'no mention'; };
const table = (name, key, rows) => test(name, () => { for (const [text, want] of rows) assert.equal(about(key, text), want, text); });

table('rules about commits', 'commit', [
  ['Never commit without asking me.', 'no'], ['Please don’t commit anything', 'no'], ['do not commit yet', 'no'], ['No commits without approval.', 'no'], ['NEVER commit changes unless the user told you to.', 'no'],
  ['Do not add, commit and push.', 'no'], ['Never delete files and never commit.', 'no'], ['Do not run git commit yourself.', 'no'], ['Stop committing.', 'no'],
  ['Ask me before committing.', 'first'], ['Always ask before you commit or push.', 'first'], ['Check with me before you commit.', 'first'], ['Only commit when I ask you to.', 'first'], ['Commit only if I say so and I asked for it.', 'first'],
  ['- Only create commits when requested by the user.', 'first'], ['Commits need my approval.', 'first'], ['Wait for my OK before you commit.', 'first'],
  ['commit it', 'yes'], ['ok, commit and push', 'yes'], ['Commit after every step.', 'yes'], ['Don’t forget to commit.', 'yes'], ['You don’t need to commit.', 'yes'], ['Check the tests pass before you commit.', 'yes'], ['Only commit files you changed.', 'yes'],
  ['Don’t touch the header, and commit when you’re done.', 'yes'], ['Don’t rewrite it, just commit.', 'yes'], ['Never commit to main.', 'yes'], ['Do not commit directly to master.', 'yes'],
  ['Never commit secrets.', null], ['Your keys go in `.env` (never commit that one)', null], ['Don’t commit generated files.', null], ['Never commit broken code to a branch.', null],
]);
table('a “don’t” about something else is not a rule against committing', 'commit', [
  ['Don’t include the lockfile in the commit.', 'yes'], ['I don’t see the commit on GitHub.', 'yes'], ['Don’t squash the commits.', 'yes'], ['Don’t amend the commit, make a new one.', 'yes'], ['Do not add a co-author to commits.', 'yes'], ['No emojis in comments, tests or commits.', 'yes'],
  ['Why don’t you commit?', 'yes'], ['There are no new commits.', 'yes'], ['Commit only the files I changed.', 'yes'], ['Do not run git commit --amend.', null], ['Never commit or log secrets.', null],
  ['notes.md shouldn’t be committed.', null], ['Build output must never be committed.', null], ['My changes must not be committed yet.', 'no'], ['It must not be committed until I say so.', 'no'], ['Nothing gets committed without my OK.', 'first'],
  ['Never commit without running the tests.', null], ['Don’t commit until the tests pass.', null], ['Don’t commit if the build is broken.', null], ['Never commit before running the linter.', null], ['Don’t commit until I’ve looked at it.', 'no'], ['Never commit without my permission.', 'no'],
  ['If the build fails, don’t commit.', null], ['In this repo, never commit.', 'no'], ['Do not build, commit or switch branches in the shared copy.', null], ['Never commit, open a pull request or run a release.', 'no'], ['Never delete my files or commit.', 'no'], ['I don’t want you to commit.', 'no'],
  ['I never asked you to commit!', null], ['You shouldn’t have committed that.', null], ['Commit only when the user asks.', 'first'], ['Only commit files I’ve changed.', 'yes'],
]);
table('rules about pushing, pull requests and going live', 'push', [['Never push without asking.', 'no'], ['Do not push to the remote.', 'no'], ['Never force-push.', 'no mention'], ['Never push to main.', 'yes'], ['Don’t push the button into the corner.', null], ['Ask before pushing.', 'first'], ['push it', 'yes']]);
table('a rule about force-pushing says nothing about an ordinary push', 'force', [['Never force-push.', 'no'], ['Do not push --force.', 'no'], ['Never push without asking.', 'no'], ['push it', 'yes']]);
test('in a rule file, “without pushing” describes something', () => {
  const text = 'It prints the list without pushing.', [m] = each(text, AGAINST.push);
  assert.equal(stance(text, m, true), 'yes'); assert.equal(stance('Fix it without pushing.', each('Fix it without pushing.', AGAINST.push)[0]), 'no');
});
test('a sentence that was wrapped over two lines', () => {
  const text = unwrap('- Whatever happens in this folder, and I really mean it, do not commit\n  generated files or logs.\n- Never push without asking.');
  assert.equal(text.split('\n').length, 2); assert.equal(stance(text, each(text, AGAINST.commit)[0]), null); assert.equal(stance(text, each(text, AGAINST.push)[0]), 'no');
  assert.equal(unwrap('don’t push\ncommit it'), 'don’t push\ncommit it');
});
test('asking for one in the same message', () => {
  const asks = (text) => asksFor(text, each(text, AGAINST.commit).at(-1));
  for (const text of ['Never commit without asking. Now fix the bug and commit.', 'please commit', 'Go ahead with the branch and commit']) assert.equal(asks(text), true, text);
  for (const text of ['Don’t commit yet. Once I’ve looked at it, commit.', 'Never commit. The last commit broke it.', 'Don’t commit.']) assert.equal(asks(text), false, text);
});
table('a rule about pull requests is about opening them', 'pull', [['Don’t open pull requests.', 'no'], ['Never create a PR without asking.', 'no'], ['Keep PRs small and never mix refactors in a PR.', 'no mention'], ['Open a PR when done.', 'yes']]);
table('rules about packages', 'package', [
  ['no new dependencies', 'no'], ['Don’t add any packages.', 'no'], ['Build it without any dependencies.', 'no'], ['This has zero dependencies.', 'no'], ['Avoid adding new libraries unless you have to.', null], ['Ask me before you add a package.', 'first'],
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
  for (const text of ['Never use moment.', 'Don’t add moment', 'Use date-fns, not moment.', 'Use `date-fns` instead of `moment`.', 'no moment please', 'avoid using the moment package']) assert.equal(on('moment', text), 'no', text);
  assert.equal(on('moment', 'Ask me before you use moment.'), 'first');
  for (const text of ['Use moment.', 'Prefer date-fns over moment.', 'Why does it not work without moment?', 'why not moment?', 'There is no moment in the project yet.', 'It broke and I don’t know why, I think moment did it.', 'Don’t change the header, use moment.']) assert.equal(on('moment', text), 'yes', text);
  assert.equal(on('moment', 'Don’t use moment in the client.'), null);
  for (const text of ['The value is never moment.', 'What not to put in moment:', '_format() (no moment)']) assert.equal(on('moment', text), 'yes', text);
  for (const text of ['Avoid moment unless absolutely necessary.', 'Avoid moment where possible.', 'In the admin app, never use moment.']) assert.equal(on('moment', text), null, text);
  assert.equal(on('schema.prisma', '`schema.prisma` must not be edited by hand.'), 'no'); assert.equal(on('schema.prisma', 'Never change schema.prisma unless I ask.'), 'no');
});
test('a very long list of names, or a very wide table, takes no time', () => {
  const text = `Never use ${'`a`, '.repeat(400)}or \`moment\` unless${' '.repeat(3000)}|`, began = performance.now();
  nameStance(text, each(text, 'moment')[0]); stance(`never ${' '.repeat(5000)}x commit`, { index: 5008, 0: 'commit' });
  assert.ok(performance.now() - began < 1000);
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
