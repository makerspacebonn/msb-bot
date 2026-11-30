# Stack: "for X, use Y"

Add a row **in the same commit** that adds the dependency. When something is replaced, update its row (don't leave both).
Last reviewed: 2026-11-12 (from `package.json`)

| For… | Use | Not | Why | Since |
|---|---|---|---|---|
| runtime / package manager | Bun 1.4.4 (pinned in Dockerfile and CI) | npm / node | one tool; native TS | — |
| unit tests | `bun test` | jest (`@types/jest`, `ts-jest` are leftovers) | jest preset can't parse the tests | 2026-05 |
| Discord API | discord.js ^14.28 | | | — |
| DB access | Drizzle ORM ^0.45 + drizzle-kit ^0.31, `pg` ^8 (Postgres, schema `makerspace_bot`) | | migrations in `src/db/migrations` | — |
| validation / config | zod ^4.6 via `registerConfigSlice` | | typed config, fail fast in `start()` | 2026-05 |
| logging | pino ^9.11 (+ pino-pretty), injected; silent default | `console.*` | testable | 2026-05 |
| MQTT (space state) | mqtt ^5.13 | | | — |
| calendar (trash dates) | node-ical ^0.20 | | | — |
| scheduling | node-schedule ^2.1 | | | — |
| PDF (member code sheets) | pdfkit ^0.17 | | jszip dropped with the conversation export (#26) | 2026-11 |
| env | dotenv ^16.6 | | | — |
| container | multi-stage `oven/bun:1.4.4-alpine`, production deps, non-root | | | 2026-11 |
| CI / registry | GitHub Actions → Trivy → GHCR `ghcr.io/makerspacebonn/msb-bot` | Docker Hub | D-002 in `docs/DECISIONS.md` | 2026-11 |
| lint | ESLint 9 (config not migrated; not working) | | `BACKLOG.md` #17 | — |
