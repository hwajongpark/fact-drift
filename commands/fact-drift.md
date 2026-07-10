---
description: Check cited facts against upstream sources and local citation files.
---

Use the `fact-drift` skill from this plugin and follow its `SKILL.md` exactly.

Arguments: `$ARGUMENTS`

Important:
- Statuses NEW, DRIFT, ERROR, and CONTENT_MISMATCH mean not verified. A subagent NOT_FOUND result surfaces as ERROR (or MANUAL_CHECK on a `manual_check` target).
- MANUAL_CHECK and SKIPPED are informational: list them in the report, never fail a run on them.
- In `--ci` mode, do not edit files, write `fact-drift-snapshots/ci-status.json` as the last step, and report failure if any target is NEW, DRIFT, ERROR, or CONTENT_MISMATCH.
- Never refresh a baseline from an unreadable page or without an exact source quote.
