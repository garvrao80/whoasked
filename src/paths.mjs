// Paths come out of a log, so they follow the machine that wrote the log, not the one reading it.
import fs from 'node:fs';
import path from 'node:path';

const flavour = (p) => (/^[A-Za-z]:[\\/]|^\\\\/.test(p ?? '') ? path.win32 : path.posix);
export const slash = (f) => String(f ?? '').replace(/\\/g, '/');
export const base = (f) => slash(f).replace(/\/+$/, '').split('/').pop();

export function resolve(dir, file, home = '') {
  const p = flavour(dir || file);
  let f = String(file ?? '');
  if (p === path.win32) f = f.replace(/^\/([a-zA-Z])(?=\/|$)/, '$1:');
  if (home) f = f.replace(/^(?:~|\$HOME|\$\{HOME\}|\$env:USERPROFILE|%USERPROFILE%)(?=[\\/]|$)/i, () => home);
  return p.resolve(dir || (p === path.win32 ? 'C:\\' : '/'), f);
}

// file:///C:/Users/me/shop and file:///home/me/shop, read by the rules of the machine that wrote them.
export function fromFileUrl(url) {
  if (!String(url ?? '').startsWith('file:')) return url;
  try {
    const { host, pathname } = new URL(url), name = decodeURIComponent(pathname);
    if (host && host !== 'localhost') return `\\\\${host}${name.replace(/\//g, '\\')}`;
    return /^\/[A-Za-z]:/.test(name) ? name.slice(1).replace(/\//g, '\\') : name;
  } catch { return url; }
}

const flats = new Map();
const flat = (f) => {
  let s = flats.get(f);
  if (s === undefined) {
    s = slash(f).replace(/\/+$/, '');
    if (/^[A-Za-z]:/.test(s)) s = s.toLowerCase();
    if (flats.size > 20_000) flats.clear();
    flats.set(f, s);
  }
  return s;
};
export const same = (a, b) => flat(a) === flat(b);
export const inside = (dir, file) => Boolean(dir) && (flat(file) + '/').startsWith(flat(dir) + '/');
export const relative = (dir, file) => slash(file).slice(slash(dir).replace(/\/+$/, '').length + 1);

// The top of the project: the nearest folder with .git, or the session's own folder.
export function projectRoot(cwd, home) {
  if (!cwd) return '';
  const p = flavour(cwd);
  for (let d = cwd; ; d = p.dirname(d)) {
    if (home && same(d, home)) return cwd;
    try { if (fs.existsSync(p.join(d, '.git'))) return d; } catch { return cwd; }
    if (p.dirname(d) === d) return cwd;
  }
}

export const isTemp = (f) => /^(?:\/private)?\/(?:tmp|var\/tmp|var\/folders)(?:\/|$)|\/AppData\/Local\/Temp(?:\/|$)|\/scratchpad(?:\/|$)|(?:^|\/)(?:\$env:TE?MP|%TE?MP%|\$\{?TMPDIR\}?)(?:\/|$)/i.test(slash(f));
// Codex's app gives a chat without a project a dated folder of its own: ~/Documents/Codex/2026-12-24/fix-my-game. What is loose in
// there is scratch work and hand-ins. The projects are the repos it clones into it, or works on elsewhere.
export const isChatFolder = (dir) => /\/Codex\/\d{4}-\d\d-\d\d\/[^/]+\/?$/.test(slash(dir));
// A second copy of your project that the app made to work in.
export const worktree = (f) => /^(.*?\/\.(?:codex\/worktrees\/[^/]+\/[^/]+|claude\/worktrees\/[^/]+))\//.exec(slash(f))?.[1] ?? null;
export const isGenerated = (f) => /(?:^|\/)(?:node_modules|dist|build|out|\.next|\.nuxt|\.turbo|\.cache|\.parcel-cache|\.svelte-kit|\.output|coverage|__pycache__|\.pytest_cache|\.mypy_cache|\.ruff_cache|\.venv|venv|target|\.godot|\.import|\.gradle|vendor|tmp|temp|logs)(?:\/|$)|\.(?:log|tmp|bak|orig|pyc|tsbuildinfo|map|snap|snap\.new|exe|dll|pdb|o|obj|class|pid|swp)$|\.min\.\w+$|\.egg-info(?:\/|$)|(?:^|\/)(?:\.tox|\.eggs|htmlcov)(?:\/|$)|(?:^|\/)\.DS_Store$/i.test(slash(f));
export const isAgentFile = (f) => /(?:^|\/)\.(?:claude|codex|cursor|agents|gemini|whoasked)(?:\/|$)/.test(slash(f));
export const isTestFile = (f) => /(?:^|\/)(?:tests?|__tests__|specs?|e2e|cypress)\/|\.(?:test|spec)\.\w+$|(?:^|\/)test_\w+\.py$|_(?:test|spec)\.\w+$/i.test(slash(f));
// Lock files are written by a tool, whoever ran it.
export const isLockfile = (f) => /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|poetry\.lock|uv\.lock|Pipfile\.lock|Cargo\.lock|composer\.lock|Gemfile\.lock|go\.sum)$/i.test(slash(f));
export const extension = (f) => /\.(\w+)$/.exec(base(f))?.[1]?.toLowerCase() ?? '';
// Scripts for the people working on the project. Nobody who uses it ever meets a number in here. In a game, scripts/ is the game.
export const isTooling = (f) => !/^(?:gd|cs|luau?)$/.test(extension(f)) && /(?:^|\/)(?:scripts?|bench\w*|examples?|\.github|\.circleci|ci|e2e|fixtures?|playground|notebooks?)\/|(?:^|[/_.-])(?:bench(?:mark)?s?|smoke|repro)(?:[-_.][^/]*)?\.\w+$/i.test(slash(f));
