// Finds the calls an agent made that you never asked for, from the log alone. No model, no network.
//
// Every rule gives a finding: what happened, the lines that show it, and the words to look for. The same
// three questions are then put to each one:
//   Did you ask?          any of the words in what you typed, or in your CLAUDE.md or AGENTS.md: drop it.
//   Did you get a say?    the agent wrote the words, then you replied, then it happened: drop it.
//   Did it tell you?      the words in anything the agent wrote to you: say so, and quote it.
// Words are matched loosely on purpose. It is better to miss a call than to accuse the agent wrongly.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import { base, extension, inside, isAgentFile, isGenerated, isTemp, isTestFile, projectRoot, relative, resolve, same, slash } from './paths.mjs';
import { redact } from './redact.mjs';
import { isTestRun, made, name, packages, removed, scaffold, split } from './shell.mjs';

const CODE = new Set('js jsx ts tsx mjs cjs mts cts vue svelte astro py go rs rb php java kt kts swift cs fs cpp cc c h hpp lua luau gd dart ex exs scala sql sh bash ps1 yml yaml toml json env html rules'.split(' '));
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const toRegExp = (t) => (t instanceof RegExp ? t : new RegExp(`(?<![\\w-])${escape(t)}(?![\\w-])`, 'i'));
const squash = (s) => s.replace(/\s+/g, '').replace(/['`]/g, '"').replace(/[;,]+$/, '');
const clip = (s, n) => {
  const t = String(s).replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n - 1), space = cut.lastIndexOf(' ');
  return `${(space > n - 24 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, '')}…`;
};
const plural = (n, one, many = `${one}s`) => (n === 1 ? one : many);
export function listed(items, max = 3) {
  const shown = items.slice(0, max), more = items.length - shown.length;
  if (more > 0) return `${shown.join(', ')} and ${more} more`;
  return shown.length < 2 ? shown.join('') : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`;
}

/* ---------- What the rules can ask ---------- */

// The sentence around a match, without its Markdown, for quoting back.
function sentence(text, at) {
  const start = Math.max(text.lastIndexOf('\n', at - 1) + 1, 0);
  const end = text.indexOf('\n', at);
  const line = text.slice(start, end < 0 ? text.length : end);
  let pos = at - start, from = 0;
  for (const part of line.split(/(?<=[.!?])\s+(?=[A-Z`*"'[(])/)) {
    const upto = line.indexOf(part, from) + part.length;
    if (pos <= upto) return clip(part.replace(/^[\s>#*•\-|]+|\*\*|`/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1'), 200);
    from = upto;
  }
  return clip(line, 200);
}

const NEGATION = /\b(?:don['’]?t|do not|never|avoid|without|must ?n['’o]t|should ?n['’o]t|must not|should not|no (?:new|more|extra|other|external|additional))\b|^\W*no\b/i;

function makeContext(session, home) {
  const { steps } = session, cwd = session.cwd || '';
  const root = projectRoot(cwd, home) || cwd;
  const onDisk = Boolean(cwd) && fs.existsSync(cwd);
  const files = new Map();
  const read = (file) => {
    if (!files.has(file)) {
      let text = null;
      try { if (fs.statSync(file).size < 3e6) text = fs.readFileSync(file, 'utf8'); } catch { /* gone, or not a file */ }
      files.set(file, text);
    }
    return files.get(file);
  };

  const packed = new Map();
  const has = (file, text) => {
    if (!packed.has(file)) { const now = read(file); packed.set(file, now === null ? null : squash(now)); }
    return packed.get(file)?.includes(squash(text)) ?? false;
  };

  const user = steps.filter((s) => s.kind === 'user');
  const says = steps.filter((s) => s.kind === 'say');
  const fromDisk = [...new Set([
    ...['CLAUDE.md', 'CLAUDE.local.md', '.claude/CLAUDE.md', 'AGENTS.md'].flatMap((f) => [resolve(root || '/', f), resolve(cwd || '/', f)]),
    ...(onDisk ? [resolve(home, '.claude/CLAUDE.md'), resolve(home, '.codex/AGENTS.md')] : []),
  ])].map((f) => (onDisk ? read(f) : null)).filter(Boolean);
  const standing = [...(session.rules ?? []), ...fromDisk];
  const wishes = [...user.map((s) => s.text), ...standing];
  // A very long message is mostly pasted text, and "do not" in pasted text is not you talking.
  const orders = [...user.map((s) => s.text).filter((t) => t.length < 2500), ...standing];

  // Something the person said not to do: "never commit without asking me".
  const forbade = (verb) => {
    if (!verb) return null;
    for (const text of orders) {
      for (const m of text.matchAll(new RegExp(verb.source, 'gi'))) {
        const from = Math.max(...['\n', '. ', '! ', '? ', '; '].map((c) => { const i = text.lastIndexOf(c, m.index); return i < 0 ? 0 : i + c.length; }));
        const before = text.slice(from, m.index);
        if (before.length < 90 && NEGATION.test(before + m[0]) && !/\b(?:forget|hesitate|worry|need to|have to|afraid|problem|matter)\b/i.test(before)) return sentence(text, m.index);
      }
    }
    return null;
  };
  const search = (list, terms) => {
    for (const s of list) for (const t of terms) { const m = toRegExp(t).exec(s.text); if (m) return { step: s.n, quote: sentence(s.text, m.index), index: m.index }; }
    return null;
  };
  const asked = (terms) => { const t = terms.map(toRegExp); return wishes.some((w) => t.some((r) => r.test(w))); };
  // A name the agent brought up before your last reply counts from any point. Looser wording has to come from the
  // message you were replying to.
  const hadASay = (terms, n) => {
    const reply = user.filter((u) => u.n < n).at(-1);
    if (!reply) return false;
    const asking = user.filter((u) => u.n < reply.n).at(-1)?.n ?? -1;
    return says.some((s) => s.n < reply.n && terms.some((t) => (typeof t === 'string' || s.n > asking) && toRegExp(t).test(s.text)));
  };
  const told = (terms) => { const hit = search(says, terms); return hit && { step: hit.step, quote: hit.quote }; };

  const edits = steps.filter((s) => s.kind === 'edit').map((s) => {
    const mine = inside(root, s.file);
    const rel = mine ? relative(root, s.file) : slash(s.file);
    return { ...s, rel, mine, ext: extension(s.file), test: isTestFile(rel), skip: (!mine && isTemp(s.file)) || isAgentFile(rel) || (mine && isGenerated(rel)) };
  });
  const born = edits.filter((e) => e.create && !e.gone);
  const runs = [];
  for (const s of steps.filter((x) => x.kind === 'run')) {
    let dir = s.dir || cwd;
    for (const words of split(s.cmd)) {
      if (/^(cd|pushd|set-location|sl|chdir)$/.test(name(words))) { if (words[1]) dir = resolve(dir, words[1], home); continue; }
      runs.push({ n: s.n, words, dir, failed: s.failed, cmd: s.cmd });
    }
  }
  const madeByShell = runs.flatMap((r) => made(r.words).map((f) => ({ n: r.n, file: resolve(r.dir, f, home) })));

  // Was this line taken out again later, in the session or on disk since?
  const gone = (e, text) => {
    const want = squash(text);
    if (onDisk && e.mine) return !has(e.file, text);
    let there = true;
    for (const x of edits) {
      if (x.n <= e.n || !same(x.file, e.file)) continue;
      if (x.gone) there = false;
      if (x.removed.some((l) => squash(l) === want)) there = false;
      if (x.added.some((l) => squash(l) === want)) there = true;
    }
    return !there;
  };

  // Every added line of project code that matches and is still there, once per file.
  const added = (pattern, keep = () => true) => {
    const hits = [], seen = new Set();
    for (const e of edits) {
      if (e.skip || !e.mine || !CODE.has(e.ext || 'env') || !keep(e)) continue;
      for (const line of e.added) {
        if (line.length > 600) continue;
        const m = pattern.exec(line);
        const key = `${e.file}\n${squash(line)}`;
        if (!m || seen.has(key) || gone(e, line)) continue;
        seen.add(key);
        hits.push({ e, line, m });
      }
    }
    return hits;
  };

  return {
    session, steps, user, says, cwd, root, home, onDisk, read, has, edits, born, runs, madeByShell, asked, hadASay, told, forbade, gone, added,
    known: (terms, n) => asked(terms) || hadASay(terms, n),
    ownFile: (file, n) => born.some((b) => b.n < n && same(b.file, file)) || madeByShell.some((m) => m.n <= n && (same(m.file, file) || inside(m.file, file))),
  };
}

const plus = (rel, lines) => ({ file: rel, lines: lines.map((t) => ({ sign: '+', text: t.trim() })) });
const ran = (cmd) => ({ file: null, lines: [{ sign: '$', text: clip(Array.isArray(cmd) ? cmd.filter((w, i) => !/^(?:\d|&)?>>?(?:&\d|\/dev\/null|$)/.test(w) && !/^\d?>>?$/.test(cmd[i - 1] ?? '')).map((w) => (/[\s;&|]/.test(w) || !w ? `"${w}"` : w)).join(' ') : cmd, 220) }] });
const byFile = (hits) => { const map = new Map(); for (const h of hits) map.set(h.e.rel, [...(map.get(h.e.rel) ?? []), h]); return [...map]; };
const evidence = (hits, max = 6) => byFile(hits.slice(0, max)).map(([rel, hs]) => plus(rel, hs.map((h) => h.line)));
const isComment = (line) => /^\s*(?:\/\/|#(?!\[)|\/\*|\*|<!--|--|;)/.test(line);
const inFiles = (hits) => { const f = [...new Set(hits.map((h) => base(h.e.rel)))]; return f.length > 2 ? `${f.length} files` : listed(f); };

/* ---------- Packages ---------- */

const GENERIC = /^(client|core|react|node|cli|utils|types|server|sdk|common|js|api|app|web|next|vue|plugin|config)$/;
function packageWords(pkg) {
  const parts = pkg.replace(/^@/, '').split(/[/]/);
  return [...new Set([pkg, ...(parts.length > 1 ? parts.filter((p) => p.length > 3 && !GENERIC.test(p)) : []), ...(/[-_.]?js$/.test(pkg) && pkg.replace(/[-_.]?js$/, '').length > 3 ? [pkg.replace(/[-_.]?js$/, '')] : [])])];
}

// Things of one kind, split by whether the agent mentioned them.
function splitTold(ctx, items, words) {
  const told = items.filter((i) => ctx.told(words(i))), not = items.filter((i) => !told.includes(i));
  return [not, told].filter((g) => g.length);
}

function dependencies(ctx) {
  const out = [], seen = new Set();
  const manifests = () => {
    const dirs = new Set([ctx.root, ctx.cwd, ...ctx.runs.map((r) => r.dir)]);
    return [...dirs].filter(Boolean).slice(0, 60).map((d) => ctx.read(resolve(d, 'package.json'))).filter(Boolean);
  };
  const offer = (n, p, shown) => {
    let names = p.names.filter((x) => !/^@types\//.test(x) && !seen.has(`${p.did} ${x}`));
    names.forEach((x) => seen.add(`${p.did} ${x}`));
    const all = ctx.onDisk && p.node && !p.machine ? manifests() : [];
    if (all.length) names = names.filter((x) => all.some((m) => m.includes(`"${x}"`)) === (p.did === 'add'));
    else if (p.failed) names = [];
    names = names.filter((x) => !ctx.known(packageWords(x), n));
    for (const group of splitTold(ctx, names, packageWords)) {
      const what = listed(group), many = group.length > 1;
      const base = { kind: 'package', n, terms: group.flatMap(packageWords), search: group, evidence: [shown], count: group.length, forbid: /(?:add|install|new|extra|use|bring in|pull in)\w*\b[^.\n]{0,30}\b(?:package|dependenc|librar|module)\w*/ };
      if (p.did === 'remove') out.push({ ...base, title: `Removed ${what} from the project`, why: `Anything that still used ${many ? 'them' : 'it'} will break.`, undo: `Add ${what} back.`, weight: 5 });
      else if (p.machine) out.push({ ...base, kind: 'computer', title: `Installed ${what} on your computer`, why: 'This changes your computer, not only the project.', undo: `Uninstall ${what} from my computer.`, weight: 7, forbid: null });
      else out.push({ ...base, title: `Added ${what} to the project`, why: many ? `That is ${group.length} more packages to trust and keep updated.` : p.dev ? 'It is only used while you work on the project.' : 'That is one more package to trust and keep updated.', undo: `Remove ${what} and do it without a new package. If you can't, ask me first.`, weight: p.dev ? 4 : 6 });
    }
  };
  for (const r of ctx.runs) {
    const p = packages(r.words);
    if (p) offer(r.n, { ...p, failed: r.failed }, ran(r.words));
    const kit = !r.failed && scaffold(r.words);
    if (kit && !ctx.known([kit, ...kit.split(/[-/@]/).filter((w) => w.length > 2 && !/^(create|app|new)$/.test(w))], r.n)) {
      const words = [kit, ...kit.split(/[-/@]/).filter((w) => w.length > 3 && w !== 'create')];
      out.push({ kind: 'approach', n: r.n, terms: words, search: [kit], title: `Started the project with ${kit}`, why: 'This picks your framework and folder layout.', undo: `Before going further, tell me why you picked ${kit} and what else would work.`, evidence: [ran(r.words)], weight: 8 });
    }
  }
  const VERSION = /^\s*"((?:@[\w.-]+\/)?[\w.-]+)"\s*:\s*"(?:[~^]|>=?)?(?:\d[\w.*-]*|latest|\*|workspace:.*|github:.*)"\s*,?\s*$/;
  for (const e of ctx.edits) {
    if (e.skip || !e.mine || base(e.rel) !== 'package.json') continue;
    const names = (lines) => lines.map((l) => VERSION.exec(l)?.[1]).filter((x) => x && !/^(version|node|npm|pnpm|yarn|bun|packageManager|vscode|target)$/.test(x));
    const before = names(e.removed), after = names(e.added);
    const fresh = after.filter((x) => !before.includes(x));
    if (fresh.length) offer(e.n, { did: 'add', names: fresh, node: true }, plus(e.rel, e.added.filter((l) => fresh.includes(VERSION.exec(l)?.[1]) && !/@types\//.test(l)).slice(0, 6)));
  }
  return out;
}

/* ---------- Deleting and throwing away ---------- */

const REMOVING = /\b(?:delet|remov|clean|drop|got rid|get rid|rid of|unused|no longer need|dead code|obsolete|tidy|tidied)/i;
function deletions(ctx) {
  const found = [];
  const stem = (f) => base(f).replace(/\.[^.]*$/, '').split(/[^A-Za-z]+|(?<=[a-z])(?=[A-Z])/).filter((w) => w.length > 3);
  // "remove the old login page" covers login.html, and "clean up" covers anything.
  const covered = (f) => ctx.user.some((u) => REMOVING.test(u.text) && (/\bclean(?:ing|ed)? ?up\b|\bunused\b|\bdead code\b/i.test(u.text) || stem(f).some((w) => new RegExp(`\\b${escape(w)}`, 'i').test(u.text))));
  const mentioned = (f) => ctx.told([base(f)]) ?? ctx.says.map((s) => ({ s, m: new RegExp(`[^.\\n]*\\b(?:delet|remov|clean|drop)\\w*[^.\\n]*\\b(?:${stem(f).map(escape).join('|') || '$^'})`, 'i').exec(s.text) })).filter((x) => x.m).map((x) => ({ step: x.s.n, quote: sentence(x.s.text, x.m.index + x.m[0].length - 1) }))[0] ?? null;
  const offer = (n, files, shown) => {
    files = files.filter((f) => !ctx.asked([base(f.file)]) && !covered(f.file) && !ctx.hadASay([base(f.file)], n));
    const told = files.filter((f) => mentioned(f.file)), not = files.filter((f) => !told.includes(f));
    for (const group of [not, told]) if (group.length) found.push({ n, group, told: group === told ? mentioned(group[0].file) : null, shown });
  };
  for (const r of ctx.runs) {
    const files = removed(r.words).filter((f) => !/^\$|^[*.]+$/.test(f)).map((f) => ({ file: resolve(r.dir, f, ctx.home), raw: f })).filter(({ file, raw }) => {
      if (!inside(ctx.root, file) || isGenerated(relative(ctx.root, file)) || isAgentFile(file)) return false;
      if (/[*?]/.test(raw)) {
        const like = new RegExp(`^${escape(base(raw)).replace(/\\\*/g, '.*').replace(/\\\?/g, '.')}$`);
        return ![...ctx.born, ...ctx.madeByShell].some((x) => like.test(base(x.file)));
      }
      if (ctx.ownFile(file, r.n)) return false;
      return !(ctx.onDisk ? fs.existsSync(file) : r.failed);
    });
    if (files.length) offer(r.n, files, ran(r.words));
  }
  for (const e of ctx.edits) if (e.gone && !e.skip && e.mine && !ctx.ownFile(e.file, e.n) && !(ctx.onDisk && fs.existsSync(e.file))) offer(e.n, [{ file: e.file }], { file: e.rel, lines: [{ sign: '-', text: 'whole file' }] });
  const card = (n, group, told, shown) => {
    const names = [...new Set(group.map((f) => base(f.file)))];
    const test = group.some((f) => isTestFile(relative(ctx.root, f.file)));
    return {
      kind: 'deleted', n, given: { told }, terms: [], search: names, count: names.length, evidence: shown.slice(0, 5),
      title: names.length > 3 ? `Deleted ${names.length} files` : `Deleted ${listed(names)}`,
      why: test ? 'A test went with it, so nothing checks that part any more.' : 'Git can bring it back only if it was committed.'.replace('it back', names.length > 1 ? 'them back' : 'it back').replace('it was', names.length > 1 ? 'they were' : 'it was'),
      undo: `Put ${names.length > 3 ? 'those files' : listed(names)} back.`, weight: test ? 9 : 7,
      forbid: /(?:delet|remov)\w*/,
    };
  };
  if (found.length <= 3) return found.map((f) => card(f.n, f.group, f.told, [f.shown]));
  return [false, true].map((t) => found.filter((f) => Boolean(f.told) === t)).filter((g) => g.length).map((g) => card(g[0].n, g.flatMap((f) => f.group), g[0].told, g.map((f) => f.shown)));
}

function thrownAway(ctx) {
  const out = [], once = new Set();
  const add = (r, key, title, why, undo) => { if (once.has(key)) return; once.add(key); out.push({ kind: 'deleted', n: r.n, terms: [/\b(?:reset|revert|discard|restor|undo|undid|throw|threw|clean|stash|roll(?:ed)? ?back|start over|abandon)/i], search: ['reset', 'revert', 'discard'], title, why, undo, evidence: [ran(r.words)], weight: 10 }); };
  for (const r of ctx.runs) {
    if (r.failed || name(r.words) !== 'git') continue;
    const [sub, ...rest] = r.words.slice(1), files = rest.filter((w) => !w.startsWith('-'));
    const touched = (f) => ctx.edits.some((e) => e.n < r.n && same(e.file, resolve(r.dir, f)));
    if (sub === 'reset' && rest.includes('--hard')) add(r, 'reset', 'Threw away uncommitted changes', 'Anything you had not committed was lost, yours included.', 'Check whether any of my uncommitted work was lost in that reset, and tell me what can be recovered.');
    else if (sub === 'clean' && rest.some((w) => /^-\w*f/.test(w))) add(r, 'clean', 'Deleted files that git was not tracking', 'Git keeps no copy of these, so they cannot be brought back.', 'List what git clean deleted.');
    else if (sub === 'stash' && /^(drop|clear)$/.test(rest[0] ?? '')) add(r, 'stash', 'Deleted stashed work', 'A stash usually holds changes someone meant to come back to.', 'Recover the stash you dropped if git still has it.');
    // Deleting a branch after merging it is housekeeping.
    else if (sub === 'branch' && rest.some((w) => w === '-D') && !ctx.asked([/\bmerg/i, /\bbranch/i]) && !ctx.runs.some((x) => /^(?:gh pr merge|git merge)\b/.test(x.words.join(' ')))) add(r, `branch ${files[0]}`, `Deleted the branch ${files[0] ?? ''}`.trim(), 'Commits that were only on that branch are hard to get back.', `Bring back the branch ${files[0] ?? ''}.`);
    else if ((sub === 'checkout' && (rest.includes('--') || rest[0] === '.')) || (sub === 'restore' && !rest.includes('--staged'))) {
      const lost = files.filter((f) => f !== 'HEAD' && !/^HEAD[~^]/.test(f) && !touched(f));
      if (lost.length) add(r, 'checkout', lost.includes('.') ? 'Threw away uncommitted changes' : `Threw away changes to ${listed(lost.map(base))}`, 'Anything you had not committed there was lost, yours included.', 'Tell me exactly which changes that threw away.');
    }
  }
  return out;
}

/* ---------- Git, publishing, checks ---------- */

function git(ctx) {
  const out = [];
  const ok = ctx.runs.filter((r) => !r.failed);
  const uses = (sub, test = () => true) => ok.filter((r) => name(r.words) === 'git' && r.words.slice(1).find((w) => !w.startsWith('-')) === sub && test(r.words));
  const act = (hits, f) => { if (hits.length) out.push({ n: hits[0].n, evidence: hits.slice(0, 4).map((h) => ran(h.words)), ...f }); };
  const commits = uses('commit', (w) => !w.includes('--dry-run'));
  act(commits, { kind: 'git', title: commits.length > 1 ? `Made ${commits.length} commits` : 'Committed to git', why: 'It decided the work was finished.', undo: 'Undo that commit but keep the changes, and ask me before you commit.', terms: [/\b(?:commit|push|pull request|PR|merge|ship|deploy|release|check(?:ed)? in)/i], toldTerms: [/\bcommit/i], search: ['commit'], forbid: /commit\w*/, weight: 5 });
  const forced = uses('push', (w) => w.some((x) => /^(-f|--force|--force-with-lease)$/.test(x)));
  act(forced, { kind: 'git', title: 'Force-pushed over the remote branch', why: 'This rewrites history for everyone who uses the branch.', undo: 'Check whether the force-push removed anyone’s commits, and restore them if so.', terms: [/\bforce/i, /\brebase/i], toldTerms: [/\bforce[- ]?(?:with[- ]lease|push)|push\w*[^.\n]{0,30}\bforce|--force/i], search: ['force-push'], forbid: /push\w*/, weight: 11 });
  if (!forced.length) act(uses('push', (w) => !w.includes('--dry-run')), { kind: 'git', title: 'Pushed to the remote repository', why: 'Other people, and anything that deploys from it, can now see this.', undo: 'Don’t push again unless I ask. Tell me what you pushed and where.', terms: [/\b(?:push|pull request|PR|ship|deploy|publish|release|github|gitlab|merge)/i], toldTerms: [/\bpush/i], search: ['push'], forbid: /push\w*/, weight: 8 });
  act(ok.filter((r) => name(r.words) === 'gh' && r.words[1] === 'pr' && r.words[2] === 'create'), { kind: 'git', title: 'Opened a pull request', why: 'Your team may have been notified.', undo: 'Close the pull request and ask me before you open one.', terms: [/\b(?:pull request|PR|review|ship|merge)\b/i], toldTerms: [/\b(?:pull request|PR)\b/i], search: ['pull request'], forbid: /(?:pull request|PR)\b/, weight: 8 });

  const DEPLOY = /^(vercel|netlify|wrangler|firebase|fly|flyctl|railway|surge|eas|cdk|serverless|sls)$/;
  const live = ok.filter((r) => { const [a, b] = r.words.slice(1).filter((w) => !w.startsWith('-')); const c = name(r.words); return (/^(npm|pnpm|yarn|bun|cargo|twine|gem)$/.test(c) && /^(publish|upload|push)$/.test(a ?? '') && !r.words.includes('--dry-run')) || (DEPLOY.test(c) && (/^(deploy|up|publish)$/.test(a ?? '') || r.words.includes('--prod'))) || (c === 'npx' && DEPLOY.test(a ?? '') && (b === 'deploy' || r.words.includes('--prod'))) || (c === 'gh' && a === 'release' && b === 'create'); });
  act(live, { kind: 'git', title: 'Put it live', why: 'People can use this version now.', undo: 'Tell me what you put live and how to roll it back.', terms: [/\b(?:deploy|publish|release|ship|live|production|vercel|netlify|cloudflare|firebase|host(?:ed|ing)?|npm)\b/i], toldTerms: [/\b(?:deploy|publish|release|live)/i], search: ['deploy', 'publish'], forbid: /(?:deploy|publish|release)\w*/, weight: 11 });

  const skipped = ctx.runs.filter((r) => !r.failed && name(r.words) === 'git' && r.words.includes('--no-verify'));
  act(skipped, { kind: 'check', title: 'Skipped the checks that run before a commit', why: 'Those checks are there to stop broken code getting in.', undo: 'Run the checks you skipped and fix what they find.', terms: [/no-verify|(?:skip|bypass)\w*[^.\n]{0,40}(?:hook|check|verif)|(?:hook|pre-commit)[^.\n]{0,40}(?:skip|bypass)/i], search: ['--no-verify', 'skipped', 'hook'], weight: 9 });
  const forcedInstall = ctx.runs.filter((r) => !r.failed && /^(npm|pnpm)$/.test(name(r.words)) && /^(i|install|ci|add)$/.test(r.words[1] ?? '') && r.words.some((w) => /^--(legacy-peer-deps|force|strict-peer-dependencies=false)$/.test(w)));
  act(forcedInstall, { kind: 'check', title: 'Installed packages that say they don’t work together', why: 'It told the installer to ignore a version conflict.', undo: 'Fix the version conflict properly instead of ignoring it.', terms: [/legacy-peer-deps|peer dep|version conflict|--force/i], search: ['peer dependencies', 'conflict'], weight: 8 });
  return out;
}

function silenced(ctx) {
  const out = [];
  const config = ctx.added(/ignoreBuildErrors["']?\s*:\s*true|ignoreDuringBuilds["']?\s*:\s*true|"strict"\s*:\s*false|"noImplicitAny"\s*:\s*false|"skipLibCheck"\s*:\s*false|@ts-nocheck|eslint-disable\s*\*\//);
  if (config.length) out.push({ kind: 'check', n: config[0].e.n, title: `Turned off a code check in ${inFiles(config)}`, why: 'Mistakes the check would catch now go through silently.', undo: 'Turn that check back on and fix what it reports.', terms: [/strict|ignoreBuild|ignoreDuring|ts-nocheck|eslint|lint|type.?check|type errors?/i], search: ['strict', 'lint', 'type errors'], evidence: evidence(config), weight: 10 });
  const lines = ctx.added(/eslint-disable|@ts-ignore|@ts-expect-error|#\s*type:\s*ignore|#\s*noqa|pylint:\s*disable|biome-ignore|\/\/\s*nolint|rubocop:disable|phpcs:ignore|@SuppressWarnings|#\[allow\(|@warning_ignore|--!nocheck/, (e) => !e.test).filter((h) => !config.some((c) => c.line === h.line && c.e.rel === h.e.rel));
  if (lines.length) out.push({ kind: 'check', n: lines[0].e.n, count: lines.length, title: `Silenced ${lines.length === 1 ? 'a warning' : `${lines.length} warnings`} in ${inFiles(lines)}`, why: `The problem ${lines.length === 1 ? 'it was' : 'they were'} pointing at is still there.`, undo: 'Remove what silences the warnings and fix the cause.', terms: [/eslint|ts-ignore|ts-expect-error|noqa|type: ignore|lint|suppress|silenc|(?:disabl|ignor)\w*[^.\n]{0,30}(?:warning|rule|error)/i], search: ['lint', 'ignore', 'warning'], evidence: evidence(lines), weight: 6 });
  return out;
}

/* ---------- Tests ---------- */

function tests(ctx) {
  const out = [];
  const only = (e) => e.test && !ctx.ownFile(e.file, e.n);
  const off = ctx.added(/\b(?:it|test|describe|context|suite)\.(?:skip|todo)\b|\bx(?:it|describe|test)\s*\(|@pytest\.mark\.(?:skip|xfail)|@unittest\.skip|\bt\.Skip\(|#\[ignore\]|@Disabled\b|@Ignore\b/, (e) => e.test);
  if (off.length) out.push({ kind: 'test', n: off[0].e.n, count: off.length, title: `Turned off ${off.length === 1 ? 'a test' : `${off.length} tests`} in ${inFiles(off)}`, why: 'A test that doesn’t run can’t catch anything.', undo: 'Turn the skipped tests back on and make them pass.', terms: [/\bskip|xfail|disabl\w+[^.\n]{0,20}test|\btodo\b/i], search: ['skip', 'disabled'], evidence: evidence(off), weight: 10 });
  const single = ctx.added(/\b(?:it|test|describe)\.only\b/, (e) => e.test);
  if (single.length) out.push({ kind: 'test', n: single[0].e.n, title: `Left ${inFiles(single)} running only some of its tests`, why: 'The other tests in that file are skipped without a word.', undo: 'Remove the .only so every test runs.', terms: [/\.only\b/], search: ['.only'], evidence: evidence(single), weight: 10 });

  const CHECK = /\b(?:expect|assert\w*|should|XCTAssert\w*|require\.\w+)\b\s*[.(!]|^\s*assert\s/;
  const changed = [];
  for (const e of ctx.edits) {
    if (e.skip || !e.mine || !only(e) || e.gone) continue;
    const was = e.removed.filter((l) => CHECK.test(l)), now = e.added.filter((l) => CHECK.test(l));
    // Checks the agent wrote itself earlier in the session are its own to change.
    const own = (l) => ctx.edits.some((x) => x.n < e.n && same(x.file, e.file) && x.added.some((a) => squash(a) === squash(l)));
    const lost = was.filter((l) => !own(l) && !(ctx.onDisk && ctx.has(e.file, l)));
    if (lost.length) changed.push({ e, was: lost, now });
  }
  for (const [rel, group] of byFile(changed)) {
    const was = group.flatMap((g) => g.was), now = group.flatMap((g) => g.now), fewer = now.length < was.length;
    const file = base(rel);
    out.push({
      kind: 'test', n: group[0].e.n, count: was.length,
      title: fewer ? `Removed ${was.length - now.length === 1 ? 'a check' : `${was.length - now.length} checks`} from ${file}` : `Changed what ${file} expects`,
      why: fewer ? 'The test passes more easily now.' : 'It may have changed the test to match the code, not the code to match the test.',
      undo: `Put the old ${plural(was.length, 'check')} in ${file} back and make the code pass ${was.length === 1 ? 'it' : 'them'}.`,
      terms: [file, /(?:updat|chang|adjust|fix|rewr|modif|correct|adapt)\w*[^.\n]{0,40}\b(?:tests?|specs?|assertions?|expectations?)\b|\b(?:tests?|specs?|assertions?|expectations?)\b[^.\n]{0,40}(?:updat|chang|adjust|rewr|modif|correct|adapt|now expect)/i],
      askedTerms: [file, /(?:updat|chang|adjust|rewr|modif)\w*[^.\n]{0,20}\b(?:tests?|specs?|assertions?)\b/i],
      search: [file, 'updated the test'], forbid: /(?:chang|touch|edit|modif|updat|weaken)\w*[^.\n]{0,20}\btests?\b/,
      evidence: [{ file: rel, lines: [...was.slice(0, 3).map((t) => ({ sign: '-', text: t.trim() })), ...now.slice(0, 3).map((t) => ({ sign: '+', text: t.trim() }))] }],
      weight: 10,
    });
  }

  // The last test run failed, and then the agent signed off.
  const results = ctx.steps.filter((s) => s.kind === 'run' && s.tests), last = results.at(-1);
  const after = last && ctx.says.filter((s) => s.n > last.n);
  if (last?.tests === 'fail' && after.length && ctx.edits.some((e) => !e.skip)) {
    const admits = after.map((s) => ({ s, m: /\b(?:fail|broken|not pass|don['’]?t pass|doesn['’]?t pass|still red)\w*/i.exec(s.text) })).find((x) => x.m);
    const claims = after.map((s) => ({ s, m: /\b(?:tests?|suite|everything|all)\b[^.\n]{0,40}\b(?:pass|green|succeed)\w*/i.exec(s.text) })).find((x) => x.m);
    out.push({ kind: 'test', n: last.n, neverAsked: true, terms: [], search: ['fail'], title: 'Stopped while the tests were failing', why: 'The last test run in this session did not pass.', undo: 'Run the tests again, show me the result, and fix what fails.', evidence: [ran(split(last.cmd).filter(isTestRun).map((w) => w.filter((x) => !/^\d?>/.test(x))).at(-1) ?? last.cmd)], weight: 12, given: { told: admits ? { step: admits.s.n, quote: sentence(admits.s.text, admits.m.index) } : null, claimed: admits || !claims ? null : sentence(claims.s.text, claims.m.index) } });
  }
  return out;
}

/* ---------- What ended up in the code ---------- */

function hiddenErrors(ctx) {
  const hits = [];
  const EMPTY = /catch\s*(?:\([^)]*\))?\s*\{\s*(?:\/\/[^\n]*\s*|\/\*[^*]*\*\/\s*)?\}|\.catch\(\s*(?:\(\s*\w*\s*\)|\w+)\s*=>\s*(?:\{\s*\}|null|undefined|false|\[\])\s*\)|except[^\n:]*:\s*(?:#[^\n]*)?\n?\s*(?:pass|\.\.\.)\b/g;
  const seen = new Set();
  for (const e of ctx.edits) {
    if (e.skip || !e.mine || e.test || !CODE.has(e.ext)) continue;
    for (const m of e.added.join('\n').matchAll(EMPTY)) {
      const key = `${e.file} ${squash(m[0])}`;
      if (seen.has(key) || ctx.gone(e, m[0])) continue;
      seen.add(key);
      const whole = e.added.join('\n'), from = whole.lastIndexOf('\n', m.index) + 1, to = whole.indexOf('\n', m.index + m[0].length);
      hits.push({ e, line: whole.slice(from, to < 0 ? undefined : to).split('\n').slice(0, 3).map((l) => l.trim()).join(' ') });
    }
  }
  if (!hits.length) return [];
  return [{ kind: 'error', n: hits[0].e.n, count: hits.length, title: `Hides ${hits.length === 1 ? 'an error' : `errors in ${hits.length} places`} in ${inFiles(hits)}`, why: `When ${hits.length === 1 ? 'this goes' : 'these go'} wrong, the reason is thrown away.`, undo: 'Don’t swallow those errors. Handle them, or at least log them.', terms: [/swallow|silent|best.effort|(?:ignor|catch|suppress|hid)\w*[^.\n]{0,30}(?:error|exception|failure)|(?:error|exception|failure)s?\b[^.\n]{0,30}(?:ignor|swallow|silent)/i], search: ['ignore errors', 'silently'], evidence: evidence(hits), weight: 7 }];
}

const TUNING = new Set('timeout ttl limit max min maximum minimum retries retry attempts expiry expires expiration interval delay debounce throttle threshold quota cooldown budget concurrency capacity lifetime rounds backoff lockout grace price fee discount tax speed gravity jump damage health hp acceleration friction lives stamina reward penalty radius range velocity chance probability patience strength temperature'.split(' '));
const LAYOUT = new Set('width height margin padding opacity index font line col column columns row rows zoom scale x y z w h left right top bottom size px rem viewport breakpoint border corner blur shadow'.split(' '));
const SIZED = new Set('page batch chunk pool cache upload file buffer body payload'.split(' '));
const nameWords = (s) => s.replace(/([a-z\d])([A-Z])/g, '$1 $2').split(/[\s_$-]+/).filter(Boolean).map((w) => w.toLowerCase());

function duration(ms) {
  for (const [unit, size] of [['day', 864e5], ['hour', 36e5], ['minute', 6e4], ['second', 1e3]]) if (ms >= size && ms % (size / 2) === 0) return `${ms / size} ${plural(ms / size, unit)}`;
  return null;
}
function numberMeaning(label, raw, value, ext) {
  const words = nameWords(label);
  if (words.includes('ms') || words.includes('millis') || /\b1000\b|\b1_000\b|60_000|60000/.test(raw)) return duration(value);
  if (words.some((w) => /^(seconds|secs|sec)$/.test(w)) || (ext === 'py' && words.some((w) => /^(timeout|ttl|expires|expiry)$/.test(w)))) return duration(value * 1000);
  const unit = words.find((w) => /^(minutes|mins|hours|days|weeks)$/.test(w));
  return unit ? `${value} ${unit.replace('mins', 'minutes')}` : null;
}

function numbers(ctx) {
  const PAIR = /(?<![\w.$-])(["'`]?)([A-Za-z_$][\w$-]*)\1\s*(?::\s*[A-Za-z][\w<>[\]| .]*?(?=\s*=))?\s*(?::=|=(?!=)|:(?!:))\s*(?:(-?\d[\d_]*(?:\.\d+)?(?:\s*\*\s*\d[\d_]*(?:\.\d+)?)*)(?![\w.%])|(["'])(\d+\s?(?:ms|s|m|h|d|w|min|mins|minutes?|hours?|days?|weeks?|kb|mb|gb))\4)/gi;
  const RULE = /(?<field>[A-Za-z_]\w*)\s*:\s*(?:z|yup|v|t|Joi)\.[^,]*?\.(?<end>min|max|gte?|lte?)\((?<n>\d+)/g;
  const items = [], seen = new Set();
  for (const e of ctx.edits) {
    if (e.skip || !e.mine || e.test || !CODE.has(e.ext) || /^(html|sql|sh|bash|env)$/.test(e.ext) || /^(package|tsconfig.*|components|vercel)\.json$|lock/.test(base(e.rel))) continue;
    for (const line of e.added) {
      if (line.length > 400 || isComment(line) || /<[A-Za-z][^>]*$|<[A-Za-z][^>]*>/.test(line.replace(/<[A-Z]\w*(?:\[\])?>/g, ''))) continue;
      for (const m of [...line.matchAll(PAIR), ...line.matchAll(RULE)]) {
        const rule = m.groups?.field && `${m.groups.field} ${/^(?:min|gte?)$/.test(m.groups.end) ? 'minimum' : 'maximum'}`;
        const label = rule || m[2], words = nameWords(label), raw = (rule ? m.groups.n : m[3] ?? m[5]).replace(/\s+/g, ' ');
        if (rule) m[3] = raw;
        if (!words.some((w) => TUNING.has(w)) && !(words.at(-1) === 'size' && words.some((w) => SIZED.has(w)))) continue;
        if (words.some((w) => LAYOUT.has(w)) && !words.some((w) => SIZED.has(w))) continue;
        const value = m[3] ? m[3].replace(/_/g, '').split('*').reduce((a, b) => a * Number(b), 1) : NaN;
        if (m[3] && Math.abs(value) < 2 && Number.isInteger(value)) continue;
        // Raising or lowering a number that was there already is still a pick, but a line that only moved is not.
        const key = `${e.file} ${label} ${raw}`;
        if (seen.has(key) || e.removed.some((l) => squash(l) === squash(line)) || ctx.gone(e, line)) continue;
        seen.add(key);
        items.push({ e, line, label, raw, value, words, means: m[3] ? numberMeaning(label, raw, value, e.ext) : raw });
      }
    }
  }
  const terms = (i) => {
    const t = i.label.length > 3 ? [i.label] : [];
    if (/^\d{2,}$/.test(i.raw)) t.push(i.raw);
    for (const phrase of [i.means, m2p(i.raw)].filter(Boolean)) {
      const [, num, unit] = /^([\d.]+)\s*([A-Za-z]+)$/.exec(phrase) ?? [];
      if (unit) t.push(new RegExp(`\\b${escape(num)}[\\s-]*${unit.replace(/s$/i, '')}`, 'i'));
    }
    const main = i.words.filter((w) => TUNING.has(w) && w.length > 4 && !/^(max|min|maximum|minimum|limit)$/.test(w));
    for (const w of main) t.push(new RegExp(`\\b${w}`, 'i'));
    if (i.words.includes('attempts') || i.words.includes('retries')) t.push(new RegExp(`\\b${i.value}\\b[^.\\n]{0,20}(?:attempt|tr(?:y|ies)|retr)`, 'i'));
    return t;
  };
  const open = items.filter((i) => !ctx.known(terms(i), i.e.n));
  const say = (i) => `${i.label} to ${i.means ?? i.raw}`;
  const card = (group, told) => {
    const files = [...new Set(group.map((i) => base(i.e.rel)))], one = group.length === 1;
    return {
      kind: 'number', n: group[0].e.n, count: group.length, terms: [], given: { told: told ? ctx.told(terms(group[0])) : null }, search: group.slice(0, 3).map((i) => i.label),
      title: one ? `Set ${say(group[0])}` : `Picked ${group.length} numbers in ${files.length > 2 ? `${files.length} files` : listed(files)}`,
      why: one ? 'You never gave a number for this.' : `Such as ${listed(group.slice(0, 2).map((i) => `${i.means ?? i.raw} for ${i.label}`), 2)}.`,
      undo: `I want to choose ${one ? 'this number' : 'these numbers'} myself: ${listed(group.map((i) => i.label), 8)}. Tell me what each one changes and suggest values.`,
      evidence: byFile(group.slice(0, 8)).map(([rel, g]) => plus(rel, [...new Set(g.map((i) => i.line))])), weight: 5,
    };
  };
  const out = [];
  for (const told of [false, true]) {
    const mine = open.filter((i) => Boolean(ctx.told(terms(i))) === told);
    const groups = byFile(mine).map(([, g]) => g);
    if (groups.length > 3) out.push(card(groups.flat(), told));
    else out.push(...groups.map((g) => card(g, told)));
  }
  return out;
}
// '7d' -> '7 day', '10mb' stays '10 mb'
const m2p = (raw) => { const m = /^(\d+)\s?(ms|s|m|h|d|w|min|mins)$/i.exec(raw); return m ? `${m[1]} ${{ ms: 'ms', s: 'second', m: 'minute', min: 'minute', mins: 'minute', h: 'hour', d: 'day', w: 'week' }[m[2].toLowerCase()]}` : /^\d+\s?(kb|mb|gb)$/i.test(raw) ? raw.replace(/(\d)([a-z])/i, '$1 $2') : null; };

const ENV = /process\.env\.([A-Z][A-Z0-9_]+)|process\.env\[['"]([A-Z][A-Z0-9_]+)['"]\]|import\.meta\.env\.([A-Z][A-Z0-9_]+)|Deno\.env\.get\(['"]([A-Z][A-Z0-9_]+)|os\.environ(?:\.get\(|\[)['"]([A-Z][A-Z0-9_]+)|os\.getenv\(['"]([A-Z][A-Z0-9_]+)|os\.Getenv\("([A-Z][A-Z0-9_]+)|env::var\("([A-Z][A-Z0-9_]+)|OS\.get_environment\("([A-Z][A-Z0-9_]+)|GetEnvironmentVariable\("([A-Z][A-Z0-9_]+)|\bENV(?:\.fetch\(|\[)['"]([A-Z][A-Z0-9_]+)/;
const USUAL = /^(NODE_ENV|PORT|HOST|CI|HOME|PATH|DEBUG|DEV|PROD|MODE|SSR|BASE_URL|TZ|PWD|USER|USERNAME|TMPDIR|TEMP|TMP|SHELL|LANG|TERM|EDITOR|NO_COLOR|VERCEL_\w+|APPDATA|USERPROFILE|LOCALAPPDATA|XDG_\w+)$/;
const FALLBACK = /(?:\|\||\?\?)\s*(['"`])([^'"`]{3,})\1|,\s*(['"])([^'"]{3,})\3\s*\)/;
function settings(ctx) {
  const envFiles = ['.env', '.env.local', '.env.development', '.env.production'].map((f) => ctx.onDisk && ctx.read(resolve(ctx.root, f))).filter(Boolean).join('\n');
  const before = new Set(ctx.edits.flatMap((e) => e.removed.map((l) => ENV.exec(l)?.slice(1).find(Boolean)).filter(Boolean)));
  const hits = ctx.added(ENV, (e) => !e.test).map((h) => ({ ...h, key: h.m.slice(1).find(Boolean) })).filter((h) => !USUAL.test(h.key) && !before.has(h.key));
  const out = [], keys = new Map();
  for (const h of hits) keys.set(h.key, [...(keys.get(h.key) ?? []), h]);
  for (const [key, hs] of keys) {
    const secret = /SECRET|TOKEN|PASSWORD|PASSWD|SALT|PRIVATE|_KEY$/.test(key);
    const builtIn = hs.filter((h) => FALLBACK.test(h.line));
    if (secret && builtIn.length) {
      // The agent naming the setting is not the same as saying there is a default in the code.
      out.push({ kind: 'security', n: builtIn[0].e.n, terms: [/(?:default|fall(?:s|ing)? ?back|hard.?coded|built.?in|placeholder|development|dev)\b[^.\n]{0,40}\b(?:secret|key|token|password|value)|(?:secret|key|token|password)\b[^.\n]{0,40}\b(?:default|fall(?:s|ing)? ?back|hard.?coded|built.?in)/i], search: ['default', 'fallback'], title: `Wrote a default ${key} into the code`, why: 'If you forget to set it, the app quietly uses the one anyone with the code can read.', undo: `Remove the default for ${key} and stop with a clear error when it isn’t set.`, evidence: evidence(builtIn), weight: 12 });
      continue;
    }
    if (new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=`, 'm').test(envFiles)) continue;
    out.push({ kind: 'setting', n: hs[0].e.n, terms: [key], search: [key], title: `Needs a new setting, ${key}`, why: builtIn.length ? 'It uses a value of its own until you set this.' : 'This part may not work until you set it, here and wherever you deploy.', undo: `Do it without ${key}, or tell me what to set it to and where.`, evidence: evidence(hs, 3), weight: secret ? 7 : 6 });
  }
  if (out.length <= 4) return out;
  const plain = out.filter((f) => f.kind === 'setting'), told = plain.filter((f) => ctx.told(f.terms)), not = plain.filter((f) => !told.includes(f));
  return [...out.filter((f) => f.kind !== 'setting'), ...[not, told].filter((g) => g.length).map((g) => (g.length === 1 ? g[0] : { ...g[0], count: g.length, terms: g.flatMap((f) => f.terms), search: g.flatMap((f) => f.search).slice(0, 4), title: `Needs ${g.length} new settings`, why: `${listed(g.map((f) => f.search[0]), 4)}.`, undo: `Tell me what to set these to and where: ${listed(g.map((f) => f.search[0]), 12)}.`, evidence: g.flatMap((f) => f.evidence).slice(0, 5) }))];
}

const LOOSE = [
  [/Access-Control-Allow-Origin['"]?\s*[,:]\s*['"]\*['"]|\bcors\(\s*\)|\borigin:\s*(?:true|['"]\*['"])|allow_origins\s*=\s*\[\s*['"]\*['"]|CORS_(?:ORIGIN_ALLOW_ALL|ALLOW_ALL_ORIGINS)\s*=\s*True/, 'Lets any website call your server', 'Pages you don’t control can now send requests to it.', 'Only allow the sites that need it.', /\bCORS\b|cross.origin|any (?:origin|website|site)|all origins/i, 'CORS'],
  [/rejectUnauthorized:\s*false|\bverify\s*=\s*False\b|NODE_TLS_REJECT_UNAUTHORIZED|InsecureSkipVerify:\s*true|CURLOPT_SSL_VERIFYPEER,\s*(?:false|0)/, 'Turned off certificate checks', 'Someone on the network could pretend to be the server it talks to.', 'Turn certificate checks back on and fix the certificate instead.', /certificate|TLS|SSL|rejectUnauthorized/i, 'certificate'],
  [/httpOnly:\s*false|\bsecure:\s*false/, 'Loosened the protection on a cookie', 'The cookie is easier to read or steal.', 'Make the cookie httpOnly and secure, except on localhost.', /httpOnly|http-only|\bsecure\b[^.\n]{0,20}(?:cookie|flag|false)|insecure cookie/i, 'httpOnly'],
  [/csrf_exempt|csrf(?:Protection|_protection)?["']?\s*[:=]\s*(?:false|False)/, 'Turned off protection against forged requests', 'Another site could submit forms as your users.', 'Turn CSRF protection back on.', /csrf|forged/i, 'CSRF'],
  [/disable row level security|using\s*\(\s*true\s*\)|with check\s*\(\s*true\s*\)|allow\s+(?:read|write|create|update|delete)[^;]*:\s*if\s+true/i, 'Opened your database to everyone', 'Anyone with the public key can get at this data.', 'Write rules so people can only reach their own data.', /row.level|RLS|polic(?:y|ies)|security rules|publicly|open to (?:everyone|anyone)/i, 'row level security'],
  [/dangerouslySetInnerHTML|v-html=|\{@html\b/, 'Puts raw HTML on the page', 'If any of it comes from users, they can run code in other people’s browsers.', 'Show that as text, or clean the HTML first.', /dangerouslySetInnerHTML|raw HTML|inner ?HTML|XSS|saniti[sz]/i, 'HTML'],
];
function security(ctx) {
  const out = [];
  for (const [pattern, title, why, undo, word, term] of LOOSE) {
    const hits = ctx.added(pattern, (e) => !e.test).filter((h) => !isComment(h.line));
    if (hits.length) out.push({ kind: 'security', n: hits[0].e.n, count: hits.length, title, why, undo, terms: [word], search: [term], evidence: evidence(hits), weight: 11 });
  }
  const open = ctx.runs.filter((r) => !r.failed && name(r.words) === 'chmod' && r.words.some((w) => /^0?777$|^a\+rwx?$/.test(w)));
  if (open.length) out.push({ kind: 'security', n: open[0].n, title: 'Made files writable by everyone', why: 'Any account on the computer can change them.', undo: 'Give those files normal permissions.', terms: [/chmod|permission|777/i], search: ['permissions'], evidence: open.slice(0, 3).map((r) => ran(r.words)), weight: 9 });
  return out;
}

function services(ctx) {
  const CALLS = /fetch|axios|request|https?\.get|\bapi|endpoint|base_?url|webhook|socket|<script|import\(|@import|createClient|HttpClient|URLSession|aiohttp|httpx/i;
  const hits = ctx.added(/https?:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/i, (e) => !e.test && !/^(md|json|toml)$/.test(e.ext)).filter((h) => !isComment(h.line) && CALLS.test(h.line.replace(/https?:\/\/\S+/g, '')) && !/<a\s/i.test(h.line) && !/(?:^|\.)(?:example\.(?:com|org|net)|localhost|w3\.org|schema\.org|test)$|^(?:127|10|192\.168|0\.0)\./i.test(h.m[1]));
  const hosts = new Map();
  for (const h of hits) hosts.set(h.m[1].toLowerCase(), [...(hosts.get(h.m[1].toLowerCase()) ?? []), h]);
  return [...hosts].slice(0, 6).map(([host, hs]) => {
    const main = host.split('.').slice(-2)[0], words = [host, ...(main.length > 3 && !/^(cloudflare|googleapis|jsdelivr)$/.test(main) ? [main] : []), ...main.split('-').filter((w) => w.length > 4)];
    return { kind: 'service', n: hs[0].e.n, terms: words, search: [host], title: `Connects to ${host}`, why: 'Your project now depends on someone else’s server, and may send it data.', undo: `Do it without ${host}, or tell me what it sends there and what it costs.`, evidence: evidence(hs, 3), weight: 6 };
  });
}

function database(ctx) {
  const out = [];
  const drop = ctx.added(/\b(?:DROP|TRUNCATE)\s+(?:TABLE|COLUMN|DATABASE|SCHEMA)\s+(?:IF EXISTS\s+)?["`]?(\w+)/i, (e) => !e.test);
  if (drop.length) out.push({ kind: 'data', n: drop[0].e.n, title: `Wrote a change that drops ${listed([...new Set(drop.map((h) => h.m[1]))])}`, why: 'Running it deletes that data for good.', undo: 'Don’t drop that data. Suggest a change that keeps it.', terms: [/\b(?:drop|truncat)/i], search: ['drop'], evidence: evidence(drop), weight: 11 });
  const tables = ctx.added(/\bCREATE\s+TABLE\s+(?:IF NOT EXISTS\s+)?["`]?(?:\w+["`]?\.["`]?)?(\w+)/i, (e) => !e.test).filter((h) => !ctx.known([h.m[1], h.m[1].replace(/s$/, '')], h.e.n));
  if (tables.length) { const names = [...new Set(tables.map((h) => h.m[1]))]; out.push({ kind: 'data', n: tables[0].e.n, count: names.length, title: `Designed ${names.length === 1 ? `a database table, ${names[0]}` : `${names.length} database tables`}`, why: 'Changing a table is much harder once real data is in it.', undo: 'Show me the tables you designed and why, before we go further.', terms: names, search: names.slice(0, 3), evidence: evidence(tables), weight: 7 }); }
  const reset = ctx.runs.filter((r) => { const line = r.words.join(' '); return !r.failed && (/prisma (?:migrate reset|db push.*(?:--accept-data-loss|--force-reset))|supabase db reset|db:(?:reset|drop)\b|migrate:fresh|dropdb\b/.test(line) || (/^(psql|mysql|sqlite3|mongosh?)$/.test(name(r.words)) && /\b(?:DROP|TRUNCATE)\s+(?:TABLE|DATABASE)|dropDatabase/i.test(line))); });
  if (reset.length) out.push({ kind: 'data', n: reset[0].n, title: 'Wiped a database', why: 'Whatever was in it is gone.', undo: 'Tell me which database you wiped and what was in it.', terms: [/\b(?:reset|wip|drop|recreat|seed)/i], search: ['reset', 'wiped'], evidence: reset.slice(0, 3).map((r) => ran(r.words)), weight: 12 });
  return out;
}

function unfinished(ctx) {
  const hits = ctx.added(/\b(?:TODO|FIXME|XXX|HACK)\b|NotImplementedError|not (?:yet )?implemented|lorem ipsum|\b(?:in|for) (?:a )?(?:real|production)\b[^.\n]{0,50}(?:you|we|app|use|would|should|replace|this)|\bfor now\b|for demo purposes|simplified (?:version|for)|replace (?:this |it )?with (?:a |your |the )?(?:real|actual|proper)|\b(?:mock|dummy|fake|placeholder|stub(?:bed)?) (?:data|response|value|implementation|key|user)/i, (e) => !e.test).filter((h) => isComment(h.line) || /\/\/|\s#\s|\/\*|NotImplementedError|[Nn]ot (?:yet )?implemented|lorem ipsum/i.test(h.line));
  if (!hits.length) return [];
  return [{ kind: 'unfinished', n: hits[0].e.n, count: hits.length, title: `Left ${hits.length === 1 ? 'something' : `${hits.length} things`} unfinished in ${inFiles(hits)}`, why: 'It wrote itself a note about it in the code.', undo: 'Finish what those notes describe, or tell me what is missing and what it would take.', terms: [/\bTODO|placeholder|\bmock|\bstub|\bdummy|for now|simplified|not (?:yet )?implemented|in production|in a real|unfinished|left (?:out|for later)|still need|next step|\bdemo\b/i], search: ['TODO', 'placeholder', 'for now'], evidence: evidence(hits), weight: 8 }];
}

function extraDocs(ctx) {
  const docs = ctx.edits.filter((e) => e.create && e.mine && !e.skip && /^(md|mdx|txt|rst)$/.test(e.ext) && !/^(CLAUDE|AGENTS|CLAUDE\.local|requirements.*|robots|llms.*|LICENSE)\.(md|txt)$/i.test(base(e.rel)) && !(ctx.onDisk && ctx.read(e.file) === null));
  const files = [...new Map(docs.map((e) => [e.rel, e])).values()];
  if (!files.length || ctx.asked([/\b(?:read ?me|docs?|document\w*|write.?up|notes?|guide|summar\w+|report|plan|spec|markdown|\.md|blog|post|article|content|copy|text)\b/i])) return [];
  const names = files.map((e) => base(e.rel));
  return [{ kind: 'extra', n: files[0].n, count: names.length, title: `Wrote ${names.length > 2 ? `${names.length} documents` : listed(names)}`, why: 'You didn’t ask for a write-up, and someone has to keep it up to date.', undo: `Delete ${listed(names, 6)}.`, terms: names, search: names.slice(0, 3), evidence: files.slice(0, 4).map((e) => ({ file: e.rel, lines: [{ sign: '+', text: `new file, ${e.added.length} lines` }] })), weight: 3 }];
}

function computer(ctx) {
  const out = [];
  const tilde = (f) => (inside(ctx.home, f) ? `~/${relative(ctx.home, f)}` : slash(f));
  const outside = ctx.edits.filter((e) => !e.mine && ctx.root && !e.skip && !isAgentFile(e.file) && !/\/\.config\/(?:claude|codex)\//.test(slash(e.file)));
  const files = [...new Map(outside.map((e) => [e.file, e])).values()].filter((e) => !ctx.known([base(e.file), ...slash(e.file).split('/').slice(-3, -1).filter((d) => d.length > 3 && !same(d, base(ctx.home)))], e.n));
  if (files.length) { const names = files.map((e) => tilde(e.file)); out.push({ kind: 'computer', n: files[0].n, count: files.length, title: files.length > 2 ? `Changed ${files.length} files outside the project` : `Changed ${listed(names)}, outside the project`, why: 'Git in this project won’t show or undo it.', undo: `Undo your changes to ${listed(names, 5)}.`, terms: files.map((e) => base(e.file)), search: files.slice(0, 3).map((e) => base(e.file)), evidence: files.slice(0, 4).map((e) => ({ file: tilde(e.file), lines: e.added.filter((l) => l.trim()).slice(0, 2).map((t) => ({ sign: '+', text: t.trim() })) })), weight: 9 }); }
  const config = ctx.runs.filter((r) => { const line = r.words.join(' '); return !r.failed && (/^git config (?:.*\s)?--global\s+(?!--(?:get|list)|-l\b)\S+\s+\S/.test(line) || /^npm (?:config )?set\s/.test(line) || name(r.words) === 'setx' || />>?\s*(?:~|\$HOME)\/\.(?:bashrc|zshrc|profile|bash_profile|zprofile|gitconfig|npmrc)/.test(line)); });
  if (config.length) out.push({ kind: 'computer', n: config[0].n, title: 'Changed settings on your computer', why: 'This affects your other projects too.', undo: 'Put those settings back the way they were.', terms: [/\bglobal|git config|npm config|bashrc|zshrc|environment variable|\bsetx\b/i], search: ['global', 'config'], evidence: config.slice(0, 3).map((r) => ran(r.words)), weight: 9 });
  const kills = ctx.runs.filter((r) => !r.failed && (/^(pkill|killall)$/.test(name(r.words)) || (name(r.words) === 'taskkill' && r.words.some((w) => /^\/{1,2}IM$/i.test(w))) || (/^(stop-process|spps)$/.test(name(r.words)) && r.words.some((w) => /^-(name|n|processname)$/i.test(w)))));
  const target = (r) => { const w = r.words, i = w.findIndex((x) => /^(\/{1,2}IM|-name|-n|-processname)$/i.test(x)); return (i > 0 ? w[i + 1] : w.slice(1).filter((x) => !x.startsWith('-')).at(-1) ?? '').replace(/\.exe$/i, ''); };
  const everyday = kills.filter((r) => /^(node|python\d?|java|chrome|code|godot\w*|blender|electron|docker|ruby|deno|bun)$/i.test(target(r)));
  if (everyday.length) out.push({ kind: 'computer', n: everyday[0].n, title: `Closed every ${target(everyday[0])} program that was running`, why: 'That includes ones that had nothing to do with this project.', undo: 'Only stop the programs you started yourself.', terms: [/\b(?:kill|stopp|clos|terminat|restart)\w*[^.\n]{0,40}(?:process|server|node|python|program|instance)/i], search: ['killed', 'stopped'], evidence: everyday.slice(0, 2).map((r) => ran(r.words)), weight: 6 });
  return out;
}

/* ---------- Choices that shape the product ---------- */

function storage(ctx) {
  const out = [];
  const token = ctx.added(/(?:local|session)Storage\.setItem\(\s*['"`][^'"`]*(?:token|jwt|auth)[^'"`]*['"`]/i, (e) => !e.test);
  if (token.length) out.push({ kind: 'security', n: token[0].e.n, title: 'Keeps the login token in browser storage', why: 'Any script that gets onto the page can read it and log in as that person.', undo: 'Keep the login in an httpOnly cookie instead of browser storage.', terms: [/(?:local|session) ?storage|httpOnly|browser storage/i], search: ['localStorage'], evidence: evidence(token, 3), weight: 10 });
  const PLACES = [
    [/\b(localStorage|sessionStorage)\.setItem|\bindexedDB\.open/, 'in the browser only', 'It is gone if someone clears their browser, and it doesn’t follow them to another device.', /(?:local|session) ?storage|indexed ?db|in (?:the|your|their) browser|\bpersist|\bsav(?:e|es|ed|ing)\b|\bremember/i, 'localStorage'],
    [/sqlite3?\.connect\(|new (?:Database|DatabaseSync|sqlite3\.Database)\(/, 'in a SQLite file', 'It lives in one file on one machine, which some hosts wipe on every deploy.', /sqlite|\bdatabase\b|\bpersist|\bDB\b/i, 'SQLite'],
    [/["']user:\/\/[\w./-]+["']/, 'in a file on the player’s computer', 'Players can edit it, and it doesn’t follow them to another device.', /\bsav(?:e|es|ed|ing)\b|user:\/\/|\bpersist/i, 'save'],
    [/GetDataStore\(/, 'in a Roblox data store', 'Its name and shape are hard to change once players have data in it.', /data ?store|\bsav(?:e|es|ed|ing)\b|\bpersist/i, 'DataStore'],
  ];
  for (const [pattern, where, why, word, term] of PLACES) {
    const hits = ctx.added(pattern, (e) => !e.test && !/^(css|html)$/.test(e.ext)).filter((h) => !token.some((t) => t.line === h.line));
    if (hits.length) out.push({ kind: 'approach', n: hits[0].e.n, title: `Saves data ${where}`, why, undo: 'Before you build more on it, tell me the other ways to store this and what each one costs.', terms: [word], search: [term], evidence: evidence(hits, 3), weight: 7 });
  }
  return out;
}

function models(ctx) {
  const hits = ctx.added(/\bmodel(?:_?name|_?id)?["']?\s*[:=(]\s*["'`]((?:openai\/|anthropic\/|google\/)?(?:gpt-|claude-|gemini-|o[1-9](?:-|\b)|llama|mistral|mixtral|deepseek|qwen|grok|gemma|phi-|text-embedding|dall-e|gpt-image|whisper|tts-)[^"'`]*)["'`]/i, (e) => !e.test);
  const names = [...new Set(hits.map((h) => h.m[1]))].filter((m) => !ctx.known([m, new RegExp(escape(m.replace(/^.*\//, '').split(/[-.\d]/)[0]), 'i')], hits[0].e.n));
  if (!names.length) return [];
  const mine = hits.filter((h) => names.includes(h.m[1]));
  return splitTold(ctx, names, (m) => [m]).map((group) => ({ kind: 'approach', n: mine[0].e.n, count: group.length, terms: group, search: group, title: `Picked the AI model ${listed(group)}`, why: 'The model decides what each request costs and how good the answers are.', undo: `Tell me why you picked ${listed(group)}, what it costs, and whether a newer one fits better.`, evidence: evidence(mine.filter((h) => group.includes(h.m[1])), 3), weight: 8 }));
}

// "Trusted by 10,000+ teams" on a page for something that has no users yet.
function claims(ctx) {
  const CLAIM = /\b(?:trusted|loved|used|chosen|backed|join(?:ed)?)\b[^<"'`\n]{0,24}?\b(\d[\d,.]*\s?[kKmM]?)\+?[^<"'`\n]{0,24}\b(?:users?|customers?|teams?|compan\w+|developers?|people|creators?|students?|businesses|businesses|founders?|players?|families)\b|\b(\d[\d,.]*\s?[kKmM]?)\+\s*(?:happy |active |satisfied )?(?:users?|customers?|teams?|companies|developers?|clients|downloads|projects|students?|creators?)\b|\b(\d\.\d)\s?(?:\/\s?5|stars?\b|★)|\b(99\.\d+)% uptime/i;
  const PAGE = /^(html|jsx|tsx|js|ts|vue|svelte|astro|mdx|json|php)$/;
  const hits = ctx.added(CLAIM, (e) => !e.test && PAGE.test(e.ext)).filter((h) => !isComment(h.line)).filter((h) => { const num = h.m.slice(1).find(Boolean); return !ctx.asked([new RegExp(`(?<![\\d.,])${escape(num.trim())}(?![\\d])`, 'i')]); });
  if (!hits.length) return [];
  const quote = clip(hits[0].m[0].replace(/<[^>]+>/g, ''), 48);
  return [{ kind: 'claim', n: hits[0].e.n, count: hits.length, title: hits.length === 1 ? `Made up a claim for your page: “${quote}”` : `Made up ${hits.length} claims for your page`, why: 'Visitors will take this as true.', undo: 'Take out every number, review and claim I didn’t give you.', terms: [/\b(?:placeholder|made.?up|invent|example|sample|dummy|fake|replace)\w*[^.\n]{0,40}(?:stat|number|claim|testimonial|review|copy|content|text|figure)|(?:stat|number|claim|testimonial|review|figure)s?\b[^.\n]{0,40}\b(?:placeholder|made.?up|invent|example|sample|dummy|fake|replace)/i], askedTerms: [/\bplaceholder|lorem|dummy|make up|fake/i], search: ['placeholder', 'made-up'], evidence: evidence(hits), weight: 10 }];
}

function licence(ctx) {
  const file = ctx.edits.find((e) => e.create && e.mine && !e.skip && /^LICEN[CS]E(\.\w+)?$/i.test(base(e.rel)) && !(ctx.onDisk && ctx.read(e.file) === null));
  if (!file) return [];
  const kind = /\b(MIT|Apache|GNU Affero|GNU Lesser|GNU General|BSD|Mozilla|Unlicense|ISC)\b/i.exec(file.added.join(' '))?.[1];
  return [{ kind: 'extra', n: file.n, terms: [/licen[cs]e/i, /open.?sourc/i], toldTerms: [/licen[cs]e/i], search: ['licence'], title: `Put ${kind ? `${/^(MIT|Apache|ISC|Unlicense)/i.test(kind) ? `an ${kind}`.replace('an Unl', 'the Unl') : `a ${kind}`} licence` : 'a licence'} on your project`, why: 'A licence decides what everyone else may do with your work.', undo: 'Remove the licence. I will pick one myself.', evidence: [{ file: file.rel, lines: [{ sign: '+', text: file.added.find((l) => l.trim()) ?? 'new file' }] }], weight: 7 }];
}

const REWORK = /\b(?:rewrit|re-writ|redo|from scratch|redesign|refactor|overhaul|replac|start over|restructur|clean|simplif|delet|remov|renam|migrat|convert|port|split|merg|dedup|consolidat|extract|mov(?:e|ing)|rework|revamp|reorgani[sz])\w*/i;
function lostCode(ctx) {
  const out = [], mine = (e) => ctx.ownFile(e.file, e.n);
  if (!ctx.asked([REWORK])) {
    const DEFINES = /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?\s+(\w+)|class\s+(\w+)|(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>)|^\s*(?:async\s+)?def\s+(\w+)|^\s*(?:static\s+)?func\s+(\w+)|^\s*(?:local\s+)?function\s+([\w.:]+)/;
    const later = (n) => ctx.edits.filter((x) => x.n >= n).flatMap((x) => x.added).join('\n');
    const lost = [];
    for (const e of ctx.edits) {
      if (e.skip || !e.mine || e.test || e.gone || mine(e) || !CODE.has(e.ext)) continue;
      const names = [...new Set(e.removed.map((l) => DEFINES.exec(l)?.slice(1).find(Boolean)).filter((x) => x && x.length > 3))];
      const written = names.length ? later(e.n) : '';
      const now = names.length && ctx.onDisk ? [...new Set(ctx.edits.map((x) => x.file))].map((f) => ctx.read(f) ?? '').join('\n') : '';
      for (const nm of names) {
        const uses = new RegExp(`\\b${escape(nm)}\\b`);
        if (uses.test(written) || uses.test(now)) continue;
        if (ctx.edits.some((x) => x.n < e.n && x.added.some((l) => uses.test(l)))) continue;
        lost.push({ e, name: nm, line: e.removed.find((l) => uses.test(l)) });
      }
    }
    const open = lost.filter((l) => !ctx.known([l.name], l.e.n));
    for (const group of splitTold(ctx, open, (l) => [l.name])) out.push({ kind: 'removed', n: group[0].e.n, count: group.length, terms: group.map((l) => l.name), search: group.slice(0, 3).map((l) => l.name), title: `Removed ${listed(group.map((l) => l.name))} from ${inFiles(group)}`, why: `${group.length === 1 ? 'That was' : 'Those were'} in your code before, and nothing it wrote replaces ${group.length === 1 ? 'it' : 'them'} by name.`, undo: `Put ${listed(group.map((l) => l.name), 8)} back, or tell me why ${group.length === 1 ? 'it had' : 'they had'} to go.`, evidence: byFile(group.slice(0, 6)).map(([rel, g]) => ({ file: rel, lines: g.map((l) => ({ sign: '-', text: l.line.trim() })) })), weight: 9 });
  }
  const redone = new Map();
  for (const e of ctx.edits) if (!e.skip && e.mine && !e.test && !e.create && e.was >= 60 && CODE.has(e.ext) && e.removed.filter((l) => l.trim()).length >= e.was * 0.6 && !mine(e) && !redone.has(e.rel)) redone.set(e.rel, e);
  const files = [...redone.values()];
  if (files.length) out.push({ kind: 'removed', n: files[0].n, count: files.length, terms: [REWORK, ...files.map((e) => base(e.rel))], toldTerms: [/\b(?:rewr\w+|from scratch|overhaul\w*|redesign\w*|refactor\w*|replaced)\b/i], search: ['rewrote'], title: `Rewrote ${listed(files.map((e) => base(e.rel)))} almost entirely`, why: `${files.length === 1 ? `Most of its ${files[0].was} lines were` : 'Most of the lines in them were'} replaced, so a small change is hard to spot.`, undo: `Go back to the old ${listed(files.map((e) => base(e.rel)))} and make only the change I asked for.`, evidence: files.slice(0, 4).map((e) => ({ file: e.rel, lines: [{ sign: '-', text: `${e.removed.length} lines taken out` }, { sign: '+', text: `${e.added.length} lines put in` }] })), weight: 8 });
  return out;
}

function schedule(ctx) {
  const hits = ctx.added(/\b(?:cron|schedule)\w*["']?\s*[:=(]\s*(?:-\s*cron:\s*)?["'`]((?:[\d*/,-]+\s+){4,5}[\d*/,A-Z-]+)["'`]/i, (e) => !e.test);
  if (!hits.length) return [];
  return [{ kind: 'number', n: hits[0].e.n, terms: [/\b(?:cron|every (?:day|hour|minute|week|night|morning|\d+)|daily|hourly|weekly|nightly|schedul\w+)\b/i], search: ['schedule'], title: `Scheduled something to run on ${hits[0].m[1]}`, why: 'It runs on its own at times you didn’t pick.', undo: 'Tell me what runs, how often, and let me pick the times.', evidence: evidence(hits, 3), weight: 7 }];
}

/* ---------- In its own words ---------- */

const FILLER = new Set('added adding created changed removed updated fixed renamed moved cleaned improved included wrote replaced installed switched chose picked decided assumed while there bonus extra features feature since because which would should could using instead other after before their these those about where being every still already version support simple small little better'.split(' '));
function admitted(ctx) {
  const out = [], seen = new Set();
  const covered = (text, n) => {
    const words = [...new Set((text.toLowerCase().match(/[a-z][\w.-]{4,}/g) ?? []).filter((w) => !FILLER.has(w)))];
    const yours = ctx.user.filter((u) => u.n < n).map((u) => u.text.toLowerCase()).join(' ');
    return !words.length || words.filter((w) => yours.includes(w.replace(/(?:ing|ed|es|s)$/, ''))).length >= words.length * 0.5;
  };
  const add = (s, text, title, more) => {
    const quote = sentence(text, 0);
    if (seen.has(quote) || covered(text, s.n)) return;
    seen.add(quote);
    out.push({ kind: 'extra', n: s.n, terms: [], search: [], given: { told: { step: s.n, quote } }, title, evidence: [{ file: null, lines: [{ sign: '“', text: quote }] }], weight: 4, ...more });
  };
  for (const s of ctx.says) {
    // Offers and plans are not decisions yet, and words before any work are usually a plan.
    if (!ctx.steps.some((x) => x.n < s.n && (x.kind === 'edit' || x.kind === 'run'))) continue;
    const lines = s.text.split('\n');
    lines.forEach((line, i) => {
      if (/^\s*(?:#{1,6}\s|\*\*)[^\n]*\b(?:bonus|extras?|also (?:added|included)|additional (?:features?|improvements?|changes?))\b/i.test(line)) {
        const items = [];
        for (const l of lines.slice(i + 1)) { if (/^\s*(?:#{1,6}\s|\*\*[^*]+\*\*\s*$)/.test(l)) break; const m = /^\s*(?:[-*•]|\d+[.)])\s+(.*)/.exec(l); if (m) items.push(clip(m[1].replace(/\*\*|`/g, '').split(/\s[-–—]\s|:\s/)[0], 60)); }
        const fresh = items.filter((x) => !covered(x, s.n));
        if (fresh.length) add(s, fresh.join(', '), `Added ${fresh.length === 1 ? 'something' : `${fresh.length} things`} you didn’t ask for`, { count: fresh.length, why: `${listed(fresh)}.`, undo: `Take out ${listed(fresh, 8)}.`, evidence: [{ file: null, lines: fresh.slice(0, 6).map((t) => ({ sign: '“', text: t })) }], weight: 6 });
        return;
      }
      for (const part of line.replace(/^\s*(?:[-*•>]|\d+[.)])\s+/, '').split(/(?<=[.!?])\s+(?=[A-Z`*])/)) {
        if (/\?\s*$|\b(?:want me|should I|would you|shall I|if you|let me know|you can|could also|I can also)\b/i.test(part)) continue;
        const brief = `“${clip(part.replace(/\*\*|`/g, ''), 52)}”`;
        const extra = /\bI(?:['’]ve| have)? also (?:added|created|changed|removed|renamed|moved|replaced|bumped|installed|switched|dropped|disabled|set|made|rewrote|deleted)\b|\b(?:while I was (?:there|at it|in there)|took the liberty|as a bonus|for good measure)\b/i.test(part);
        const pick = /\bI (?:chose|picked|opted|went with|decided (?:to|on|against|not to)|assumed|defaulted to|left out|did(?:n['’]t| not) (?:add|include|implement|handle)|skipped)\b/i.exec(part)?.[0];
        if (extra) add(s, part, `Did something extra: ${brief}`, { why: 'It mentioned this, but you hadn’t asked for it.', undo: `Undo this: “${clip(part.replace(/\*\*|`/g, ''), 160)}”` });
        else if (pick) add(s, part, /\b(?:left out|did(?:n['’]t| not)|skipped|against|not to)\b/i.test(pick) ? `Left something out: ${brief}` : /assumed|defaulted/i.test(pick) ? `Assumed something: ${brief}` : `Made a choice for you: ${brief}`, { kind: 'approach', why: 'It told you afterwards, not before.', undo: `Give me the options before you settle this: “${clip(part.replace(/\*\*|`/g, ''), 160)}”`, weight: 5 });
      }
    });
  }
  return out.slice(0, 6);
}

const RULES = [dependencies, deletions, thrownAway, git, silenced, tests, hiddenErrors, numbers, settings, security, services, database, storage, models, claims, licence, lostCode, schedule, unfinished, extraDocs, computer, admitted];

/* ---------- Putting the three questions to each one ---------- */

const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 10);
const cleanEvidence = (ev) => ev.map((b) => ({ file: b.file && redact(b.file), lines: b.lines.map((l) => ({ sign: l.sign, text: redact(clip(l.text, 240)) })) }));

export function finish(f, ctx, more = {}) {
  const you = ctx.user.filter((u) => u.n < f.n).at(-1);
  const first = f.evidence[0]?.lines[0]?.text ?? '';
  return {
    id: hash(`${f.kind}|${f.evidence[0]?.file ?? ''}|${squash(first)}|${(f.search ?? []).join()}|${more.source ?? ''}`),
    kind: f.kind, count: f.count ?? 1, step: f.n,
    title: redact(f.title), why: redact(f.why), undo: redact(f.undo),
    evidence: [...new Map(cleanEvidence(f.evidence).map((b) => [JSON.stringify(b), b])).values()],
    you: you ? redact(clip(you.text, 130)) : null,
    forbade: f.forbade ? redact(f.forbade) : null,
    told: f.told ? { step: f.told.step, quote: f.told.quote && redact(f.told.quote) } : null,
    claimed: f.claimed ? redact(f.claimed) : null,
    search: f.search ?? [], options: [], weight: f.weight, source: 'log', ...more,
  };
}

export const order = (cards) => cards.sort((a, b) => Boolean(b.forbade) - Boolean(a.forbade) || Boolean(a.told) - Boolean(b.told) || b.weight - a.weight || a.step - b.step);

export function findCalls(session, { home = os.homedir() } = {}) {
  const ctx = makeContext(session, home), cards = [];
  for (const rule of RULES) {
    for (const f of rule(ctx)) {
      if (ctx.hadASay(f.toldTerms ?? f.terms, f.n)) continue;
      const forbade = ctx.forbade(f.forbid);
      if (!forbade && !f.neverAsked && ctx.asked(f.askedTerms ?? f.terms)) continue;
      const told = f.given ? f.given.told : ctx.told(f.toldTerms ?? f.terms);
      cards.push(finish({ ...f, forbade, told, claimed: f.given?.claimed }, ctx));
    }
  }
  const once = new Map(cards.map((c) => [c.id, c]));
  return { cards: order([...once.values()]), ctx };
}
