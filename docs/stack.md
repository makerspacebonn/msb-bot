# Stack: "for X, use Y"

Add a row **in the same commit** that adds the dependency. When something is replaced, update its row (don't leave both).
Last reviewed: 2026-12-15 (dependency audit)

| For… | Use | Not | Why | Since |
|---|---|---|---|---|
| runtime / package manager | Bun 1.4.4 (pinned in Dockerfile and CI) | npm / node | one tool; native TS | — |
| unit tests | `bun test` | jest (leftovers removed 2026-12-15) | jest preset can't parse the tests | 2026-05 |
| DB tests | `bun run test:db`: Postgres 17 in Docker (`docker-compose.test.yml`, tmpfs, port 55433), built by the migrations each run, one run at a time | the dev database | tests must not depend on or change dev data | 2026-12 |
| MQTT tests | `MqttService` unit tests with a fake client; one contract test against Mosquitto 2.0 in the same test stack (port 51883) | the real status broker | proves the service works with a real broker without touching the space's status | 2026-12 |
| Discord API | discord.js ^14.28 | | | — |
| DB access | Drizzle ORM ^0.45 + drizzle-kit ^0.31, `pg` ^8 (Postgres, schema `makerspace_bot`) | | migrations in `src/db/migrations` | — |
| validation / config | zod ^4.6 via `registerConfigSlice` | | typed config, fail fast in `start()` | 2026-05 |
| logging | pino ^9.14 (+ pino-pretty), injected; silent default | `console.*` | testable | 2026-05 |
| MQTT (space state) | mqtt ^5.17, one connection in `MqttService` (`mqtt` service); handlers subscribe to topics | `mqtt.connect` in handlers | testable without a broker; one connection to close on shutdown | 2026-12 |
| calendar (trash dates) | node-ical ^0.21 | | 0.20.1 was unpublished from npm (gone by 2026-12-15); 0.21 also drops axios + uuid | 2026-12 |
| scheduling | node-schedule ^2.1 | | | — |
| PDF (member code sheets) | pdfkit ^0.17 | | jszip dropped with the conversation export (#26) | 2026-11 |
| env | Bun built-in `.env` loading | dotenv | Bun loads `.env` itself; dotenv was never imported | 2026-12 |
| container | multi-stage `oven/bun:1.4.4-alpine`, production deps, non-root | | | 2026-11 |
| CI / registry | GitHub Actions → Trivy → GHCR `ghcr.io/makerspacebonn/msb-bot` | Docker Hub | D-002 in `docs/DECISIONS.md` | 2026-11 |
| lint | ESLint 9 (config not migrated; not working) | | `docs/BACKLOG.md` S7.1 | — |
