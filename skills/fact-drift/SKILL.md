---
name: fact-drift
description: Checks that facts your docs cite from other websites (prices, versions, limits, quotas, fees, deadlines, policy rules) still match the source page and your own files, then fixes stale citations after you approve. Use when the user wants to check whether cited numbers or versions are out of date, watch a source page for a changed value, capture or refresh fact baselines from a rules.config.json, run a scheduled fact-freshness check in CI, or update an outdated value across their docs. Fetches each source with WebFetch subagents, quotes the exact source text, compares it to a committed baseline in fact-drift-baseline/, checks the configured citation files, and writes a snapshot report (plus a machine-readable verdict with --ci). Shows every planned edit and waits for approval before changing content.
argument-hint: "[--ci] [--update-baseline] [--apply] [--all] [--target <id>]"
---

# fact-drift

Verifies that facts cited in your content still match the source page and that your local citation still matches the remembered source value. Catches silent upstream changes and local content drift.

Flags for this run: `$ARGUMENTS` (empty means the default mode, unless the user's request asks for another one). They combine, for example `--update-baseline --target <id>`; see Modes.

This skill is the cheap path: it uses parallel subagents calling WebFetch inside the Claude Code session that runs it. Locally that session runs on your existing Claude Code plan. In CI, Claude Code runs headless with an API key or OAuth token, and usage is billed to that account. The skill does not spawn a browser runner or any separately billed tool. Reserve a real browser for targets that require JavaScript rendering or login.

## Statuses

| Status | Meaning | Fails `--ci`? |
| ------ | ------- | ------------- |
| `OK` | Source matches baseline AND the citation scope contains the value | No |
| `DRIFT` | Source value changed since the baseline | Yes |
| `NEW` | No baseline exists for this target yet | Yes |
| `ERROR` | Page unreadable, or value not found on the page | Yes |
| `CONTENT_MISMATCH` | Source unchanged, but the citation scope no longer contains the value | Yes |
| `MANUAL_CHECK` | A `manual_check: true` target failed to fetch or extract; verify by hand | No |
| `SKIPPED` | Target has a cadence and is not yet due | No |

`NOT_FOUND` is a subagent result, not a report status: it surfaces as `ERROR` (or `MANUAL_CHECK` on a `manual_check` target).

## Fail-closed invariants

- `OK` means two checks passed: the upstream source still matches the baseline, and the configured local citation scope still contains that value.
- `ERROR` and `NOT_FOUND` are never acceptable baseline values. Do not write or refresh a baseline from them.
- A baseline is evidence memory, not runtime scratch. Tell the user to commit `fact-drift-baseline/` or restore it in CI.
- Never replace every raw occurrence of a short value like `60`. Scope changes to configured citation files/globs and show line context before editing.
- Do not infer a value from examples, snippets, unrelated pages, or model memory. The extracted value must come from the fetched source page and include an exact quote.
- `MANUAL_CHECK` is not verification. It only means the failure was expected for that target; the fact still needs a human check.

## Inputs

- **Config**: `rules.config.json` in your project root. A list of targets, each with `id`, `name`, `url`, `extract` (a natural-language extraction instruction), citation scope, and `notes`. Citation scope should be `citation_files` or `citation_globs`; `doc_slug` is accepted only as a legacy hint. See `examples/rules.config.example.json` in the plugin root.
- **Plugin root**: `${CLAUDE_SKILL_DIR}/../..`, the directory two levels above this `SKILL.md`. It holds `validate-config.js` and `examples/`; in a plugin install it is the same directory as `${CLAUDE_PLUGIN_ROOT}`. Run the validator from the user's project root by that absolute path, for example `node "${CLAUDE_SKILL_DIR}/../../validate-config.js" rules.config.json`. Do not run a bare `node validate-config.js` from the project root: the validator is not in the user's project. A standalone install that copied only the skill folder into `~/.claude/skills/` has no validator next to it; then use the repo clone's path if the user kept one, or skip validation.
- **Baselines**: `fact-drift-baseline/{target_id}.json`. The last captured value per target. Created by the first `--update-baseline` run, then committed or restored in CI.

Recommended target shape:

```json
{
  "id": "node-latest-stable",
  "name": "Node.js latest stable release",
  "url": "https://nodejs.org/en",
  "extract": "Return the latest stable Node.js version. Return only the version string.",
  "citation_files": ["docs/install.md"],
  "notes": "Install guide references the current Node version."
}
```

Optional per-target fields:

- `cadence`: `"monthly"` (31 days), `"quarterly"` (92 days), or `"semiannual"` (183 days). Omit it to check the target on every run. A target with a cadence is due when it has no baseline, its baseline has no `last_checked_at`, or the interval has elapsed since `last_checked_at`. Not-due targets are reported as `SKIPPED` and not fetched. `--all` overrides cadence.
- `manual_check`: `true` for sources that automated fetch can never read reliably: bot walls that block datacenter IPs, geo blocks, broken TLS certificates, login-only portals. The target is still attempted, but a fetch or extraction failure reports `MANUAL_CHECK` instead of `ERROR`, never fails `--ci`, and is always listed in the report's "Manual check required" section as a standing reminder to verify the source in a browser.
- `listing_url`: for a target whose `url` is one dated announcement on a board or news index. The subagent may make one extra WebFetch of this index page to confirm the target page is still the newest relevant announcement. If a newer one supersedes it, the target reports `DRIFT` with the newer URL in the drift detail, because a page that still matches its baseline can be quietly out of date once a newer announcement replaces it.

Baseline shape:

```json
{
  "value": "24.9.0",
  "source_url": "https://nodejs.org/en",
  "captured_at": "2026-05-28",
  "last_checked_at": "2026-05-28",
  "quote": "Latest Current Version: 24.9.0",
  "provenance": "Release banner on the Node.js home page"
}
```

`last_checked_at` powers cadence. It is refreshed only when the target lands `OK`, or when the baseline itself is refreshed (`--update-baseline`, or an approved apply). A target that came back `DRIFT`, `CONTENT_MISMATCH`, `ERROR`, or `MANUAL_CHECK` stays due, so every following run re-reports it until it is resolved.

## Outputs

- **Report**: `fact-drift-snapshots/snapshot-YYYY-MM-DD.md`. A status table plus drift detail.
- **CI verdict** (only in `--ci`): `fact-drift-snapshots/ci-status.json`. A machine-readable summary a CI step can fail on. See the `--ci` mode below for the schema and why it exists.
- **Updated baselines**: only when `--update-baseline` is passed with readable source quotes, after an approved apply, or the `last_checked_at` refresh on an `OK` result (the only baseline write `--ci` makes).
- **Edited content files**: only after you approve an apply step. The skill never writes to your content without confirmation.

## Modes

### `/fact-drift` (default)
Diff mode. For each due target: fetch, extract, compare to baseline, verify local citations, classify as OK / DRIFT / NEW / ERROR / CONTENT_MISMATCH / MANUAL_CHECK. Not-due cadence targets are SKIPPED. Write the snapshot report. If anything drifted, offer to apply the fixes.

### `/fact-drift --ci`
CI mode. Same checks as default, but never apply edits and treat any NEW, DRIFT, ERROR, or CONTENT_MISMATCH as failure.

What `--ci` writes, and nothing else:
- the snapshot report and `fact-drift-snapshots/ci-status.json`;
- `fact-drift-baseline/` if it does not exist yet (an empty directory; every target is then `NEW`);
- the `last_checked_at` field of baselines whose target landed `OK`, which is what cadence reads.

It never edits content files and never changes a baseline's `value`, `quote`, `provenance`, `source_url`, or `captured_at`. CI runners are disposable: the `last_checked_at` refresh only carries over to the next scheduled run if the workflow commits `fact-drift-baseline/` back to the repo (or uploads and restores it as an artifact or cache). Without that, every cadence target is due on every CI run. MANUAL_CHECK and SKIPPED never fail CI. Print the failing statuses and the snapshot path, and write `fact-drift-snapshots/ci-status.json`:

```json
{
  "generated_at": "2026-05-28T08:03:12Z",
  "snapshot": "fact-drift-snapshots/snapshot-2026-05-28.md",
  "statuses": {
    "python-latest-stable": "OK",
    "node-latest-stable": "DRIFT"
  },
  "failing": ["node-latest-stable"]
}
```

`generated_at` is the UTC time the file was written, in `YYYY-MM-DDTHH:MM:SSZ` form (`date -u +%Y-%m-%dT%H:%M:%SZ`), so a CI step can prove the file came from this run and not from a stale checkout. `statuses` has one entry for every target in the config (after any `--target` filter), including `SKIPPED` and `MANUAL_CHECK` ones. `failing` contains exactly the target ids whose status is NEW, DRIFT, ERROR, or CONTENT_MISMATCH. Why a file and not an exit code: `claude -p` exits 0 whenever the session completes, regardless of what the check found, so a scheduled job cannot ride on the agent's exit code. A plain shell step after the run reads `ci-status.json` and fails the job from data. If the run dies before writing the file, the CI step's `test -f` fails the job, so the check fails closed. Write this file as the LAST step of a `--ci` run, after the snapshot report.

### `/fact-drift --apply`
Diff, then fix. For each DRIFT, find scoped files that still contain the old value, show the planned edits, and after you confirm, update approved matches and refresh the baseline. Never edits without showing the plan first.

### `/fact-drift --update-baseline`
Capture mode. Fetch every target regardless of cadence and write baselines only for `FOUND` results. If an existing baseline differs, show the old value, new value, and exact quote, then ask before replacing it. Never overwrite a baseline with `NOT_FOUND` or `ERROR`.

### `/fact-drift --target <id>`
Single-target mode. Same as default, restricted to one id. Ignores cadence for that target. Combines with the other flags: `--update-baseline --target <id>` refreshes one baseline, `--ci --target <id>` checks one target in CI mode.

### `/fact-drift --all`
Same as default, but ignores cadence: every target is checked, nothing is SKIPPED.

## Execution flow

1. Resolve today's date (`date +%Y-%m-%d`).
2. Read `rules.config.json`. If the plugin root's `validate-config.js` is available, run it on the config first (by absolute path, see Inputs); on exit 1, stop and show its errors instead of checking. Filter to `--target <id>` if provided; an unknown id is an error.
3. Confirm `fact-drift-baseline/` exists; create it if not.
4. Resolve due targets. Unless `--all`, `--update-baseline`, or `--target` is in effect: for each target with a `cadence`, read its baseline's `last_checked_at`; if the cadence interval (monthly 31 days, quarterly 92, semiannual 183) has not elapsed, classify `SKIPPED` and do not fetch it. Targets without a cadence are always due.
5. Spawn one subagent per due target in parallel (single message, multiple Agent calls, `subagent_type: general-purpose`). Each subagent receives the target's `url` and `extract` instruction, the `listing_url` paragraph if the target has one, plus the subagent rules below.
6. Aggregate subagent results. If a result is invalid JSON or lacks required fields, classify it as `ERROR` (or `MANUAL_CHECK` if the target has `manual_check: true`).
7. For each result:
   - If result status is `ERROR` or `NOT_FOUND`: classify `MANUAL_CHECK` when the target has `manual_check: true`, otherwise `ERROR`. Do not compare or write a baseline either way.
   - If `--update-baseline` and result status is `FOUND`:
     - No existing baseline: write `{ value, source_url, captured_at, last_checked_at, quote, provenance }`.
     - Existing baseline differs: show the diff and ask before replacing.
   - Else read the existing baseline and classify source state:
     - No baseline file -> `NEW`
     - Baseline value differs -> `DRIFT`
     - Baseline value matches -> `OK_SOURCE`
     - Superseded per a `listing_url` check -> `DRIFT` (note the newer URL in the drift detail)
   - Verify local content for every `OK_SOURCE` and `DRIFT`:
     - Resolve citation scope from `citation_files` first, then `citation_globs`, then legacy `doc_slug`.
     - Search only that scope for the relevant value using `rg -n --fixed-strings`.
     - If source state is `OK_SOURCE` and no scoped citation contains the current value, classify `CONTENT_MISMATCH`.
     - If source state is `DRIFT`, record scoped matches for the old value and for the new value. If no stale match exists but the new value is present, report "content already updated; baseline needs refresh" instead of raw global replacement.
     - Only after content verification may `OK_SOURCE` become `OK`.
   - If the final status is `OK`, update the baseline's `last_checked_at` to today. Touch nothing else in the baseline.
8. Write the snapshot report:

```markdown
# fact-drift snapshot, {today}

| Target | Status | Current | Baseline | Source |
| ------ | ------ | ------- | -------- | ------ |
| {id}   | OK               | 60      | 60       | [source]({url}) |
| {id}   | DRIFT            | 80      | 60       | [source]({url}) |
| {id}   | CONTENT_MISMATCH | 60      | 60       | [source]({url}) |
| {id}   | MANUAL_CHECK     | -       | 60       | [source]({url}) |
| {id}   | SKIPPED          | -       | 60       | [source]({url}) |

## Drift detail

### {id}
- Notes: {target.notes}
- Citation scope: {target.citation_files or target.citation_globs or target.doc_slug}
- Diff: was 60, now 80
- Source quote: "{quote}"
- Recommended action: run `--apply` to update approved stale citations.

## Manual check required

### {id}
- Reason: {the fetch or extraction failure message}
- Notes: {target.notes}
- Action: verify the source in a browser; after review, refresh with `--update-baseline --target {id}` if the value moved.
```

Include the "Manual check required" section whenever any target reported `MANUAL_CHECK`, so flagged sources stay visible on every run instead of silently rotting.

9. In `--ci`, write `fact-drift-snapshots/ci-status.json` (schema above, with a fresh `generated_at` timestamp) as the final artifact.
10. **Apply** (on `--apply`, or when the user confirms after a default run). For each DRIFT:
   - Search the configured citation scope for files containing the old value. Use `rg -n --fixed-strings`.
   - Show the user every match with file and line context, and the proposed change (`old -> new`).
   - Ask for confirmation. Let the user deselect any match: a raw value like `60` can appear in unrelated places, and only the user knows which should change.
   - On confirmation, edit each approved match, then refresh that target's baseline to the new value including `quote`, `provenance`, and `last_checked_at`.
   - Report which files changed. Do not git commit.
11. Print a one-screen summary: X of Y targets OK, any DRIFT / NEW / ERROR / CONTENT_MISMATCH items with the doc each affects, any MANUAL_CHECK reminders, how many were SKIPPED by cadence, what was edited if anything, and the path to the full snapshot. In `--ci`, state that the check fails if any target is NEW, DRIFT, ERROR, or CONTENT_MISMATCH, and print the `ci-status.json` path.

## Subagent prompt template

Use this as the body of each parallel `Agent` call. Substitute `{url}` and `{extract}` from the target's config.

> You are checking a single source page. Use WebFetch to retrieve {url}. Read the returned content carefully and answer this question:
>
> {extract}
>
> Return ONLY minified JSON in this schema:
> `{"status":"FOUND","value":"<value>","quote":"<exact source text containing the value>","provenance":"<where on the fetched page you found it>"}`
>
> If you cannot find it after reading the page in full, return:
> `{"status":"NOT_FOUND","value":null,"quote":null,"provenance":"<what you checked and why it lacked the value>"}`
>
> If the page cannot be read, is login-walled, is JavaScript shell content, or returns an error, return:
> `{"status":"ERROR","value":null,"quote":null,"provenance":"<specific fetch/readability problem>"}`
>
> Do not call any other tool. Do not search the web. Do not use memory or examples. Do not summarize the rest of the page. The `quote` is required for `FOUND` and must contain the returned value.

If the target has a `listing_url`, append this paragraph and substitute `{listing_url}`:

> One exception to the single-fetch rule: after reading the page, also WebFetch {listing_url} (same site) and check whether a newer announcement supersedes the page you just read. If one does, add `"superseded_by":"<url of the newer announcement>"` to your JSON. Make no other extra fetches.

## What this skill does not do

- It does not edit anything without showing you the plan and getting a yes. You can deselect any individual change.
- It does not handle login-walled or JS-rendered pages. If WebFetch returns boilerplate ("Enable JavaScript to view this page"), report ERROR with that message, or MANUAL_CHECK if the target opted in.
- It does not read PDFs. A fact that lives inside a PDF needs a different source page, or a `manual_check: true` target as a standing reminder.
- It does not commit anything. It writes the report, the CI verdict, and baseline files only.
- It does not certify facts without a readable source quote and matching local citation.

## When the cheap path stops being enough

If a target consistently returns `ERROR: requires-JS`, the page genuinely needs a real browser. Options:
1. Find a static or printable version of the same data.
2. Build a one-off browser script for just that target, accepting the API cost.
3. Mark the target `manual_check: true` so it stops failing scheduled runs but stays listed in every report as a reminder to verify by hand.
4. Drop the target if the data is not worth the cost.

Document the decision in the target's `notes` field.
