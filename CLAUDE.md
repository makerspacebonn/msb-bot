# msb-bot

Discord bot for the Makerspace Bonn (trash dates, space state via MQTT, member codes, welcome flow). Stack: Bun 1.4 · discord.js 14 · Drizzle (Postgres) · zod 4 · pino.

Global rules (git, done-gate, secrets, verification, where knowledge goes) are imported from `~/.claude/CLAUDE.md`, so don't repeat them here. Only add rules **specific to this project**.

## Commands
```bash
bun install            # one-time after clone
bun run dev            # bot with --watch (needs .env + msb.config.json)
bun test               # unit tests (tests/**/*.test.ts); DB tests in tests/db/ are skipped
bun run test:db        # integration tests against a throwaway Postgres (55433) and Mosquitto (51883) in Docker
bun run db:generate    # drizzle-kit: new migration from src/db/schema.ts
bun run db:migrate     # apply migrations (needs DATABASE_URL)
```
Release: push to `main` → GitHub Actions tests, Trivy-scans and pushes `ghcr.io/makerspacebonn/msb-bot:{latest,sha}` to GHCR (`.github/workflows/deploy.yaml`). The container runs pending DB migrations on every start (`src/index.js`) and exits 1 if they fail.

## Gate
- Fast check (after every change): none working yet (ESLint and tsc are not green; see `docs/BACKLOG.md` S7.1, S7.2).
- Full gate (before "done" / commit): `bun test`, `bun run test:db` and `scripts/backlog-summary.sh --check` (about 10 s together)
- Evidence: runner summary lines `N pass / 0 fail` of both test runs.

## Rules
- Bun only: `bun test`, never `bunx jest` or `npm test` (see `docs/runtime-traps.md`).
- Keep `.github/workflows/deploy.yaml` intact: it is the playbook's reference pipeline (SHA-pinned actions, Trivy gate, SBOM). Registry is GHCR (D-002 in `docs/DECISIONS.md`).
- New handlers use `defineEventHandler` / `defineCommandHandler` with explicit `needs`, and destructure ctx in `execute` (`src/handlers/spaceState/SpaceStateInfo.ts`). Legacy class handlers are being migrated (`docs/BACKLOG.md` S6.1).
- Config a handler reads is declared via `registerConfigSlice` (zod) so `start()` validates it before connecting.
- Anything that holds a connection, timer or job implements `Shutdownable` (`shutdown()`): services directly, event handlers via `defineEventHandler({ shutdown })`. `DiscordHandler.shutdown()` calls them on SIGTERM/SIGINT (`src/Services/shutdown.ts`).

## Architecture
- `src/index.js`: entry; builds client, services and `DiscordHandler`, calls `start()`, exits 1 on invalid config.
- `src/DiscordHandler/`: framework. `ActionLoader.ts` loads `.ts` handlers from `src/handlers/`; `define.ts` typed helpers; `DiscordHandler.ts` dispatch with per-handler error isolation.
- `src/Services/registry.ts`: augmentable `Services` / `Config` registries and `registerConfigSlice`.
- `src/handlers/<feature>/`: one feature per folder (trashInfos, spaceState, memberCode, welcome*).
- `src/db/`: Drizzle schema + migrations (schema `makerspace_bot`).
- `src/commands/`, `src/events/`: legacy, not loaded.
- `tests/`: bun tests; `tests/testData/` holds handler fixtures for the loader; `tests/db/` needs the test DB (`scripts/test-db.sh`, `docker-compose.test.yml`) and drives commands with fake interactions.

## Docs (read before touching the area)
| Topic | File |
|---|---|
| Backlog / ideas (summary: `docs/BACKLOG-SUMMARY.md`) | `docs/BACKLOG.md`, `docs/IDEAS.md` |
| Traps ("when X → check Y") | `docs/runtime-traps.md` |
| Library choices ("for X use Y") | `docs/stack.md` |
| Decisions | `docs/DECISIONS.md` |
| Discord intents / permissions | `docs/discord-access.md` |
| Trash dates (source, yearly renewal) | `docs/trash-dates.md` |
