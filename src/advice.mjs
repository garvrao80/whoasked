// A line for your CLAUDE.md or AGENTS.md for each kind of call. Most are worded so that whoasked can tell when one gets broken.
const LINES = {
  package: 'Ask me before you add a package.',
  computer: 'Don’t install anything globally or change files outside this project.',
  delete: 'Ask me before you delete a file.',
  commit: 'Only commit when I ask you to.',
  push: 'Only push when I ask you to.',
  pull: 'Don’t open a pull request unless I ask.',
  live: 'Never deploy or publish without asking me.',
  force: 'Never force-push.',
  hooks: 'Never skip the checks before a commit, and never use --no-verify.',
  lint: 'Don’t turn off lint or type checks. Fix the cause.',
  test: 'Don’t change, skip or delete a test to make it pass. Tell me it fails.',
  error: 'Never hide an error in an empty catch block.',
  secret: 'Never put a default secret or password in the code.',
  security: 'Ask me before you open anything up to every site or every user.',
  service: 'Ask me before you use an outside service.',
  data: 'Ask me before you change the database.',
  remove: 'Ask me before you remove or rewrite existing code.',
  unfinished: 'Don’t leave placeholders. Finish it, or tell me what is missing.',
  docs: 'Don’t write a README or other document unless I ask.',
  claim: 'Never make up numbers, reviews or customers for a page.',
  number: 'When you pick a number I didn’t give you, tell me the number and why.',
  setting: 'When something needs a key or a setting from me, say so at the end.',
  approach: 'When there is more than one good way to do something, name them and let me pick.',
  behaviour: 'When I haven’t said how something should behave, ask me.',
  extra: 'Don’t add anything I didn’t ask for. Suggest it at the end.',
  leftout: 'If you leave out part of what I asked for, say which part.',
  assumption: 'Tell me what you assumed.',
  design: 'Show me a design choice before you build on it.',
};
export const FILES = { claude: 'CLAUDE.md', codex: 'AGENTS.md' };

// The most common ones first. If a slip already goes against a rule of yours, you don't need another one.
export function advice(cards, max = 5) {
  const n = new Map();
  for (const c of cards) if (!c.forbade && LINES[c.topic]) n.set(c.topic, (n.get(c.topic) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, max).map(([topic]) => `- ${LINES[topic]}`);
}
export const TOPICS = Object.keys(LINES);
