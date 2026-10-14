# Changelog

## 0.2.0

- `validate-config.js`: ids must match `^[a-z0-9][a-z0-9._-]*$` and be unique ignoring case; citation paths and `doc_slug` reject absolute paths and `..` segments; unknown top-level and target keys are errors (keys starting with `$`, like `$comment`, are allowed); `doc_slug` is type-checked; a UTF-8 BOM is stripped before parsing; `listing_url` must be on the same site as `url`. Exit codes are now 0 valid, 1 invalid, 2 usage or file read error.
- Tests: negative fixtures in `examples/invalid/` (each names its expected error in `$expect`) and a zero-dependency test runner, `node test/validate-config.test.js`.
- CI: validates `examples/*.json` by glob, runs the tests, checks the plugin manifests, and runs with `contents: read`.
- `--ci`: documented exactly what it writes (snapshot, `ci-status.json`, the `last_checked_at` refresh on OK targets) and that cadence state only persists in CI if the workflow saves `fact-drift-baseline/`. `generated_at` in `ci-status.json` is now a UTC timestamp.
- README GitHub Action: clears any stale `ci-status.json`, proves the verdict is from this run, recomputes failures from `statuses`, requires every configured target in `statuses`, adds `timeout-minutes` and `--max-turns`, and shows an optional step that commits refreshed baselines.
- Docs: cost wording is now accurate (local runs use your Claude Code plan; CI runs need an API key or OAuth token and are billed to it), install paths for the validator and examples point at the clone or plugin root, `--target <id>` is documented, the slash command has an `argument-hint`, and the README has a "First run" section.

## 0.1.0

- First release: the `fact-drift` skill and `/fact-drift` command, per-target cadence, `manual_check` targets, `listing_url`, the `--ci` verdict file, and `validate-config.js`.
