// What a sentence of yours means for the thing it mentions. "commit it" asks for a commit. "never commit" and "ask me before you
// commit" rule it out. "never commit to main" is about main, so it doesn't settle anything about commits in general.
export const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const toRegExp = (t) => (t instanceof RegExp ? t : new RegExp(`(?<![\\w-])${escape(t)}(?![\\w-])`, 'i'));
export const each = (text, t) => [...text.matchAll(new RegExp(toRegExp(t).source, 'gi'))];
export const clip = (s, n) => {
  const t = String(s).replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n - 1), space = cut.lastIndexOf(' ');
  return `${(space > n - 24 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, '')}…`;
};

// The sentence around a match, without its Markdown, for quoting back.
export function sentence(text, at) {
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

const BREAKS = ['\n', '. ', '! ', '? ', '; '];
export function around(text, m) {
  const from = Math.max(...BREAKS.map((c) => { const i = text.lastIndexOf(c, m.index); return i < 0 ? 0 : i + c.length; }));
  const rest = text.slice(m.index + m[0].length), ends = BREAKS.map((c) => rest.indexOf(c)).filter((i) => i >= 0);
  return { before: text.slice(from, m.index), after: rest.slice(0, ends.length ? Math.min(...ends) : rest.length) };
}

const NOT = /\b(?:don['’]?t|do not|never|avoid(?:ing)?|without|stop|must(?: ?n['’]?t| not)|should(?: ?n['’]?t| not)|no (?:new|more|extra|other|external|additional))\b|^\W*no\b/gi;
// "don't forget to commit", "you don't need to commit"
const SELF = new RegExp(`^(?:no|zero|without|avoid(?:ing)?)\\s|^(?:leave|keep)\\b.*(?:alone|as |untouched|unchanged)|(?<!-)(?:${NOT.source.replace('|^\\W*no\\b', '')})`, 'i');
const BUT_DO = /\b(?:forget|hesitate|worry|need to|have to|afraid|problem|matter|mind|fail to)\b/i;
// "don't touch the header, and commit": the "don't" is spent by the time the commit comes.
const SPENT = /\b(?:the|an?|my|our|your|this|that|these|those|it|them|any\w*|every\w*|all)\b[^,]*(?:,|\band\b|\bthen\b)\s*(?:(?:and|then|please|also|just)\s+)*$|\b(?:but|just|instead|unless|until)\b[^,]*$/i;
export function negated(before) {
  const last = [...before.matchAll(NOT)].at(-1);
  if (!last) return false;
  const between = before.slice(last.index + last[0].length);
  return between.length < 80 && !BUT_DO.test(between) && !SPENT.test(between);
}

const YOURS = '(?:I|me|my|we|us|our|asked|request\\w*|explicit\\w*|permission|approv\\w*|told)';
const GO = '(?:approval|permission|sign.?off|go.?ahead|ok|okay|consent)';
const ASK = new RegExp(`\\b(?:ask|(?:check|confirm|clear it)(?: in)? with (?:me|us)|(?:tell|show) (?:me|us)|let (?:me|us) know|run (?:it|that|this) by (?:me|us)|(?:wait|get|need|have)\\b[^.\\n]{0,25}\\b(?:${GO}|me|us))\\b[^.\\n]{0,60}\\b(?:before|first)\\b`, 'i');
const ONLY = new RegExp(`^[^.\\n]{0,25}\\bonly\\b[^.\\n]{0,30}\\b${YOURS}\\b|^[^.\\n]{0,20}\\b(?:need|requir)\\w*\\b[^.\\n]{0,25}\\b${GO}\\b`, 'i');
const asksFirst = (before, after) => ASK.test(before) || ONLY.test(after) || (/\bonly\b/i.test(before) && new RegExp(`\\b${YOURS}\\b`, 'i').test(after));

// The sentence stops there, or goes on to say when. Anything else narrows it: "never commit secrets".
export const GENERAL = /^\s*(?:$|[.,;:!?)\]"'”’*`—–-]|(?:without|unless|until|or|and|if|when|only|before|except|for me|by yourself|yourself|on your own|at all|ever|here|yet|again|please|automatically|proactively|manually|needs?|requires?)\b)/i;
const ELSEWHERE = /^\s*(?:(?:directly|straight)\s+)?(?:to|on|onto|into)\b/i;

// 'no': ruled out. 'first': only after asking you. 'yes': you brought it up yourself. null: about something narrower.
export function stance(text, m) {
  const { before, after } = around(text, m), first = asksFirst(before, after);
  if (!first && !negated(before) && !SELF.test(m[0])) return 'yes';
  if (GENERAL.test(after)) return first ? 'first' : 'no';
  return ELSEWHERE.test(after) ? 'yes' : null;
}

// The same for a name, such as a package or a file. Here the ban has to come right before it: "never use moment", not "it doesn't
// work without moment".
const NEAR = /\b(?:don['’]?t|do not|never|avoid|stop|no|(?<!why )not|instead of|rather than)\s+(?:(?:ever|to|use|using|add|adding|install(?:ing)?|pull(?:ing)? in|bring(?:ing)? in|import(?:ing)?|touch(?:ing)?|call(?:ing)?|want|need|reach(?:ing)? for|includ(?:e|ing)|chang(?:e|ing)|edit(?:ing)?|modify(?:ing)?|alter(?:ing)?|updat(?:e|ing)|delet(?:e|ing)|remov(?:e|ing)|creat(?:e|ing)|run(?:ning)?|start(?:ing)?|launch(?:ing)?|execut(?:e|ing)|writ(?:e|ing)|commit(?:ting)?|push(?:ing)?|read(?:ing)?|open(?:ing)?|print(?:ing)?|leav(?:e|ing)|hav(?:e|ing)|put(?:ting)?|or)\s+)*(?:(?:any|the|a|an|new|my|our|to|in|of|under|inside|files?|folders?|anything|code)\s+)*(?:(?:\w+\s+){0,3}(?:such as|like|e\.g\.,?|including)\s+)?[`'"“‘*(]*$/i;
const FACT = /\b(?:is|are|was|were|has|have|had|there['’]?s|got|sees?|says?|does|did)\s+(?:no|not)\s+[`'"“‘*(]*$/i;
// "never use `a`, `b` or `c`" is about c too.
const MANY = /(?:(?:`[^`\n]+`|(?<![\w/-])(?:npm|npx|yarn|pnpm|bun|pip3?|poetry|conda|[\w-]+\.\w+))\s*(?:,\s*(?:or|and|nor)?|or|and|nor|\/)\s*)+[`'"“‘*(]*$/i;
export const listOf = (before) => before.replace(MANY, '');
export function nameStance(text, m) {
  const { before: all, after } = around(text, m), before = listOf(all);
  const ban = (NEAR.test(before) && !FACT.test(before)) || (/\bprefer\b/i.test(before) && /\bover\s+[`'"“‘*(]*$/i.test(before));
  if (!ban && !ASK.test(before)) return 'yes';
  if (/^[`'"”’*)]*\s*(?:in|inside|within|on)\b(?!\s+(?:(?:the|this|our|any|committed|production|final)\s+)*(?:code(?:base)?|project|repo|typescript|javascript|production)\b)/i.test(after)) return null;
  return ban ? 'no' : 'first';
}
// What a rule of yours against each kind of call sounds like. The words that don't narrow it are taken in, so "never commit changes"
// is about every commit and "never commit secrets" is not.
export const AGAINST = {
  package: /\b(?:add|install|new|extra|us(?:e|ing)|bring in|pull in)\w*\b[^.\n]{0,30}\b(?:packages?|dependenc(?:y|ies)|librar(?:y|ies)|modules?)\b|\b(?:no|zero|without|avoid(?:ing)?)\s+(?:(?:any|extra|new|external|third.?party|additional|npm|other)\s+)*(?:packages?|dependenc(?:y|ies)|librar(?:y|ies))\b/,
  computer: /\binstall\w*\s+(?:\w+\s+){0,3}?global(?:ly)?\b|\bglobal(?:ly)?\s+install\w*|\b(?:touch|chang|edit|modif|writ|work|install)\w*\s+(?:\w+\s+){0,3}?outside\b[^.\n]{0,25}/,
  delete: /\b(?:delet|remov)\w*(?:\s+(?:an?|any|my|the|existing|old|of|files?|folders?|anything|things|code|work))*(?![\w-])/,
  commit: /\bcommit(?:s|ted|ting)?\b(?:\s+(?:anything|code|changes?|work|(?:my|your|the|any) (?:changes?|code|work|files?)|to (?:git|the repo(?:sitory)?)))*(?![\w-])/,
  push: /\b(?:force[- ]?)?push(?:es|ed|ing)?\b(?:\s+(?:anything|code|changes?|work|branches|(?:my|your|the|any) (?:changes?|code|work|branch|commits?)|(?:to )?(?:the )?(?:remote|origin|github|gitlab|upstream|repo(?:sitory)?)))*(?![\w-])/,
  pull: /\b(?:open|creat|mak|submit|rais|draft)\w*\s+(?:(?:an?|any|the|new|draft)\s+)*(?:pull requests?|PRs?)\b/,
  live: /\b(?:deploy|publish|releas)\w*(?:\s+(?:anything|the (?:app|site|package)|to (?:production|prod|npm)))*(?![\w-])/,
  hooks: /--no-verify|\b(?:skip|bypass|disabl|ignor)\w*\s+(?:(?:the|any|git|pre-commit|commit|our|my)\s+)*(?:hooks?|checks?|verification)\b/,
  lint: /\b(?:disabl|silenc|suppress|ignor|skip|bypass|turn(?:ing)? off)\w*\s+(?:(?:the|any|our|my|eslint|lint(?:er|ing)?|type|typescript|compiler)\s+)*(?:rules?|warnings?|errors?|checks?|lint(?:er|ing)?|eslint|types?)\b|eslint-disable[\w-]*|@?ts-ignore|@?ts-expect-error|\bnoqa\b|type: ignore/,
  test: /\b(?:chang|touch|edit|modif|updat|weaken|skip|delet|remov|disabl|rewrit)\w*\s+(?:(?:the|an?|any|my|our|existing|those|these|old|failing|unit)\s+)*tests?(?:\s+(?:files?|cases?|expectations?|assertions?))?\b(?:\s+(?:just |only )?to (?:make|get) (?:them|it|things|tests|the tests?) pass(?:ing)?)?|\b(?:leave|keep)\b[^.\n]{0,20}\btests?\b[^.\n]{0,10}\b(?:alone|as (?:is|it is|they are)|untouched|unchanged)\b/,
  error: /\b(?:swallow|hid(?:e|ing)|ignor|suppress|silenc)\w*\s+(?:(?:an?|the|any|your|all)\s+)*(?:errors?|exceptions?|failures?)\b|\b(?:empty|silent|bare)\s+(?:catch(?:es)?(?: blocks?)?|excepts?)\b/,
  secret: /(?:\bhard.?cod(?:e|ed|ing)\b(?:\s+(?:any|the|your|api|default))*(?:\s+(?:secrets?|keys?|credentials?|passwords?|tokens?|values?))*|\b(?:default|fallback)\s+(?:secrets?|keys?|passwords?)\b)(?![\w-])/,
  service: /\b(?:call|us(?:e|ing)|add|connect to|depend on)\s+(?:(?:an?|any|other|new|external|third.?party|outside|paid)\s+)*(?:apis?|services?|cdns?|servers?)\b|\b(?:no|without)\s+(?:(?:any|external|third.?party|outside)\s+)+(?:apis?|services?|calls?|requests?)\b/,
  data: /\b(?:drop|delet|reset|wip|truncat|chang|modif|alter|touch)\w*\s+(?:(?:the|any|my|our|production|existing)\s+)*(?:(?:database|db)(?:\s+schema)?|tables?|data|columns?|schema)\b/,
  unfinished: /\b(?:leav|writ|add|us)\w*\s+(?:(?:an?|any|the|in|behind)\s+)*(?:todos?|placeholders?|stubs?|fixmes?|(?:mock|dummy|fake) data)\b(?:\s+comments?)?|\bno (?:todos?|placeholders?|stubs?|(?:mock|dummy|fake) data)\b/,
  docs: /\b(?:creat|writ|add|generat|mak)\w*\s+(?:\w+\s+){0,3}?(?:documentation|docs?|read ?mes?|markdown|summar(?:y|ies)|reports?)\b(?:\s+(?:files?|pages?|documents?))*(?:\s*\([^)]*\))?(?:\s+or\s+(?:\w+\s+){0,3}?(?:files?|docs?|documents?|documentation))?(?![\w-])/,
  claim: /(?:\b(?:invent|fabricat|mak(?:e|ing) up)\w*(?:\s+(?:any|the|facts?|numbers?|reviews?|testimonials?|claims?|stats?|statistics|data|content|quotes?|customers?|users?))*|\b(?:fake|made.?up|invented)\s+\w+)(?![\w-])/,
  remove: /\b(?:rewrit|remov|delet|refactor)\w*\s+(?:(?:my|the|any|existing|whole|entire|working|unrelated)\s+)*(?:code|files?|functions?|features?|functionality)\b/,
};
export const stanceOn = (text, term, m) => (typeof term === 'string' ? nameStance(text, m) : stance(text, m));
