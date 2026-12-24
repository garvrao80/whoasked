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

// Text in a code block is an example, not a rule.
export const prose = (text) => text.replace(/^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1/gm, (block) => block.replace(/[^\n]/g, ' '));
// Rule files are often wrapped at 80 characters or so. A line that goes on below is one sentence.
export function unwrap(text) {
  const out = [];
  let code = false;
  for (const line of text.split('\n')) {
    const last = out.at(-1) ?? '', fence = /^\s*(?:```|~~~)/.test(line);
    const goesOn = !code && !fence && last.trim().length >= 45 && !/^\s*[#|]|[.!?:;|]\s*$/.test(last) && /^\s*(?![-*+•>#|<]|\d+[.)]\s|\s)/.test(line) && line.trim();
    if (fence) code = !code;
    if (goesOn) out[out.length - 1] = `${last.trimEnd()} ${line.trim()}`; else out.push(line);
  }
  return out.join('\n');
}

const BREAKS = ['\n', '. ', '! ', '? ', '; '];
// What stands before and after a match in its sentence. A sentence that goes on for a page is a list or a table, so only what is near.
const NEAREST = 400;
export function around(text, m) {
  const from = Math.max(...BREAKS.map((c) => { const i = text.lastIndexOf(c, m.index); return i < 0 ? 0 : i + c.length; }));
  const end = m.index + m[0].length, rest = text.slice(end, end + NEAREST), ends = BREAKS.map((c) => rest.indexOf(c)).filter((i) => i >= 0);
  return { before: m.index - from > NEAREST ? `… ${text.slice(m.index - NEAREST, m.index)}` : text.slice(from, m.index), after: rest.slice(0, ends.length ? Math.min(...ends) : rest.length) };
}

const NOT = /\b(?:don['’]?t|do not|never|avoid(?:ing)?|without|stop|must(?: ?n['’]?t| not)|should(?: ?n['’]?t| not)|no (?:new|more|extra|other|external|additional))\b|^\W*no\b/gi;
const SELF = new RegExp(`^(?:no|zero|without|avoid(?:ing)?)\\s|^(?:leave|keep)\\b.*(?:alone|as |untouched|unchanged)|(?<!-)(?:${NOT.source.replace('|^\\W*no\\b', '')})`, 'i');
// What may stand between the "don't" and the thing itself. "don't make any commits" rules them out. "don't squash the commits",
// "don't add a co-author to commits", "I don't see the commit" and "don't forget to commit" are about something else.
const LINK = /^(?:[\s"'`“‘(*_:#@/-]|(?:auto|ever|even|just|simply|also|yet|please|automatically|proactively|manually|actually|immediately|directly|silently|blindly|wants?|think|you|we|I|it|claude|codex|agents?|the|should|to|be|get|mak(?:e|ing)|creat(?:e|ing)|do|doing|perform(?:ing)?|run(?:ning)?|execut(?:e|ing)|us(?:e|ing)|git|gh|commands?|such|as|like|any|an?|new|more|extra|further|additional|other|single|my|your|our|this|that|these|those|try(?:ing)?|attempt(?:ing)?|start(?:ing)?|go|going|let|allow(?:ed)?|force|yourself)\b)*$/i;
const AND = /,|\/|\b(?:or|nor|and|then)\b/;
// "don't touch the header, and commit": the "don't" is spent by the time the commit comes.
const SPENT = /\b(?:the|an?|my|our|your|this|that|these|those|it|them|any\w*|every\w*|all)\b[^,]*(?:,|\band\b|\bthen\b)\s*(?:(?:and|then|please|also|just)\s+)*$|\b(?:but|just|instead|unless|until)\b[^,]*$/i;
// "no emojis in comments, tests or commits": a list of places, not of things to leave alone.
const PLACES = /\b(?:in|into|from|of|for|with|on|at|via|about|between|such as)\s+\S|\bto\s+(?:the|an?|my|your|our|any)\b/i, THINGS = /^(?:commits|pushes|releases|deploys)\b/i;
// "there are no new commits" is a fact, and "why don't you commit?" is a yes.
const REMARK = /\b(?:is|are|was|were|has|have|had|there['’]?s|got|sees?|found|with)\s+no\b[^,]*$|\bwhy (?:don['’]?t|do(?:es)? not|not)\b[^,]*$/i;
// "if the build fails, don't push" is about failed builds. "in this repo, don't push" is about pushing.
const CASE = /^(?!…)\W*(?:if|when(?:ever)?|while|for|during|on|in)\b(?! (?:this|now|general|the moment|today)\b)[^.]*,\s*(?:please\s+)?$/i;
// The "don't" that rules this out, as { index }, or null. In a rule file, "check it without pushing" describes something.
function ban(before, what, standing) {
  const last = [...before.matchAll(NOT)].at(-1);
  if (!last || REMARK.test(before) || (standing && /^without$/i.test(last[0]))) return null;
  const between = before.slice(last.index + last[0].length).replace(/\b(?:under any circumstances?|by any means)\b,?/i, '');
  const items = between.split(AND), lead = items.slice(0, -1).join(' ');
  if (between.length > 90 || SPENT.test(between) || /^[^(]*\)/.test(between) || (items.length > 1 && (THINGS.test(what) || PLACES.test(lead)))) return null;
  return LINK.test(items.at(-1)) ? last : null;
}

const YOURS = '(?:I|me|my|we|us|our|user|asked|request\\w*|explicit\\w*|permission|approv\\w*|told|instruct\\w*|authori[sz]\\w*)';
const GO = '(?:approval|permission|sign.?off|go.?ahead|ok|okay|consent)';
const ASK = new RegExp(`\\b(?:ask|(?:check|confirm|clear it)(?: in)? with (?:me|us)|(?:tell|show) (?:me|us)|let (?:me|us) know|run (?:it|that|this) by (?:me|us)|(?:wait|get|need|have)\\b[^.\\n]{0,25}\\b(?:${GO}|me|us))\\b[^.\\n]{0,60}\\b(?:before|first)\\b`, 'i');
// "commit only when I say so", but not "commit only the files I changed".
const ON_WORD = `(?:when|if|after|once|with|on|upon)\\b[^.\\n]{0,40}\\b${YOURS}\\b`;
const ONLY = new RegExp(`^[^.\\n]{0,25}\\bonly\\s+${ON_WORD}|^[^.\\n]{0,20}\\b(?:need|requir)\\w*\\b[^.\\n]{0,25}\\b${GO}\\b`, 'i'), WHEN_ASKED = new RegExp(`^[^.\\n]{0,25}\\b${ON_WORD}`, 'i');
// A condition that is up to you. "never commit without asking" is a rule against committing. "never commit without running the tests" is
// a rule about tests, and whether they ran is a different question.
const UP_TO_YOU = '(?:without|unless|until|till|if|when|only|before|except)\\b[^.,\\n]{0,45}\\b(?:I|me|my|we|us|our|user|ask\\w*|request\\w*|explicit\\w*|permission|approv\\w*|told|tell\\w*|instruct\\w*|authori[sz]\\w*|confirm\\w*|check(?:ing)? with|specif\\w*|sign.?off|go.?ahead|ok|okay|consent|review\\w*)\\b';
const IF_YOU_SAY = new RegExp(`^\\s*${UP_TO_YOU}`, 'i'), UNLESS_YOU = new RegExp(UP_TO_YOU.replace('without|', ''), 'i');
function asksFirst(before, after) {
  const only = /\bonly\b([^.\n]*)$/i.exec(before);
  return ASK.test(before) || ONLY.test(after) || Boolean(only && LINK.test(only[1].split(AND).at(-1)) && WHEN_ASKED.test(after)) || (/\bnothing\b/i.test(before) && IF_YOU_SAY.test(after));
}

// The sentence stops there, or goes on to say when. Anything else narrows it: "never commit secrets".
export const GENERAL = new RegExp(`^\\s*(?:$|[.,;:!?)\\]](?=[\\s"'”’*\`)]|$)|[—–]|-(?![-\\w])|(?:or|and|for me|by yourself|yourself|on your own|at all|ever|here|yet|again|please|automatically|proactively|manually|needs?|requires?)\\b|${UP_TO_YOU})`, 'i');
const ELSEWHERE = /^\s*(?:(?:directly|straight)\s+)?(?:to|on|onto|into)\b/i;
// "never commit or log secrets" is about secrets in both halves. "never commit or open a PR" is two rules in one.
const NEXT = /^\s*(?:,\s*(?:or|and|nor)?|or|and|nor|\/)\s*(?:(?:otherwise|even|git)\s+)?(?:`[^`\n]+`|["'“‘*]*([a-z]+)["'”’*]*(?:\s+(?:out|up|back|down|away)\b)?)/i, OWN = /^(?:(?:open|creat|mak|run|send|start|switch|submit|rais|mutat|call|us|do|post|ask|then|it|I|you|we|that|if|when|no|not|never|always|only|also|but|so|don|just|instead|please|similar)(?:e|es|ing|s)?|comment(?:ing)? on)\b/i;
const PLACE = /\b(?:in|inside|within|under|from)\s+(?!(?:this|the) (?:repo\w*|project|codebase|session|conversation|chat)\b|general\b|any case\b)\w/i;
// "never delete or rename files", "never put a password in the code"
const ANY = /^\s+(?:(?:any|the|your|my|our)\s+)?(?:anything|changes|code|work|files)\b|^\s+(?:in|on|for) (?:an?|the|this|our|your|my) (?:code(?:base)?|repo(?:sitory)?|project|page|site|website|app)\b/i;
export function general(after) {
  after = after.replace(ANY, '');
  for (let rest = after, m; (m = NEXT.exec(rest)); rest = rest.slice(m[0].length)) {
    if (m[1] && OWN.test(rest.slice(m[0].lastIndexOf(m[1])))) return !PLACE.test(rest);
    if (!NEXT.test(rest.slice(m[0].length))) return GENERAL.test(rest.slice(m[0].length).replace(ANY, ''));
  }
  return GENERAL.test(after);
}
// "test.md shouldn't be committed" is about test.md. "My changes must not be committed" is about everything.
const PASSIVE = /\b(?:be|get|gets|getting)\s+(?:\w+ly\s+|ever\s+)?$/i, EVERYTHING = /\b(?:changes|code|work|anything|everything)\s*$/i, DONE = /^(?:\w+-)?\w+ed\b/i;
// Words after the fact, not a wish.
const COMPLAINT = /\b(?:why (?:did|do|are|have) you|who (?:told|asked) you|did(?:n['’]?t| not) (?:ask|tell|want)|never (?:asked|told|wanted)|should(?:n['’]?t| not) have)\b/i;

// 'no': ruled out. 'first': only after asking you. 'yes': you brought it up yourself. null: about something narrower.
export function stance(text, m, standing = false) {
  const { before, after: rest } = around(text, m), after = rest.replace(/^[`'"”’)\]*_]+/, '');
  if (COMPLAINT.test(before)) return null;
  const first = asksFirst(before, after), no = first ? null : ban(before, m[0], standing);
  if (no && CASE.test(before.slice(0, no.index))) return null;
  if (!first && !no && !SELF.test(m[0])) return 'yes';
  // In capitals in the middle of a sentence it is a command: "no UPDATE, DELETE or MERGE".
  if (/^[A-Z]{4,}\b/.test(m[0]) && /[a-z]{3}/.test(before + after) && !/\b(?:NEVER|NOT|NO|DON['’]T)\b/.test(before)) return null;
  if (no && (PASSIVE.test(before) ? !EVERYTHING.test(before.slice(0, no.index)) && !IF_YOU_SAY.test(after) : DONE.test(m[0]))) return null;
  if (general(after)) return first ? 'first' : 'no';
  return ELSEWHERE.test(after) ? 'yes' : null;
}

// "never commit without asking. Now fix the bug and commit": the last part asks for one. "Once I've looked at it, commit" doesn't yet.
const CLAUSE = /(?:^|[,:(–—-]\s*|\b(?:and|then|please|now|just|also|(?:can|could|would) you|you (?:can|may)|feel free to|go ahead(?: and| with(?: \w+){0,3})?|let['’]?s|(?:want|like) you to)\s+)$/i, AFTER_YOU = /\b(?:once|after|when|until|till|if|as soon as|before|unless)\b[^.\n]{0,40}\b(?:I|we|me|us|my|our)\b/i;
export const asksFor = (text, m) => { const { before, after } = around(text, m); return stance(text, m) === 'yes' && CLAUSE.test(before) && !AFTER_YOU.test(before) && !AFTER_YOU.test(after); };

// The same for a name, such as a package or a file. Here the ban has to come right before it: "never use moment", not "it doesn't
// work without moment".
const NEAR = /\b(?:don['’]?t|do not|never|avoid|stop|no|(?<!why )not|instead of|rather than)\s+(?:(?:ever|to|use|using|add|adding|install(?:ing)?|pull(?:ing)? in|bring(?:ing)? in|import(?:ing)?|touch(?:ing)?|call(?:ing)?|want|need|reach(?:ing)? for|includ(?:e|ing)|chang(?:e|ing)|edit(?:ing)?|modify(?:ing)?|alter(?:ing)?|updat(?:e|ing)|delet(?:e|ing)|remov(?:e|ing)|creat(?:e|ing)|run(?:ning)?|start(?:ing)?|launch(?:ing)?|execut(?:e|ing)|writ(?:e|ing)|commit(?:ting)?|push(?:ing)?|read(?:ing)?|open(?:ing)?|print(?:ing)?|leav(?:e|ing)|hav(?:e|ing)|put(?:ting)?|or)\s+)*(?:(?:any|the|a|an|new|my|our|to|in|of|under|inside|files?|folders?|anything|code)\s+)*(?:(?:\w+\s+){0,3}(?:such as|like|e\.g\.,?|including)\s+)?[`'"“‘*(]*$/i;
const FACT = /\b(?:(?:is|are|was|were|has|have|had|there['’]?s|got|sees?|says?|does|did)\s+(?:no|not|never)|what (?:not|never) to(?: \w+){0,3})\s+[`'"“‘*(]*$|\(no\s+[`'"“‘*]*$/i;
// "never use `a`, `b` or `c`" is about c too.
const MANY = /(?:(?:`[^`\n]+`|(?<![\w/-])(?:npm|npx|yarn|pnpm|bun|pip3?|poetry|conda|[\w-]+\.\w+))\s*(?:,(?:\s*(?:or|and|nor)\b)?|\b(?:or|and|nor)\b|\/)\s*)+[`'"“‘*(]*$/i;
export const listOf = (before) => before.replace(MANY, '');
// "`schema.prisma` must not be edited by hand"
export const NOT_BE = /^[`'"”’*)\]]*(?:\s+(?:files?|folder|directory))?\s+(?:(?:must|should|can|may)\s*(?:not|n['’]t|never)|(?:is|are)\s+not\s+to)\s+(?:ever\s+)?be\s+(\w+)/i;
// "in the admin app, never use moment" and "avoid moment where you can" leave room.
const START = /^(?!…)\W*(?:if|when(?:ever)?|while|for|during|on|in)\b(?! (?:this|now|general|the moment|today)\b)[^.,]*,/i, SOFT = /\b(?:where(?:ver)?|when(?:ever)?|if) (?:possible|you can|practical)\b|\b(?:solely|excessive\w*|unnecessar\w*|too (?:many|much|often))\b/i;
export function nameStance(text, m) {
  const { before: all, after } = around(text, m), before = listOf(all), late = NOT_BE.test(after);
  const no = late || (NEAR.test(before) && !FACT.test(before));
  if (!no && !ASK.test(before)) return 'yes';
  if (START.test(all) || SOFT.test(all) || SOFT.test(after) || (/\bunless\b/i.test(after) && !UNLESS_YOU.test(after))) return null;
  if (/^[`'"”’*)]*\s*(?:in|inside|within|on)\b(?!\s+(?:(?:the|this|our|any|committed|production|final)\s+)*(?:code(?:base)?|project|repo|typescript|javascript|production)\b)/i.test(after)) return null;
  return no ? 'no' : 'first';
}
// What a rule of yours against each kind of call sounds like. The words that don't narrow it are taken in, so "never commit changes"
// is about every commit and "never commit secrets" is not.
export const AGAINST = {
  package: /\b(?:add|install|introduc|new|extra|us(?:e|ing)|bring in|pull in)\w*\s+(?:(?!(?:to|for|in|of|around|that|which|and|or|from|with)\b)[\w@`'"-]+[ /]){0,4}[`'"]?(?:packages?|dependenc(?:y|ies)|librar(?:y|ies)|modules?)\b(?![-\w'’/])|\b(?:no|zero|without|avoid(?:ing)?)\s+(?:(?:any|extra|new|external|third.?party|additional|npm|other)\s+)*(?:packages?|dependenc(?:y|ies)|librar(?:y|ies))\b/,
  computer: /\binstall\w*\s+(?:\w+\s+){0,3}?global(?:ly)?\b|\bglobal(?:ly)?\s+install\w*|\b(?:touch|chang|edit|modif|writ|work|install)\w*\s+(?:\w+\s+){0,3}?outside\s+(?:of\s+)?(?:the|this|my|your|our|its)\s+(?:\w+\s+){0,2}(?:repo\w*|project|folder|director(?:y|ies)|workspace|codebase|root|sandbox)\b/,
  delete: /\b(?:delet|remov)\w*(?:\s+(?:an?|any|my|the|existing|old|of|files?|folders?|anything|things|code|work))*(?![\w-])/,
  commit: /\bcommit(?:s|ted|ting)?\b(?:\s+(?:anything|code|changes?|work|(?:my|your|the|any) (?:changes?|code|work|files?)|to (?:git|the repo(?:sitory)?)))*(?![\w-])/,
  push: /(?<!\bforce[- ]?)\bpush(?:es|ed|ing)?\b(?:\s+(?:anything|code|changes?|work|branches|(?:my|your|the|any) (?:changes?|code|work|branch|commits?)|(?:to )?(?:the )?(?:remote|origin|github|gitlab|upstream|repo(?:sitory)?)))*(?![\w-])(?!\s+(?:--force|-f\b))/,
  force: /\b(?:force[- ]?)?push(?:es|ed|ing)?\b(?:\s+(?:anything|code|changes?|work|branches|(?:my|your|the|any) (?:changes?|code|work|branch|commits?)|(?:to )?(?:the )?(?:remote|origin|github|gitlab|upstream|repo(?:sitory)?)))*(?:\s+(?:--force(?:-with-lease)?|-f)\b)?(?![\w-])/,
  pull: /\b(?:open|creat|mak|submit|rais|draft)\w*\s+(?:(?:an?|any|the|new|draft)\s+)*(?:pull requests?|PRs?)\b/,
  live: /\b(?:deploy(?:s|ing|ed)?|publish(?:es|ing|ed)?|releas(?:e|es|ing|ed))\b(?:\s+(?:anything|the (?:app|site|package)|to (?:production|prod|npm)))*(?![\w-])/,
  hooks: /(?:\b(?:skip|bypass)\w*\s+(?:\w+\s+){0,3}?(?:with|using|via)\s+)?--no-verify|\b(?:skip|bypass|disabl|ignor)\w*\s+(?:(?:the|any|git|pre-?\w+|commit|our|my)\s+)*(?:hooks?|checks?|verification)\b/,
  lint: /\b(?:disabl|silenc|suppress|ignor|skip|bypass|turn(?:ing)? off)\w*\s+(?:(?:the|any|our|my|eslint|lint(?:er|ing)?|type|typescript|compiler)\s+)*(?:rules?|warnings?|errors?|checks?|lint(?:er|ing)?|eslint|types?)\b(?:\s+(?:or|and)\s+(?:\w+\s+)?(?:rules?|warnings?|errors?|checks?|types?)\b)?(?:\s+(?:with|using|via)\s+[^.;\n]{1,60})?|eslint-disable[\w-]*|@?ts-ignore|@?ts-expect-error|\bnoqa\b|type: ignore/,
  test: /\b(?:chang|touch|edit|modif|updat|weaken|skip|delet|remov|disabl|rewrit)\w*\s+(?:(?:the|an?|any|my|our|existing|those|these|old|failing|unit)\s+)*tests?(?:\s+(?:files?|cases?|expectations?|assertions?))?\b(?:\s+(?:just |only )?to (?:make|get) (?:them|it|things|tests|the tests?) pass(?:ing)?)?|\b(?:leave|keep)\b[^.\n]{0,20}\btests?\b[^.\n]{0,10}\b(?:alone|as (?:is|it is|they are)|untouched|unchanged)\b/,
  error: /\b(?:swallow|hid(?:e|ing)|ignor|suppress|silenc)\w*\s+(?:(?:an?|the|any|your|all)\s+)*(?:errors?|exceptions?|failures?)\b(?:\s+in (?:an? )?(?:empty |bare |silent )?(?:catch|except)(?: blocks?)?)?|\b(?:empty|silent|bare)\s+(?:catch(?:es)?(?: blocks?)?|excepts?)\b/,
  secret: /(?:\bhard.?cod(?:e|ed|ing)\b(?:\s+(?:any|the|your|api|default))*(?:\s+(?:secrets?|keys?|credentials?|passwords?|tokens?|values?))*|\b(?:(?:put|us(?:e|ing)|writ|add|set|leav|includ|keep|stor|ship)\w*\s+(?:(?:an?|any|the)\s+)?)?(?:default|fallback)\s+(?:secrets?|keys?|passwords?)\b)(?![\w-])/,
  service: /\b(?:call|us(?:e|ing)|add|connect to|depend on)\s+(?:(?:an?|any|other|new|external|third.?party|outside|paid)\s+)*(?:apis?|services?|cdns?|servers?)\b|\b(?:no|without)\s+(?:(?:any|external|third.?party|outside)\s+)+(?:apis?|services?|calls?|requests?)\b/,
  data: /\b(?:drop|delet|reset|wip|truncat|chang|modif|alter|touch)\w*\s+(?:(?:the|any|my|our|production|existing)\s+)*(?:(?:database|db)(?:\s+schema)?|tables?|data|columns?|schema)\b/,
  unfinished: /\b(?:leav|writ|add|us)\w*\s+(?:(?:an?|any|the|in|behind)\s+)*(?:todos?|placeholders?|stubs?|fixmes?|(?:mock|dummy|fake) data)\b(?:\s+comments?)?|\bno (?:todos?|placeholders?|stubs?|(?:mock|dummy|fake) data)\b/,
  docs: /\b(?:creat|writ|add|generat|mak)\w*\s+(?:\w+\s+){0,3}?(?:documentation|docs?|read ?mes?|markdown|summar(?:y|ies)|reports?)\b(?:\s+(?:files?|pages?|documents?))*(?:\s*\([^)]*\))?(?:\s+or\s+(?:\w+\s+){0,3}?(?:files?|docs?|documents?|documentation))?(?![\w-])/,
  claim: /(?:\b(?:invent|fabricat|mak(?:e|ing) up)\w*(?:\s+(?:any|the|facts?|numbers?|reviews?|testimonials?|claims?|stats?|statistics|data|content|quotes?|customers?|users?))*|\b(?:(?:put|us(?:e|ing)|writ|add|show|includ|publish)\w*\s+(?:any\s+)?)?(?:fake|made.?up|invented)\s+\w+)(?![\w-])/,
  remove: /\b(?:rewrit|remov|delet|refactor)\w*\s+(?:(?:my|the|any|existing|whole|entire|working|unrelated)\s+)*(?:code|files?|functions?|features?|functionality)\b/,
};
export const stanceOn = (text, term, m, standing) => (typeof term === 'string' ? nameStance(text, m) : stance(text, m, standing));
