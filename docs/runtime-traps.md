# Runtime traps

A checklist in the form **When you do X → check Y → why**. Every entry names its source and the library or tool version it applies to. Mark superseded entries with ~~strikethrough~~ and a pointer to the replacement; don't delete them.
Cross-project traps also go into the playbook: `ai-development-skill/docs/lessons-learned.md`.

| When you… | Check… | Why / source | Version · date |
|---|---|---|---|
| run the tests | use `bun test`, not `bunx jest` | the jest/ts-jest preset can't parse the TS test files; every suite fails at parse time (auto-memory, 2026-05-04) | ts-jest 29.4 · Bun 1.x · 2026-05-04 |
| run `bunx eslint` | it crashes ("Oops! Something went wrong") | ESLint 9 only reads flat config (`eslint.config.*`); the repo has a legacy `.eslintrc.json` (retrofit 2026-11-12) | ESLint 9.31 · 2026-11-12 |
| add a handler | it must be a `.ts` file under `src/handlers/` | `ActionLoader.isTypeScriptFile` only matches `.ts` and only scans `src/handlers/`; `.js` files and `src/commands/` are silently never loaded (`docs/BACKLOG.md` S6.5) | 2026-05-04 |
| change `trashInfo` in `msb.config.json` | it has no effect in production | `TrashDiscordService` picks a hard-coded inline config when the bot ID is the prod bot (`docs/BACKLOG.md` S3.3) | 2026-05-04 |
| add a file named `*config.json` or `test*.ts` | `git status` shows it | `.gitignore` ignores `**/*config.json` and `test*.ts`: `tsconfig.json` is untracked, so CI and fresh clones have no tsconfig (retrofit 2026-11-12) | 2026-11-12 |
| add a constructor that throws | check the log | `ActionLoader` skips handlers whose constructor throws without surfacing it (`docs/BACKLOG.md` S6.3) | 2026-05-04 |
| name a trash type in config (`skipConfirmationTypes`) | the name as the bot parses it from `muell.ics`: `Restabfallbehälter`, `Papierbehälter`, `Gelbe Behälter`, `Sperrmüll`, `Weihnachtsbäume` (umlauts restored) | an unknown name matches nothing and fails silently: `Restmülltonne` let the black-bin button through (S3.1) | node-ical 0.21 · bonnorange export · 2026-12-15 |
| write a test that needs the database | put it in `tests/db/` and run `bun run test:db` | plain `bun test` skips the DB tests (it has no `TEST_DATABASE_URL`), so a green `bun test` says nothing about them; the tests refuse any DB other than the throwaway one | Bun 1.4.4 · 2026-12-15 |
| import a handler in a test | that the test also passes without `msb.config.json` (move it away and run `bun test`) | handlers under `memberCode/` `require` the gitignored config at import time; locally it exists, in CI it does not, so a skipped test still broke CI by importing one (`db3ead8`) | Bun 1.4.4 · 2026-12-15 |
