# Archive: E6 — Handler framework

Done stories of epic E6, moved from `docs/BACKLOG.md`.

### ✅ S6.5 — Decide on the stray legacy and WIP files (S) (ex #11)
`src/commands/keyCodeCommand.js` is never loaded. The untracked WIP `src/handlers/askForInfos.ts` is loaded by `bun run dev` because it sits in the handler folder.

**AC:** each file is either ported and tracked, or deleted; nothing untracked is loaded at dev start.
**Implementation notes:** both files deleted on 2026-12-15 (Falk); neither was ever tracked. The `DirectMessages` intent stays (Falk's decision, see `docs/discord-access.md`).
