# Working on whoasked

```bash
git clone https://github.com/garvrao80/whoasked && cd whoasked
npm test          # no install needed
npm run demo      # opens the made-up session
```

The one rule for everything it finds: **it would rather miss a call than accuse an agent of one it didn’t make.** A slip that is wrong costs more trust than ten that are missing.

## The best thing you can send

A slip that was wrong, or a call it missed. Press **Report the slip** on it, or [open an issue](../../issues/new), with the two sentences involved: what you typed, and what the agent did or said. Leave out anything private. A made-up version that goes wrong the same way is just as good.

## Where things are

| | |
| --- | --- |
| `src/sessions.mjs` | reads the logs of Claude Code and Codex into one list of steps: you typed, it said, it changed a file, it ran a command |
| `src/find.mjs` | goes through those steps and finds the calls |
| `src/house.mjs` | holds the agent against rules of yours that name something: a command, a file, a word of code |
| `src/words.mjs` | decides what a sentence of yours means: “commit it”, “never commit”, “only commit when I ask” |
| `src/shell.mjs`, `src/paths.mjs` | what a command does, and which files are yours |
| `src/deep.mjs` | the prompt for **Look deeper**, and the check of every quote in the reply |
| `src/hook.mjs`, `hooks/`, `skills/`, `.claude-plugin/` | the plugin for Claude Code and Codex |
| `src/server.mjs`, `src/ui/` | the page |
| `src/demo.mjs`, `src/demo/` | the made-up session behind `--demo` and the website |
| `docs/` | the website. After you change the page or a find, run `npm run site` to bring it up to date. A test reminds you |
| `docs/brand/` | the logo |

## Adding a find

1. Write it as a function in `src/find.mjs` that takes the session and returns what it found, and add it to the list of `RULES` at the bottom. The ones around it show the shape.
2. Give it `terms`: the words that would show you asked for it, or that the agent told you.
3. If people write rules about it, add what those sound like to `AGAINST` in `src/words.mjs`, and a line to suggest in `src/advice.mjs`.
4. Add two tests to `test/find.test.mjs`: one where it should speak up, and one that looks alike where it should stay quiet.

Tests use made-up sessions only. Please don’t add a real log, even a trimmed one.
