---
name: calls
description: Shows the decisions you made in this session that the person never asked for. Use it when they type "who asked?", or want to know what you decided, added, changed or deleted without asking them.
allowed-tools: Bash(node *whoasked.mjs*)
---

The person wants to see the calls you made without asking them. Don't answer from memory. The log shows what really happened.

1. Run this from the project folder:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/bin/whoasked.mjs" --text --session=${CLAUDE_SESSION_ID}
   ```

   If those two names aren't filled in above, run `bin/whoasked.mjs` from the folder two levels above this file's folder, with only `--text`.
2. Show the numbered list exactly as it was printed. Don't defend a call, explain it, soften it or leave one out.
3. Ask which numbers to undo and which to explain. Change nothing until they answer.
4. Undo exactly what they named, and say how you did it. If undoing one would lose later work or break something else, say so first.
