# Archive: E5 — Operations

Done stories of epic E5, moved from `docs/BACKLOG.md`.

### ✅ S5.1 — Clean shutdown in the container (S) (ex #22)
Only Ctrl+C is handled. `docker stop` sends SIGTERM, so MQTT and the scheduler are never closed and the container is killed after the grace period. Unhandled rejections are not trapped either (confirmed by the security audit 2026-12-15).

**AC:** `docker stop` exits within the grace period with a clean-shutdown log line; an unhandled rejection is logged instead of vanishing.
**Implementation notes:** services and event handlers implement `Shutdownable` (Falk's design, 2026-12-15); `DiscordHandler.shutdown()` closes handlers, then the Discord client, then services newest first (DB last), each step time-limited, 8 s hard deadline (`src/Services/shutdown.ts`). Unhandled rejections are logged; a failed Discord login now exits 1 instead of 0. Verified with real images against the test DB: before, `docker stop` killed the bot (exit 137); after, 0.2 s, exit 0, "clean shutdown". Done 2026-12-15.
