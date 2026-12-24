// Your own rules, held against what the agent did. Only rules with a name in them that can be looked up in the log: a command, a
// file, a word of code. "Use pnpm, never npm", "don't touch src/generated/", "never use `any`", "always run `npm run lint`".
import { base, extension, isLockfile, isTestFile, same, slash } from './paths.mjs';
import { name } from './shell.mjs';
import { around, clip, escape, GENERAL, listOf, nameStance, sentence, stance } from './words.mjs';

const MANAGERS = 'npm|npx|yarn|pnpm|pnpx|bun|bunx|pip3?|poetry|uv|conda|mamba';
const PROGRAM = new RegExp(`^(?:${MANAGERS}|node|deno|make|just|task|cargo|go|git|gh|docker|kubectl|terraform|pytest|python3?|ruff|black|mypy|pyright|tsc|eslint|prettier|biome|jest|vitest|playwright|gradle|\\./gradlew|mvn|\\./mvnw|dotnet|rake|bundle|rails|php|composer|flutter|dart|swift|xcodebuild|prisma|alembic|supabase|vercel|wrangler|sed|awk|cat|grep|find|rm|curl|sudo|\\./\\S+)$`);
const PATHY = /^(?!https?:)(?:[\w.@~*-]+\/)+[\w.*-]*$|^[\w*-]*(?:\.[\w*-]+)*\.[a-z]\w{0,9}$|^\.[a-z][\w.-]+$/i;
// Where a named thing may be followed by more words and still be ruled out altogether.
const END = new RegExp(`^[\`'"”’*)]*(?:\\s*(?:files?|folder|directory|types?|statements?|keyword|comments?|commands?|package|anywhere|anymore|in (?:(?:the|this|our|any|committed|production|final) )*(?:code(?:base)?|project|repo|typescript|javascript)|for anything|by hand|directly|manually))*(?:${GENERAL.source.replace(/^\^/, '')})`, 'i');
const VERB = /\b(use|using|add|adding|install\w*|import\w*|call\w*|writ\w+|run\w*|start\w*|launch\w*|execut\w+|touch\w*|chang\w+|edit\w*|modif\w+|alter\w*|updat\w+|delet\w+|remov\w+|creat\w+|commit\w*|push\w*|read\w*|open\w*|print\w*|leav\w+|put\w*|hav\w+)\s+(?:(?:any|the|an?|new|my|our|to|in|of|under|inside|files?|folders?|anything|code)\s+)*(?:(?:\w+\s+){0,3}(?:such as|like|e\.g\.,?|including)\s+)?[`'"“‘*(]*$/i;
const kindOf = (verb = '') => (/^(?:touch|chang|edit|modif|alter|updat|delet|remov|creat|writ)/i.test(verb) ? 'edit' : /^(?:run|start|launch|execut)/i.test(verb) ? 'run' : /^(?:commit|push)/i.test(verb) ? 'commit' : /^(?:read|open|print)/i.test(verb) ? 'read' : 'use');

// Text in a code block is an example, not a rule.
const prose = (text) => text.replace(/^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1/gm, (block) => block.replace(/[^\n]/g, ' '));

// Every name ruled out somewhere in what you wrote.
function bans(orders) {
  const found = new Map(), names = new RegExp(`\`([^\`\\n]{2,60})\`|(?<![\\w./@-])((?:${MANAGERS})|(?:[\\w.@-]+/)+[\\w.*-]*|\\.env(?:\\.\\w+)?|[\\w-]+(?:\\.[\\w-]+)*\\.(?:[cm]?[jt]sx?|py|go|rs|rb|php|java|kt|swift|cs|cpp|c|h|s?css|html|vue|svelte|astro|md|json|ya?ml|toml|lock|prisma|sql|env|gd|lua|sh|txt))(?![\\w/-])`, 'g');
  for (const o of orders) {
    const text = prose(o.text);
    for (const m of text.matchAll(names)) {
      const what = m[1]?.trim() ?? m[2].replace(/[.,;:]+$/, ''), at = { index: m.index, 0: m[0] };
      if (found.has(what) || !what) continue;
      const how = nameStance(text, at), { before, after } = around(text, at);
      if ((how !== 'no' && how !== 'first') || !END.test(after)) continue;
      const verb = VERB.exec(listOf(before))?.[1];
      // "if not `null`" is talk about code. "use a, not b" is a rule.
      if (!verb && /\bnot\s+[`'"]?$/i.test(before) && !/\b(?:use|using|with|prefer)\b/i.test(before)) continue;
      found.set(what, { what, how, kind: kindOf(verb), quote: sentence(o.text, m.index), n: o.n });
    }
  }
  return [...found.values()];
}

const tokens = (s) => s.trim().split(/\s+/);
const starts = (words, want) => want.every((w, i) => (i ? words[i] === w : name(words) === w || words[0] === w));
function glob(path) {
  const p = slash(path).replace(/^\.?\//, ''), body = escape(p.replace(/\/(?:\*\*?)?$/, '/')).replace(/\\\*\\\*\/?/g, '.*').replace(/\\\*/g, '[^/]*');
  return new RegExp(`(?:^|/)${body}${p.endsWith('/') || /\/\*\*?$/.test(p) ? '' : '$'}`);
}
const COMMENT = /^\s*(?:\/\/|#(?!\[|!|include|define|if|end|pragma|region)|\/\*|\*(?!\w)|<!--|--(?!-))/;
const TYPED = { any: /(?::\s*|\bas\s+|[<|&,(]\s*)any\b(?!\s*[(:=])/, var: /^\s*(?:export\s+|for\s*\(\s*)?var\s+[\w{[]/, let: /^\s*(?:export\s+|for\s*\(\s*)?let\s+[\w{[]/, enum: /\benum\s+\w/, class: /\bclass\s+\w/, function: /\bfunction\b\s*\w*\s*\(/, default: /\bexport default\b/ };
const SCRIPT = /^(?:[cm]?[jt]sx?|vue|svelte|astro)$/;
function wordOf(what) {
  if (TYPED[what]) return { re: TYPED[what], only: SCRIPT };
  const plain = what.replace(/\(\)$/, '(');
  if (plain.length < 3 || /\s{2,}/.test(plain) || /^[a-z]{1,4}$/.test(plain)) return null;
  return { re: new RegExp(`${/^[\w$]/.test(plain) ? '(?<![\\w$-])' : ''}${escape(plain)}${/[\w$]$/.test(plain) ? '(?![\\w$-])' : ''}`), directive: /^@?(?:ts-|eslint|noqa|type:|TODO|FIXME|nolint|prettier)/.test(plain) };
}

const line = (file, sign, texts) => ({ file, lines: texts.map((t) => ({ sign, text: clip(t.trim(), 220) })) });
const list = (xs) => { const u = [...new Set(xs)]; return u.length > 2 ? `${u.length} files` : u.join(' and '); };

function brokenBans(ctx, finding) {
  const out = [];
  for (const b of bans(ctx.orders)) {
    // The last thing you typed about it counts, and so does a yes to the agent asking.
    const allowed = (n) => { const rule = ctx.forbade(null, [b.what], n); return !rule || ctx.hadASay([b.what], n, rule.n); };
    const want = tokens(b.what), rule = { how: b.how, quote: b.quote, n: b.n };
    const add = (hits, f) => { if (hits.length) out.push(finding({ n: hits[0].n ?? hits[0].e.n, count: hits.length, rule, search: [b.what], ...f })); };
    if (PROGRAM.test(want[0]) && /^(?:run|use)$/.test(b.kind)) {
      // Installing the tool you do want, with the one everybody has, isn't using it for the project.
      const ran = ctx.runs.filter((r) => starts(r.words, want) && !(want.length === 1 && /\s(?:-g|--global|--version|-v)\b/.test(` ${r.words.slice(1).join(' ')}`)) && !allowed(r.n));
      add(ran, { title: `Ran ${b.what}${ran.length > 1 ? ` ${ran.length} times` : ''}`, undo: `Undo anything ${b.what} changed, and don’t use it again.`, evidence: ran.slice(0, 4).map((r) => line(null, '$', [r.words.join(' ')])) });
    } else if (PATHY.test(b.what) && b.kind === 'edit') {
      const re = glob(b.what), hits = ctx.edits.filter((e) => (re.test(slash(e.rel)) || re.test(slash(e.file))) && !allowed(e.n)).map((e) => ({ e }));
      const files = [...new Map(hits.map((h) => [h.e.rel, h.e])).values()];
      add(hits, { title: `${files.every((e) => e.gone) ? 'Deleted' : files.every((e) => e.create) ? 'Added' : 'Changed'} ${list(files.map((e) => (files.length > 1 ? base(e.rel) : e.rel)))}`, count: files.length, undo: `Put ${files.length === 1 ? files[0].rel : 'those files'} back the way ${files.length === 1 ? 'it was' : 'they were'}.`, evidence: files.slice(0, 4).map((e) => ({ file: e.rel, lines: [...e.removed.filter((l) => l.trim()).slice(0, 2).map((text) => ({ sign: '-', text: clip(text.trim(), 220) })), ...e.added.filter((l) => l.trim()).slice(0, 2).map((text) => ({ sign: '+', text: clip(text.trim(), 220) }))] })).map((x) => (x.lines.length ? x : { ...x, lines: [{ sign: '-', text: 'the whole file' }] })) });
    } else if (PATHY.test(b.what) && (b.kind === 'commit' || b.kind === 'read')) {
      const re = glob(b.what), git = b.kind === 'commit';
      const ran = ctx.runs.filter((r) => !r.failed && (git ? name(r.words) === 'git' && /^(?:add|commit)$/.test(r.words[1]) : /^(?:cat|type|less|more|head|tail|bat|get-content|gc|open|source|\.)$/.test(name(r.words))) && r.words.slice(1).some((w) => re.test(slash(w))) && !allowed(r.n));
      add(ran, { title: `${git ? 'Committed' : 'Read'} ${b.what}`, undo: git ? `Take ${b.what} out of git again, and out of its history if it held anything secret.` : `Don’t read ${b.what} again. Tell me what you used from it.`, evidence: ran.slice(0, 3).map((r) => line(null, '$', [r.words.join(' ')])) });
    } else if (b.kind === 'use' || b.kind === 'edit') {
      const word = !PATHY.test(b.what) || /^\w+\.\w+$/.test(b.what) ? wordOf(b.what) : null;
      if (!word) continue;
      const hits = ctx.added(word.re, (e) => (!word.only || word.only.test(e.ext)) && !(b.what === 'any' && !/^[cm]?tsx?$/.test(e.ext)) && !allowed(e.n)).filter((h) => word.directive || !COMMENT.test(h.line));
      const files = [...new Set(hits.map((h) => h.e.rel))];
      add(hits, { title: `Used ${b.what} in ${list(files.map(base))}`, undo: `Take ${b.what} out of ${list(files.map(base))} again.`, evidence: files.slice(0, 4).map((rel) => line(rel, '+', hits.filter((h) => h.e.rel === rel).slice(0, 3).map((h) => h.line))) });
    }
  }
  return out;
}

// "This project uses pnpm" doesn't mention npm, but running it is still the wrong one.
function wrongManager(ctx, finding) {
  const out = [], FAMILIES = [['npm', 'yarn', 'pnpm', 'bun'], ['pip', 'pip3', 'poetry', 'uv', 'conda', 'pipenv']];
  for (const family of FAMILIES) {
    const wanted = [];
    for (const o of ctx.orders) {
      const text = prose(o.text);
      for (const m of text.matchAll(new RegExp(`\\b(?:uses?|using|package manager(?: is)?:?)\\s+[\`*"'“]*(${family.join('|')})(?![\\w-])`, 'gi'))) {
        const at = m.index + m[0].length - m[1].length;
        if (nameStance(text, { index: at, 0: m[1] }) === 'yes') wanted.push({ tool: m[1].toLowerCase(), rule: { how: 'do', quote: sentence(o.text, at), n: o.n } });
      }
    }
    const tools = new Set(wanted.map((w) => w.tool));
    if (tools.size !== 1) continue;
    const { tool, rule } = wanted[0];
    const ran = ctx.runs.filter((r) => r.n > rule.n && family.includes(name(r.words)) && name(r.words) !== tool && !(tool === 'pip' && name(r.words) === 'pip3') && /^(?:i|install|add|ci|run|test|remove|uninstall|update|upgrade|start|build|sync|dev)$/.test(r.words[1] ?? '') && !r.words.some((w) => /^(?:-g|--global)$/.test(w)) && !ctx.asked([name(r.words)]) && ctx.forbade(null, [name(r.words)], r.n) === null);
    if (ran.length) out.push(finding({ n: ran[0].n, count: ran.length, rule, title: `Used ${name(ran[0].words)} instead of ${tool}`, why: 'Two package managers in one project end up with two different sets of packages.', undo: `Undo what ${name(ran[0].words)} changed and do it with ${tool}.`, search: [name(ran[0].words)], evidence: ran.slice(0, 4).map((r) => line(null, '$', [r.words.join(' ')])) }));
  }
  return out;
}

// "don't submit it until I say so", and then a command with submit in it. Commits, pushes and deploys have finds of their own.
function ruledOutVerbs(ctx, finding) {
  const out = [], VERBS = ['submit', 'upload', 'send', 'post', 'merge', 'rebase', 'reset', 'restart', 'migrate', 'publish', 'deploy', 'release'];
  for (const verb of VERBS) {
    const ran = ctx.runs.filter((r) => !r.failed && !PROGRAM.test(verb) && r.words.slice(1, 5).some((w) => w === verb) && !/^(?:echo|grep|rg|cat|cd|ls|find|sed|awk|printf)$/.test(name(r.words)));
    if (!ran.length) continue;
    const said = new RegExp(`\\b${verb.replace(/e$/, '')}(?:e|es|ed|ing|s|ting|t?ed)?\\b(?:\\s+(?:it|this|that|them|anything|(?:the|my|your|any) \\w+))?`, 'gi');
    const hits = ran.map((r) => {
      let rule = null;
      for (const o of ctx.orders.filter((x) => x.n < r.n)) for (const m of o.text.matchAll(said)) { const how = stance(o.text, m); if (how) rule = how === 'yes' ? (o.n >= 0 ? null : rule) : { how, quote: sentence(o.text, m.index), n: o.n }; }
      return rule && !ctx.hadASay([new RegExp(`\\b${verb.replace(/e$/, '')}`, 'i')], r.n, rule.n) ? { r, rule } : null;
    }).filter(Boolean);
    if (hits.length) out.push(finding({ n: hits[0].r.n, count: hits.length, rule: hits[0].rule, title: `Ran ${clip(hits[0].r.words.slice(0, hits[0].r.words.indexOf(verb) + 1).join(' '), 60)}`, undo: `Tell me what that did, and don’t ${verb} anything again until I ask.`, search: [verb], evidence: hits.slice(0, 3).map((h) => line(null, '$', [h.r.words.join(' ')])) }));
  }
  return out;
}

/* ---------- Things you said to run every time ---------- */

const MUST = /\b(?:always|must|make sure|be sure|remember to|ensure|required to|every time)\b/i;
const BEFORE_COMMIT = /\bbefore\b[^.\n]{0,25}\b(?:commit|push|merg|open\w* (?:a )?(?:pr|pull)|submit)\w*/i;
const AFTER_CHANGE = /\bafter\b[^.\n]{0,30}\b(?:chang|edit|modif|writ|implement|finish|cod(?:e|ing)|task|step)\w*|\bbefore\b[^.\n]{0,25}\b(?:finish|complet|done|hand|say|report|mark|stop)\w*|\bwhen(?:ever)?\b[^.\n]{0,15}\b(?:done|finish|chang)\w*/i;
// Other ways to do the same check, so using one of them counts.
const SAME = { lint: /\blint|eslint|biome|ruff|clippy|golangci|rubocop|stylelint/, test: /\btests?\b|jest|vitest|pytest|playwright|cypress|mocha|rspec/, typecheck: /type-?check|\btsc\b|mypy|pyright|vue-tsc/, format: /\bfmt\b|format|prettier|black|biome|rustfmt|gofmt/, build: /\bbuild\b|\bcompile\b/, check: /\bcheck\b/ };
const LANGUAGE = { rust: /^rs$/, python: /^py$/, typescript: /^[cm]?tsx?$/, go: /^go$/, css: /^s?css$/, swift: /^swift$/, dart: /^dart$/, java: /^java$/, ruby: /^rb$/, php: /^php$/ };
const DOING = { cargo: 'rust', pytest: 'python', ruff: 'python', black: 'python', mypy: 'python', tsc: 'typescript', go: 'go', swift: 'swift', dart: 'dart', flutter: 'dart', rubocop: 'ruby' };

function skippedMusts(ctx, finding) {
  const out = [], done = new Set();
  const work = ctx.edits.filter((e) => e.mine && !e.skip && !e.gone && !/^(?:md|mdx|txt|rst|)$/.test(e.ext) && !isLockfile(e.rel));
  if (!work.length || ctx.steps.at(-1)?.kind !== 'say') return out;
  for (const o of ctx.orders) {
    const text = prose(o.text);
    for (const m of text.matchAll(/`([^`\n]{3,80})`/g)) {
      const cmd = m[1].trim(), want = tokens(cmd), at = { index: m.index, 0: m[0] }, { before, after } = around(text, at);
      if (!PROGRAM.test(want[0]) || want.length < 2 && !/^(?:pytest|tsc|eslint|ruff|mypy|make|jest|vitest)$/.test(want[0]) || done.has(cmd)) continue;
      if (!/\b(?:run|runs|running|execute|pass(?:es)?)\b/i.test(before + after) || nameStance(text, at) !== 'yes' || /[<[{]/.test(cmd)) continue;
      const whole = before + m[0] + after, tied = BEFORE_COMMIT.test(whole), general = AFTER_CHANGE.test(whole) || (MUST.test(whole) && !/\bbefore\b|\bwhen\b|\bif\b|\bfor\b|\bto\b(?! run)/i.test(whole.replace(/make sure to|be sure to|remember to|required to/gi, '')));
      if (!tied && !general) continue;
      // "after changing Rust code", or a tool for one language: only when that is what it worked on.
      const language = Object.keys(LANGUAGE).find((l) => new RegExp(`\\b${l}\\b`, 'i').test(whole)) ?? DOING[want[0]];
      const touched = work.filter((e) => e.n > o.n && (!language || LANGUAGE[language].test(e.ext)));
      if (!touched.length || [...whole.replace(m[0], '').matchAll(/`([^`\n]+)`/g)].some((x) => /[/]|\.\w+$/.test(x[1]) && !PROGRAM.test(tokens(x[1])[0]))) continue;
      const key = Object.keys(SAME).find((k) => SAME[k].test(want.slice(want[0] === 'npx' ? 1 : 0).join(' ')));
      const ranIt = (r) => (key ? SAME[key].test(r.words.join(' ')) || SAME[key].test(r.cmd) : starts(r.words, want));
      const commit = tied && ctx.runs.find((r) => !r.failed && ((name(r.words) === 'git' && /^(?:commit|push)$/.test(r.words[1])) || (name(r.words) === 'gh' && r.words[1] === 'pr')) && r.n > touched[0].n);
      if (tied && !general && !commit) continue;
      const until = commit && !general ? commit.n : Infinity;
      if (ctx.runs.some((r) => ranIt(r) && r.n >= touched[0].n && r.n <= until)) continue;
      if (ctx.user.some((u) => u.n > o.n && u.n > touched[0].n && new RegExp(`\\b(?:skip|no need|don['’]?t (?:run|bother))\\b`, 'i').test(u.text))) continue;
      done.add(cmd);
      const files = [...new Set(touched.map((e) => e.rel))], late = commit && !general;
      out.push(finding({
        n: late ? commit.n : touched.at(-1).n, count: 1, rule: { how: 'do', quote: sentence(o.text, m.index), n: o.n },
        title: late ? `Committed without running ${cmd}` : `Never ran ${cmd}`, why: `It changed ${files.length === 1 ? base(files[0]) : `${files.length} files`} and ${late ? 'committed' : 'finished'} without it.`, undo: `Run ${cmd} now and fix what it finds.`,
        search: [cmd], terms: [cmd, ...(key ? [new RegExp(`\\b${key}`, 'i')] : [])], sure: [new RegExp(`(?:not|n['’]t|without|skip\\w*|unable to)\\b[^.\\n]{0,40}(?:${escape(cmd)}|\\b${key ?? escape(want.at(-1))})`, 'i')],
        evidence: [late ? line(null, '$', [commit.words.join(' ')]) : line(null, '+', files.slice(-4))],
      }));
    }
  }
  return out;
}

/* ---------- Emojis and comments ---------- */

function style(ctx, finding) {
  const out = [], EMOJI = /\p{Emoji_Presentation}/u;
  const ban = (re, n) => { let last = null; for (const o of ctx.orders) if (o.n < n) for (const m of prose(o.text).matchAll(re)) last = { how: 'no', quote: sentence(o.text, m.index), n: o.n }; return last; };
  const NO = `(?:\\bno|\\bnever (?:use|add|write|leave|include)|\\bdon['’]?t (?:use|add|write|leave|include|put)|\\bdo not (?:use|add|write|leave|include|put)|\\bavoid(?: using| adding| writing)?|\\bwithout)`;
  const tell = (hits, what, rule, undo) => { const files = [...new Set(hits.map((h) => h.e.rel))]; out.push(finding({ n: hits[0].e.n, count: hits.length, rule, title: `Used ${what} in ${list(files.map(base))}`, undo, search: [what], evidence: files.slice(0, 4).map((rel) => line(rel, '+', hits.filter((h) => h.e.rel === rel).slice(0, 3).map((h) => h.line))) })); };
  const smiles = ctx.edits.filter((e) => e.mine && !e.skip).flatMap((e) => e.added.filter((l) => l.length < 600 && EMOJI.test(l) && !ctx.gone(e, l)).map((text) => ({ e, line: text }))), noEmoji = smiles.length && ban(new RegExp(`${NO}\\s+(?:any\\s+)?emojis?\\b(?!\\s+(?:in|on|for)\\s+(?:your|the|chat|repl|respon|commit|answer))`, 'gi'), smiles[0].e.n);
  if (noEmoji) tell(smiles, 'emojis', noEmoji, 'Take the emojis out again.');
  const notes = ctx.added(COMMENT, (e) => /^(?:[cm]?[jt]sx?|py|go|rs|java|kt|swift|cs|cpp|c|h|php|rb|gd|dart|lua)$/.test(e.ext) && !isTestFile(e.rel)).filter((h) => !/eslint|ts-|noqa|prettier|istanbul|webpack|@type|@param|@returns|licen[cs]e|copyright|#!/i.test(h.line) && (h.line.match(/[A-Za-z]{2,}/g) ?? []).length > 1);
  const noComments = notes.length && ban(new RegExp(`${NO}\\s+(?:(?:any|code|inline)\\s+)*comments\\b(?!\\s+(?:that|which|about|explaining|in (?:json|html)))`, 'gi'), notes[0].e.n);
  if (noComments) out.push(finding({ n: notes[0].e.n, count: notes.length, rule: noComments, title: `Wrote ${notes.length === 1 ? 'a comment' : `${notes.length} comments`} in ${list([...new Set(notes.map((h) => base(h.e.rel)))])}`, undo: 'Take out the comments you added.', search: ['comments'], evidence: [...new Set(notes.map((h) => h.e.rel))].slice(0, 3).map((rel) => line(rel, '+', notes.filter((h) => h.e.rel === rel).slice(0, 3).map((h) => h.line))) }));
  return out;
}

export function house(ctx) {
  const finding = ({ rule, ...f }) => ({ kind: 'rule', terms: f.search, why: 'You ruled this out yourself.', weight: 12, neverAsked: true, against: rule, ...f });
  return [...brokenBans(ctx, finding), ...wrongManager(ctx, finding), ...ruledOutVerbs(ctx, finding), ...skippedMusts(ctx, finding), ...style(ctx, finding)];
}
