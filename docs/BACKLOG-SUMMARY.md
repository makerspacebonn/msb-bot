# Backlog summary

Generated from [BACKLOG.md](BACKLOG.md) by `scripts/backlog-summary.sh`; don't edit by hand.

**26 open · 0 done** · 🟡 2 · ⏳ 24

## E1 — Member codes (0/3 done)

- ⏳ S1.1 — Guessing member codes is throttled (S)
- ⏳ S1.2 — Member-code commands share one database connection (S)
- ⏳ S1.3 — A member's Discord ID is forgotten when the membership ends (M) (ex #28)

## E2 — Space state (0/4 done)

- ⏳ S2.1 — `/spachtel` says when the change did not work (S)
- ⏳ S2.2 — A broken status message does not break the bot (S)
- ⏳ S2.3 — The space state arrives over an encrypted connection (S) (ex #30)
- ⏳ S2.4 — MQTT is a shared service instead of being built inside the handler (M) (ex #16)

## E3 — Trash reminders (0/3 done)

- ⏳ S3.1 — The black bin (Restmüll) gets no "put it out" button (S) (ex #33)
- ⏳ S3.2 — The bot warns before it runs out of trash dates (S) (ex #34)
- ⏳ S3.3 — Production trash settings come from the config file (S) (ex #14)

## E4 — Privacy and hosting (0/3 done)

- ⏳ S4.1 — People can read what the bot does with their data and ask for deletion (M) (ex #29)
- ⏳ S4.2 — Logs keep no names for long (S) (ex #32)
- ⏳ S4.3 — The bot runs on the Verein's own server (L) (ex #31)

## E5 — Operations (0/2 done)

- ⏳ S5.1 — Clean shutdown in the container (S) (ex #22)
- ⏳ S5.2 — Missing env vars stop the bot with a clear message (S) (ex #12)

## E6 — Handler framework (0/5 done)

- 🟡 S6.1 — Migrate legacy handlers to the typed-ctx pattern (L) (ex #3)
- ⏳ S6.2 — Duplicate handlers are rejected instead of silently doubling (S) (ex #5)
- ⏳ S6.3 — A handler that fails to construct is reported (S) (ex #8)
- ⏳ S6.4 — Test the `run` and command `execute` dispatch paths (S) (ex #7)
- ⏳ S6.5 — Decide on the stray legacy and WIP files (S) (ex #11)

## E7 — Tooling and quality gate (0/6 done)

- ⏳ S7.1 — A working lint/format check (M) (ex #17)
- ⏳ S7.2 — Type-checking that passes and is enforced (M) (ex #18)
- ⏳ S7.3 — One-command quality gate with evidence (S) (ex #19)
- ⏳ S7.4 — Commit hooks that enforce the house rules (S) (ex #20)
- 🟡 S7.5 — Supply-chain hygiene (S) (ex #21)
- ⏳ S7.6 — Standard dev lifecycle scripts (S) (ex #24)
