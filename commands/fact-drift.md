---
description: Check cited facts against upstream sources and local citation files.
argument-hint: "[--ci] [--update-baseline] [--apply] [--all] [--target <id>]"
---

Use the `fact-drift` skill from this plugin and follow its `SKILL.md` exactly.

Arguments: `$ARGUMENTS`

Important:
- Statuses NEW, DRIFT, ERROR, and CONTENT_MISMATCH mean not verified. A subagent NOT_FOUND result surfaces as ERROR (or MANUAL_CHECK on a `manual_check` target).
- MANUAL_CHECK and SKIPPED are informational: list them in the report, never fail a run on them.
- In `--ci` mode, never edit content files and never change a baseline's value. The only writes are the snapshot, `fact-drift-snapshots/ci-status.json` (written last, with a fresh UTC `generated_at`), creating `fact-drift-baseline/` if missing, and the `last_checked_at` refresh on targets that landed OK. Report failure if any target is NEW, DRIFT, ERROR, or CONTENT_MISMATCH.
- Never refresh a baseline from an unreadable page or without an exact source quote.
