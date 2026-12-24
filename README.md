# whoasked

Your coding agent made 12 calls. Who asked?

![A yellow permission slip that says “Committed to git”. Did you ask? “You said not to: Never commit without asking me.” Did it tell you? “No.” Below it are three buttons: Keep it, Undo it, Ask why.](docs/screenshot.png)

Agents settle things without telling you. They add a package, change a test so it passes, make up “Trusted by 10,000+ customers”, or commit when you said not to. `whoasked` reads the log your agent already keeps, finds those calls, and hands you each one as a permission slip you never signed.

Keep it, undo it, or ask why. Then paste the reply it writes back into your session, and the rules it suggests into your `CLAUDE.md` or `AGENTS.md`.

## Use it

```bash
npx github:garvrao80/whoasked          # your latest session in this folder
npx github:garvrao80/whoasked --all    # all your sessions, and what each one had
npx github:garvrao80/whoasked --demo   # or try it on a made-up one
```

It works with **Claude Code** and **Codex**, on their command lines and in their apps. You need [Node](https://nodejs.org) 20 or newer. There is nothing else to install.

## What it finds

| | For example |
| --- | --- |
| Against your word | committed after you wrote “never commit without asking me” |
| Your own rules | ran `npm` when your `CLAUDE.md` says pnpm, changed a file you said to leave alone, never ran the linter you asked for |
| Tests | changed what a test expects, skipped one, or signed off while they were failing |
| Security | wrote a default secret into the code, let any website call your server |
| Made-up claims | “Trusted by 10,000+ teams” on a page for something with no users |
| Your code | removed a function, rewrote a whole file, deleted files, threw away uncommitted work |
| Choices | packages, AI models, where data is kept, outside services, licences |
| Numbers | timeouts, limits, prices and game speeds you never gave |
| Loose ends | hidden errors, silenced warnings, “in production you would…” |
| Your computer | global installs and settings, files outside the project |

## How it decides

Every find gets three questions:

1. **Did you ask?** If you mentioned it, or your `CLAUDE.md` or `AGENTS.md` does, it isn’t shown. If you ruled it out, it goes on top, with your own words next to it.
2. **Did you get a say?** If the agent proposed it and you replied before it happened, it isn’t shown.
3. **Did it tell you?** If it did, the slip quotes it. If it only came close, the slip shows you the closest thing it said. If not, the slip says which words it looked for.

Anything that has been undone since is left out too.

This part uses no AI, costs nothing and takes a moment. It would rather miss a call than accuse your agent of one it didn’t make.

### Look deeper

Some calls don’t show up as a pattern, such as a feature nobody wanted or a request that was cut short. **Look deeper** has your own Claude Code or Codex read the session, on your own plan. Each call it reports has to quote the log, and if the quote isn’t there, the call is dropped. No command line installed? Copy the prompt into any AI chat and paste the reply back.

## Privacy

- It only reads your logs. It never changes them, and it never touches your code.
- The page runs on your computer and can’t be reached from anywhere else.
- Nothing is sent anywhere unless you press **Look deeper**. Things that look like keys or passwords are hidden first.
- Your decisions and the counts for the list of sessions are kept in `~/.whoasked`. Delete the folder to forget them.
- The picture you can share has the counts only.

## Good to know

- If you pressed “Allow” on something the agent wanted to do, the log doesn’t always say so. It can still turn up as a slip.
- It matches words, so an unusual way of asking can slip past it. If something is shown that you did ask for, please [open an issue](../../issues) with the two sentences involved.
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

There are no dependencies and no build step.

```bash
npm test
npm run demo
```

What it looks for is in [`src/find.mjs`](src/find.mjs), how it reads your rules is in [`src/words.mjs`](src/words.mjs) and [`src/house.mjs`](src/house.mjs). Everything it looks for has a test for when it should speak up and when it should stay quiet.

Also worth a look: [you-decided](https://github.com/keemgdeok/you-decided) goes the other way and reports the decisions *you* made in the chat.

[MIT](LICENSE). The typeface is [Archivo](https://github.com/Omnibus-Type/Archivo), under the [Open Font License](src/ui/archivo-LICENSE.txt).
