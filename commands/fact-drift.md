---
description: Check cited facts against upstream sources and local citation files.
---

Use the `fact-drift` skill from this plugin and follow its `SKILL.md` exactly.

Arguments: `$ARGUMENTS`

Important:
- Treat `ERROR`, `NOT_FOUND`, `NEW`, `DRIFT`, and `CONTENT_MISMATCH` as not verified.
- In `--ci` mode, do not edit files and report failure if any target is not `OK`.
- Never refresh a baseline from an unreadable page or without an exact source quote.
