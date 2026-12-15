# Archive: E1 — Member codes

Done stories of epic E1, moved from `docs/BACKLOG.md`.

### ✅ S1.1 — Guessing member codes is throttled (S)
Anyone on the server can try `/membercode` as often as they like, and failed attempts leave no trace. With enough tries a code could be guessed (security audit 2026-12-15).

**AC:** after 5 wrong codes within an hour, the person is told to try again later and further attempts are refused without checking the code; after the hour a valid code works again; each refusal is logged once with the Discord ID, so an admin can see someone trying; a correct code on the first try behaves as today.
**Implementation notes:** in-memory limit of 5 failed attempts per person and hour (wrong, unknown or used codes count; Falk chose memory over DB on 2026-12-15). New codes are two words from a 256-word list plus the row id (`melone-linse-143`), typed tolerantly; old codes stay valid and compare exactly. The PDF shrinks long codes to fit. Logic in `src/Services/memberCodeFormat.ts`; end-to-end tests in `tests/db/` run against a throwaway Postgres (`bun run test:db`), mutation-checked. Done 2026-12-15.

### ✅ S1.2 — Member-code commands share one database connection (S)
Every `/membercode`, `/generatemembercodes` and `/listunusedcodes` call opens its own connection pool and never closes it. Under many calls the bot holds more database connections than it needs (security audit 2026-12-15). Behaviour-neutral.

**AC:** 50 `/membercode` calls in a row leave the number of open database connections of the bot unchanged; all three commands work as before.
**Implementation notes:** one pool created in `src/db/client.ts`, registered by `index.js` as the `db` service; the three member-code commands take it from their ctx (`/membercode` moved from `run` to `execute` for that). Reproduced in a DB test first: 50 calls opened 50 connections (19 → 69); now unchanged. Closing the pool on shutdown is part of S5.1. Done 2026-12-15.
