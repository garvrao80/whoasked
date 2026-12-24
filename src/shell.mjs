// Understands just enough shell to tell what an agent ran. Bash, Git Bash, PowerShell and cmd, loosely. Runs nothing.

const unextended = (w) => w.replace(/^.*[\\/]/, '').replace(/\.(exe|cmd|bat|ps1)$/i, '').toLowerCase();

const HEREDOC = /<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1([^\n]*)\n([\s\S]*?)\n[ \t]*\2(?=\s|$)/g;
const HERESTRING = /@(['"])[ \t]*\r?\n[\s\S]*?\r?\n\1@/g;

// One command line as a list of simple commands, each a list of words with the quotes taken off.
export function split(cmd) {
  const text = String(cmd ?? '').replace(HEREDOC, '$3').replace(HERESTRING, "''").replace(/[\\`]\r?\n/g, ' ');
  const out = [];
  let words = [], word = '', open = false, quote = '';
  const endWord = () => { if (open) words.push(word); word = ''; open = false; };
  const endCommand = () => { endWord(); const w = bare(words); if (w.length) out.push(w); words = []; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], next = text[i + 1] ?? '';
    if (quote) {
      if (ch === quote) quote = '';
      else if (ch === '\\' && quote === '"' && /["\\$`]/.test(next)) word += text[++i];
      else word += ch;
    } else if (ch === '"' || ch === "'") { quote = ch; open = true; }
    else if (ch === '\\' && next && !/[\w.]/.test(next)) { word += text[++i]; open = true; }
    else if (ch === '\n' || ch === ';') endCommand();
    else if (/\s/.test(ch)) endWord();
    else if (ch === '&' && (word.endsWith('>') || next === '>')) { word += ch; open = true; }
    else if (ch === '&' || ch === '|') { if (next === ch) i++; endCommand(); }
    else if (ch === '(' || ch === ')' || ((ch === '{' || ch === '}') && !open && /\s|;|$/.test(next))) endCommand();
    else if (ch === '#' && !open) { while (i + 1 < text.length && text[i + 1] !== '\n') i++; }
    else { word += ch; open = true; }
  }
  endCommand();
  return out;
}

// Drop what comes before the command itself: VAR=x, sudo, do, then.
function bare(words) {
  let i = 0;
  while (i < words.length && (/^[A-Za-z_]\w*=/.test(words[i]) || /^(sudo|time|nohup|command|exec|env|cross-env|then|do|else|if|while|!|&)$/.test(words[i]))) i++;
  return words.slice(i);
}

export const name = (words) => unextended(words[0] ?? '');
const plain = (words) => words.filter((w) => !w.startsWith('-'));
const isRedirect = (w) => /^(?:\d|&)?>>?/.test(w);

function withoutRedirects(words) {
  const out = [];
  for (let i = 0; i < words.length; i++) {
    if (isRedirect(words[i])) { if (/^(?:\d|&)?>>?$/.test(words[i])) i++; continue; }
    if (words[i] === '<') { i++; continue; }
    out.push(words[i]);
  }
  return out;
}

/* ---------- Packages ---------- */

const TAKES_VALUE = /^(--filter|-F|--prefix|-C|--dir|--cwd|--registry|--workspace|--tag|--omit|--include|--index-url|-i|--extra-index-url|--group|--extra|--python|-p|--features|--vers|--version|--source|--framework)$/;
function names(words, { short = /$^/ } = {}) {
  const out = [];
  for (let i = 0; i < words.length; i++) {
    if (TAKES_VALUE.test(words[i]) && !short.test(words[i])) { i++; continue; }
    if (!words[i].startsWith('-')) out.push(words[i]);
  }
  return out;
}
const npmName = (w) => /^(?:github:)?(@[\w.-]+\/[\w.-]+|[\w][\w.-]*(?:\/[\w.-]+)?)(?:@.*)?$/.exec(w)?.[1];
const pipName = (w) => /^([A-Za-z][\w.-]*)(?:\[.*\])?(?:[=<>~!].*)?$/.exec(w)?.[1];

// { did: 'add' | 'remove', names, machine } or null. machine: it changes the computer, not the project.
export function packages(raw) {
  const words = withoutRedirects(raw), cmd = name(words), rest = words.slice(1);
  const found = (did, list, more = {}) => {
    const clean = [...new Set(list.filter(Boolean))].filter((n) => !/^(pip|setuptools|wheel|npm|corepack)$/.test(n) && !n.startsWith('$'));
    return clean.length ? { did, names: clean, machine: false, ...more } : null;
  };
  if (/^(npm|pnpm|yarn|bun)$/.test(cmd)) {
    if (/^(run|exec|create|init|dlx|x|test|start|config|cache|view|info|why|ls|list|audit|publish)$/.test(plain(rest)[0] ?? '')) return null;
    const at = rest.findIndex((w) => /^(i|install|add|in|uninstall|un|remove|rm|r)$/.test(w));
    if (at < 0) return null;
    const dev = rest.some((w) => /^(-D|--save-dev|--dev|-d)$/.test(w));
    const machine = rest.some((w) => /^(-g|--global)$/.test(w)) || rest[0] === 'global';
    const list = names(rest.slice(at + 1)).filter((w) => !/^[./~]|^file:|:\/\//.test(w)).map(npmName);
    return found(/^(i|install|add|in)$/.test(rest[at]) ? 'add' : 'remove', list, { dev, machine, node: true });
  }
  const py = /^(python|python3|py)$/.test(cmd) && rest[0] === '-m' ? rest.slice(1) : /^pip3?$/.test(cmd) ? words : cmd === 'uv' ? rest : null;
  if (py) {
    const verb = /^pip3?$/.test(py[0]) ? py[1] : cmd === 'uv' ? py[0] : '';
    const args = py.slice(/^pip3?$/.test(py[0]) ? 2 : 1);
    if (/^(install|add|uninstall|remove)$/.test(verb ?? '')) {
      const list = [];
      for (let i = 0; i < args.length; i++) {
        if (/^(-r|--requirement|-e|--editable|-c|--constraint|-t|--target)$/.test(args[i]) || TAKES_VALUE.test(args[i])) { i++; continue; }
        if (!args[i].startsWith('-') && !/^[./~]|:\/\/|[\\/]/.test(args[i])) list.push(pipName(args[i]));
      }
      return found(/^(install|add)$/.test(verb) ? 'add' : 'remove', list);
    }
    return null;
  }
  const two = `${cmd} ${rest[0] ?? ''}`;
  if (/^(poetry|cargo|bundle|pdm|mix|deno|rye) (add|remove)$/.test(two)) return found(rest[0] === 'add' ? 'add' : 'remove', names(rest.slice(1)).map((w) => w.replace(/^(npm|jsr):/, '').replace(/(?!^)@.*$/, '')));
  if (/^(pipenv|gem|composer|conda|mamba) (install|require|uninstall|remove)$/.test(two)) return found(/^(install|require)$/.test(rest[0]) ? 'add' : 'remove', names(rest.slice(1)).map((w) => (cmd === 'composer' ? w.replace(/:.*$/, '') : pipName(w))));
  if (two === 'go get') return found('add', plain(rest.slice(1)).filter((w) => !w.startsWith('.')).map((w) => w.replace(/@.*$/, '')));
  if (two === 'dotnet add') return found('add', [plain(rest.slice(rest.indexOf('package') + 1))[0]]);
  if (/^(flutter|dart) pub$/.test(two) && rest[1] === 'add') return found('add', plain(rest.slice(2)).map((w) => w.replace(/:.*$/, '')));
  if (/^(brew|apt|apt-get|dnf|yum|pacman|apk|snap|winget|choco|scoop|port) /.test(two) && rest.some((w) => /^(install|add|-S|-Sy|-Syu)$/.test(w))) {
    const list = names(rest.filter((w) => !/^(install|add)$/.test(w)), { short: /^-i$/ }).map((w) => w.replace(/=.*$/, ''));
    return found('add', list, { machine: true });
  }
  return null;
}

// npx create-next-app shop  ->  "create-next-app"
export function scaffold(words) {
  const [a, b] = plain(words.slice(1));
  const cmd = name(words);
  const tidy = (w) => w?.replace(/(?!^)@.*$/, '');
  if (/^(npx|bunx)$/.test(cmd) && /^(create-|@[\w-]+\/create|degit$|sv$|nuxi$)/.test(a ?? '')) return tidy(a);
  if (/^(npm|pnpm|yarn|bun)$/.test(cmd) && /^(create|init|dlx|x)$/.test(a ?? '') && b) return /^(dlx|x)$/.test(a) ? (/^create-/.test(b) ? tidy(b) : null) : `create-${tidy(b)}`;
  if (cmd === 'django-admin' && a === 'startproject') return 'Django';
  if (cmd === 'rails' && a === 'new') return 'Rails';
  return null;
}

/* ---------- Files ---------- */

export function removed(raw) {
  const words = withoutRedirects(raw), cmd = name(words);
  if (cmd === 'git' && words[1] === 'rm') return words.includes('--cached') ? [] : plain(words.slice(2));
  if (/^(rm|unlink|trash|shred)$/.test(cmd)) return plain(words.slice(1));
  if (/^(rmdir|rd|del|erase)$/.test(cmd)) return plain(words.slice(1)).filter((w) => !/^\/[a-z]$/i.test(w));
  if (/^(remove-item|ri)$/.test(cmd)) {
    const out = [];
    for (let i = 1; i < words.length; i++) {
      if (/^-(erroraction|ea|include|exclude|filter)$/i.test(words[i])) { i++; continue; }
      if (!words[i].startsWith('-')) out.push(...words[i].split(',').filter(Boolean));
    }
    return out;
  }
  if (cmd === 'find' && words.includes('-delete')) return [words[words.indexOf('-name') + 1] ?? words[1]].filter(Boolean);
  return [];
}

// Files a command makes, so that deleting them later is not news.
export function made(raw) {
  const cmd = name(raw), words = withoutRedirects(raw), args = plain(words.slice(1)), out = [];
  raw.forEach((w, i) => { const m = /^(?:\d|&)?>>?(.*)$/.exec(w); if (m) out.push(m[1] || raw[i + 1]); });
  words.forEach((w, i) => {
    if (/^(-o|--output|--out|--outfile|-OutFile|--screenshot|--path)$/i.test(w)) out.push(words[i + 1]);
    const m = /^--(?:output|out|outfile|screenshot|path)=(.+)$/.exec(w);
    if (m) out.push(m[1]);
  });
  if (/^(touch|mkdir|tee|new-item|ni|set-content|out-file|md)$/.test(cmd)) out.push(...args);
  if (/^(cp|mv|copy|move|copy-item|move-item|ln)$/.test(cmd) && args.length > 1) out.push(args.at(-1));
  if (cmd === 'git' && args[0] === 'clone') out.push(args[2] ?? args[1]?.replace(/^.*\/|\.git$/g, ''));
  return out.filter((f) => f && !/^&?\d$|^\/dev\/|^nul$/i.test(f));
}

// Files written with a heredoc: cat > file <<'EOF'
export function heredocs(cmd) {
  const out = [];
  for (const m of String(cmd ?? '').matchAll(new RegExp(HEREDOC.source, 'g'))) {
    const lineStart = cmd.lastIndexOf('\n', m.index) + 1;
    const line = cmd.slice(lineStart, m.index) + m[3];
    const to = /(?:^|[;&|\s])(?:cat|tee)\b[^;&|]*?(?:>\s*|\btee\s+(?:-a\s+)?)(['"]?)([^\s'"<>;&|]+)\1/.exec(line);
    if (to && !/>>|tee\s+-a/.test(line)) out.push({ file: to[2], content: m[4] });
  }
  return out;
}

const AUTHORS = /^(sed|perl|awk|python\d?(\.\d+)?|py|node|deno|ruby|php|tee|cat|echo|printf|ed|ex|cp|mv|set-content|add-content|out-file|new-item|powershell|pwsh)$/;
const BRINGS_IN = /^(checkout|switch|pull|merge|rebase|stash|reset|restore|cherry-pick|revert|clone|apply|am|worktree|submodule|fetch)$/;
// Did the agent write these file changes itself, or did a tool such as git pull or an installer bring them in?
export function writesByHand(cmd) {
  const all = split(cmd);
  return all.some((w) => AUTHORS.test(name(w))) && !all.some((w) => (name(w) === 'git' && BRINGS_IN.test(plain(w.slice(1))[0] ?? '')) || packages(w) || scaffold(w));
}

export const isTestRun = (words) => {
  const line = [name(words), ...words.slice(1)].join(' ');
  return /^(npm|pnpm|yarn|bun)( run)? (t|test\S*|vitest|jest)\b|^(npx |bunx |pnpm exec |yarn )?(jest|vitest|mocha|ava|playwright test|cypress run|karma)\b|^node .*--test\b|^(python\d? -m )?(pytest|unittest)\b|^(uv|poetry) run pytest\b|^(go|cargo|dotnet|mix|rails|swift|flutter|deno|make|gradle|gradlew|mvn) test\b|^(rspec|phpunit|ctest)\b/.test(line);
};
