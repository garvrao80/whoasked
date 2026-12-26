# Security

whoasked reads your agent’s logs, which can hold private things, and opens a page on your own computer. These are the promises to hold it to:

- It never changes a log and never touches your code.
- The page answers only on `127.0.0.1`, and only to a link with the key it made for that run.
- Nothing is sent anywhere unless you press **Look deeper**. That runs your own `claude` or `codex` command.
- It has no dependencies, so there is nothing else to trust.

Found a way around one of them? Please don’t put the details in a public issue. If the **Security** tab has a **Report a vulnerability** button, use that. Otherwise [open an issue](https://github.com/garvrao80/whoasked/issues/new?title=Security) that only says you found something, and I’ll get in touch.

Fixes go into the newest version.
