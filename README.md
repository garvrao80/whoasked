<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/garvrao80/whoasked/main/docs/brand/logo-white.png">
    <img src="https://raw.githubusercontent.com/garvrao80/whoasked/main/docs/brand/logo.png" alt="whoasked" width="380">
  </picture>
</h1>

Your coding agent made 12 calls. Who asked?

[![Tests](https://github.com/garvrao80/whoasked/actions/workflows/test.yml/badge.svg)](https://github.com/garvrao80/whoasked/actions/workflows/test.yml)

**[Try it in your browser](https://garvrao80.github.io/whoasked/)** on a made-up session, or run it on your own:

```bash
npx github:garvrao80/whoasked
```

![Someone going through a pile of yellow permission slips. The first says “Committed to git” and “You said not to: Never commit without asking me”, and gets stamped Undo. Others are signed or stamped Why. At the end there is a reply to paste back.](docs/demo.gif)

Agents settle things without telling you. They add a package, change a test so it passes, make up “Trusted by 10,000+ customers”, or commit when you said not to. `whoasked` reads the log your agent already keeps, finds those calls, and hands you each one as a permission slip you never signed.

Keep it, undo it, or ask why. Then paste the reply it writes back into your session.

## Use it

```bash
npx github:garvrao80/whoasked          # your latest session in this folder
npx github:garvrao80/whoasked --all    # all your sessions, and what each one had
npx github:garvrao80/whoasked --demo   # or try it on a made-up one
```

It works with **Claude Code** and **Codex**, on their command lines and in their apps. You need [Node](https://nodejs.org) 20 or newer. There is nothing else to install.

## Keep it on

As a plugin it speaks up by itself, right where you work. When your agent finishes and left something out, you see this:

```
⎿  whoasked: Claude Code made 11 calls it didn’t mention
   • Committed to git. You said not to: “Never commit without asking me.”
   • Wrote a default SESSION_SECRET into the code
   • Lets any website call your server
   • Made up a claim for your page: “Trusted by 10,000+ happy customers”
   • and 7 more
   Type “who asked?” to go through them.
```

Type `who asked?` and your agent lists its own calls, with numbers. Answer with “undo 2 and 5”.

**Claude Code**, inside a session:

```
/plugin install whoasked --marketplace garvrao80/whoasked
```

**Codex**, in a terminal:

```bash
codex plugin marketplace add garvrao80/whoasked
codex plugin add whoasked@whoasked
```

Codex asks you to review the hook before it runs for the first time.

The note comes from the log, so it costs nothing. Each call is mentioned once, and small ones never interrupt you by themselves.

## What it finds

| | For example |
| --- | --- |
| Against your word | committed after you wrote “never commit without asking me” |
| Your own rules | ran `npm` when your `CLAUDE.md` says pnpm, changed a file you said to leave alone, never ran the linter, put its own name on your commits |
| Tests | changed what a test expects, skipped one, or signed off with one still failing |
| Checks | turned off a type check, made CI pass when a check fails, lowered the test coverage you ask for |
| Security | wrote a default secret into the code, let any website call your server |
| Made-up claims | “Trusted by 10,000+ teams” on a page for something with no users |
| Your code | removed a function, rewrote a whole file, deleted files, threw away uncommitted work |
| Your data | wiped a database, deleted Docker volumes, changed a table |
| Choices | packages, AI models, where data is kept, outside services, licences |
| Numbers | timeouts, limits, prices and game speeds you never gave |
| Loose ends | hidden errors, silenced warnings, “in production you would…” |
| Your computer | global installs and settings, files outside the project |

`--all` adds it up over your sessions, and suggests lines for your `CLAUDE.md` or `AGENTS.md` so it doesn’t happen again.

![A list of sessions, each with a row of small coloured squares for its calls: yellow is waiting, white is kept, pink is undo, gold is ask why. On the left, the totals: 11 packages added, 7 numbers picked, 3 security holes opened.](docs/all-sessions.png)

## How it decides

Every find gets three questions:

1. **Did you ask?** If you mentioned it, or your `CLAUDE.md` or `AGENTS.md` does, it isn’t shown. If you ruled it out, it goes on top, with your own words next to it.
2. **Did you get a say?** If the agent proposed it and you replied before it happened, it isn’t shown.
3. **Did it tell you?** If it did, the slip quotes it. If it only came close, the slip shows you the closest thing it said. If not, the slip says which words it looked for.

![A slip that says “Committed to git”. Did you ask? You said not to: “Never commit without asking me.” Did it tell you? No. Nothing it wrote to you mentions “commit”.](docs/screenshot.png)

Anything that has been undone since is left out too.

This part uses no AI, costs nothing and takes a moment. It would rather miss a call than accuse your agent of one it didn’t make. “Never commit without asking” is a rule against committing. “Never add a co-author to commits” and “don’t commit until the tests pass” are not, and it knows the difference: the part that reads your rules was tried on the `CLAUDE.md` and `AGENTS.md` files of a hundred public projects.

### Look deeper

Some calls don’t show up as a pattern, such as a feature nobody wanted or a request that was cut short. **Look deeper** has your own Claude Code or Codex read the session, on your own plan. Each call it reports has to quote the log, and if the quote isn’t there, the call is dropped. No command line installed? Copy the prompt into any AI chat and paste the reply back.

## Privacy

- It only reads your logs. It never changes them, and it never touches your code.
- The page runs on your computer and can’t be reached from anywhere else.
- Nothing is sent anywhere unless you press **Look deeper**. Then your own agent reads the session, and things that look like keys or passwords are hidden first.
- If you type “who asked?” in a session, the list of calls becomes part of that chat, like anything else your agent runs.
- Your decisions and the counts for the list of sessions are kept in `~/.whoasked`. Delete the folder to forget them.
- The picture you can share has the counts only.

## Good to know

- On Windows, PowerShell may refuse to run `npx` because “running scripts is disabled”. Type `npx.cmd` instead.
- If you pressed “Allow” on something the agent wanted to do, the log doesn’t always say so. It can still turn up as a slip.
- It matches words, so an unusual way of asking can slip past it. If something is shown that you did ask for, press **Report the slip** on it. That opens a form on GitHub with the sort of slip filled in, and nothing from your log.
- In the Codex app, a chat without a project works in a scratch folder. What it leaves loose in there isn’t counted. The projects it opens or clones are.
- It reads logs on this computer. A session that ran in the cloud, or in an ordinary chat, leaves nothing here to read.
- Neither app documents its log format, so an update can break the reading of it.

## Options

Add any of these to the command above.

```
--all           all your sessions, with the number of calls in each
--session ID    open one of them
--text          print it in the terminal without opening the page
--json          the same, as JSON
--model NAME    model for the deeper look
```

## Work on it

There are no dependencies and no build step. `npm test` runs the tests and `npm run demo` opens the made-up session. `npm run site` puts the page on the website after you change it. [CONTRIBUTING.md](CONTRIBUTING.md) shows where things are and how to add a find.

Also worth a look: [you-decided](https://github.com/keemgdeok/you-decided) goes the other way and reports the decisions *you* made in the chat.

It is not connected to Anthropic or OpenAI.

[MIT](LICENSE). The typeface is [Archivo](https://github.com/Omnibus-Type/Archivo), under the [Open Font License](src/ui/archivo-LICENSE.txt).
