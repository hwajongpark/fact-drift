# Changelog

## 0.2.1

- The plugin now ships one skill instead of a skill and a command with the same name. Both loaded as `fact-drift:fact-drift`, so the command file was a duplicate. The skill takes the flags itself (`argument-hint` moved into its frontmatter) and runs as `/fact-drift`, or `/fact-drift:fact-drift` when another command takes that name. Standalone installs copy only `skills/fact-drift/`; delete an old `~/.claude/commands/fact-drift.md`.
- Skill description rewritten to lead with when to use it, and cut from 1,103 to 809 characters. The Agent Skills spec caps descriptions at 1,024 characters.
- The skill finds `validate-config.js` through `${CLAUDE_SKILL_DIR}`, which Claude Code fills in for every install, instead of `${CLAUDE_PLUGIN_ROOT}`, which it fills in only for plugins.
- README GitHub Action: `actions/checkout@v7`, `actions/setup-node@v7` with Node.js 24 (Claude Code needs 22 or newer), loads fact-drift with `--plugin-dir`, and shows the OAuth token option and `--max-budget-usd`.
- README install steps: the shell form (`claude plugin marketplace add hwajongpark/fact-drift`) and the `owner/repo` shorthand.
- `examples/advanced-korea-gov.config.json`: the health-insurance target pointed at a National Health Insurance Service page that now returns 404. It now reads the employee contribution rate from the service's English page, checked quarterly.
- CI: `actions/checkout@v7`, Node.js 24, `claude plugin validate .`, and a check that the skill description fits the 1,024-character limit.

## 0.2.0

- `validate-config.js`: ids must match `^[a-z0-9][a-z0-9._-]*$` and be unique ignoring case; citation paths and `doc_slug` reject absolute paths and `..` segments; unknown top-level and target keys are errors (keys starting with `$`, like `$comment`, are allowed); `doc_slug` is type-checked; a UTF-8 BOM is stripped before parsing; `listing_url` must be on the same site as `url`. Exit codes are now 0 valid, 1 invalid, 2 usage or file read error.
- Tests: negative fixtures in `examples/invalid/` (each names its expected error in `$expect`) and a zero-dependency test runner, `node test/validate-config.test.js`.
- CI: validates `examples/*.json` by glob, runs the tests, checks the plugin manifests, and runs with `contents: read`.
- `--ci`: documented exactly what it writes (snapshot, `ci-status.json`, the `last_checked_at` refresh on OK targets) and that cadence state only persists in CI if the workflow saves `fact-drift-baseline/`. `generated_at` in `ci-status.json` is now a UTC timestamp.
- README GitHub Action: clears any stale `ci-status.json`, proves the verdict is from this run, recomputes failures from `statuses`, requires every configured target in `statuses`, adds `timeout-minutes` and `--max-turns`, and shows an optional step that commits refreshed baselines.
- Docs: cost wording is now accurate (local runs use your Claude Code plan; CI runs need an API key or OAuth token and are billed to it), install paths for the validator and examples point at the clone or plugin root, `--target <id>` is documented, the slash command has an `argument-hint`, and the README has a "First run" section.

## 0.1.0

- First release: the `fact-drift` skill and `/fact-drift` command, per-target cadence, `manual_check` targets, `listing_url`, the `--ci` verdict file, and `validate-config.js`.
