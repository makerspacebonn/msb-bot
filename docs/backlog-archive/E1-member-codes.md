# Archive: E1 — Member codes

Done stories of epic E1, moved from `docs/BACKLOG.md`.

### ✅ S1.1 — Guessing member codes is throttled (S)
Anyone on the server can try `/membercode` as often as they like, and failed attempts leave no trace. With enough tries a code could be guessed (security audit 2026-12-15).

**AC:** after 5 wrong codes within an hour, the person is told to try again later and further attempts are refused without checking the code; after the hour a valid code works again; each refusal is logged once with the Discord ID, so an admin can see someone trying; a correct code on the first try behaves as today.
**Implementation notes:** in-memory limit of 5 failed attempts per person and hour (wrong, unknown or used codes count; Falk chose memory over DB on 2026-12-15). New codes are two words from a 256-word list plus the row id (`melone-linse-143`), typed tolerantly; old codes stay valid and compare exactly. The PDF shrinks long codes to fit. Logic in `src/Services/memberCodeFormat.ts`; end-to-end tests in `tests/db/` run against a throwaway Postgres (`bun run test:db`), mutation-checked. Done 2026-12-15.
