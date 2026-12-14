# Archive: framework cleanup and first privacy items (2026-05 – 2026-11)

Done items from the old numbered `BACKLOG.md`, moved here on 2026-12-15 when the backlog switched to the playbook format. Text unchanged. Old numbers (`#N`) are the ones used in commit messages of that time.

## Done on this branch

The following commits have landed on `main` and address parts of this backlog:

- `6a97255` feat(DiscordHandler): typed-ctx handler pattern with fail-fast `start()`
- `b28903a` feat(spaceState): POC handler using new typed pattern
- `34a4977` feat(DiscordHandler): runtime config validation via Zod
- `9426b39` feat(DiscordHandler): log structured error and exit cleanly on `start()` failure
- `c622e3c` refactor(DiscordHandler): delete superseded decorate/executeHandlers/mergeDeep code (resolves #6, #9, #10, #13)
- `c631970` fix(DiscordHandler): default to silent pino logger; fix services map type (resolves #1, #2)
- `d41f53d` chore: remove projects feature (command, service, schema, test) — fixes the only previously-failing test
- `ed19205` fix(DiscordHandler): type config from registry; replace Iterator Helpers (resolves #4)
- `d4a3ed7` refactor(spaceState): migrate SpaceStateInfo to defineEventHandler (first handler converted under #3)
- `3d11e22` refactor(presence): migrate presenceEvent to defineEventHandler (second handler under #3)
- `85a8934` refactor(ready): migrate readyHandler to defineEventHandler (third handler under #3; established `{ logger, ... }` destructure convention)
- `114c78d` style: destructure ctx in earlier-migrated handlers (consistency with the new convention)
- `bf0f434` refactor(welcome): migrate welcomeMessage to defineEventHandler (fourth handler under #3)
- `c7a2a43` refactor(welcomeMember): migrate welcomeInfos to defineEventHandler (fifth handler under #3; resolves a name-collision instance of #5)
- `e3dbc46` chore(trashInfos): delete empty regularTrashInfos handler (dead stub; -4 type errors)
- `c7541dc` feat(DiscordHandler): defineCommandHandler with typed-ctx dispatch (unblocks command-handler migrations)
- `7724b1c` refactor(trash): migrate nextTrashDatesCommand to defineCommandHandler (first command handler under #3)

What's now in place:
- An augmentable `Services` and `Config` type registry (`src/Services/registry.ts`).
- A `defineEventHandler` helper that gives handlers a `Pick<Services, K>`-typed ctx based on a declared `needs` array.
- `DiscordHandler.start()` verifies all typed handlers' service needs are met and validates the merged Zod config schema, logging a structured error via `this.logger.error` and throwing on failure.
- `index.js` wraps `start()` in a try/catch that calls `process.exit(1)` so the bot will not connect to Discord on a misconfiguration.
- `SpaceStateInfo.ts` uses the typed pattern with cross-file augmentation; the POC file has been retired.
- Tests in `tests/DiscordHandler/DiscordHandler-Typed.test.ts` and `tests/Services/registry.test.ts` cover the new paths end-to-end.

---

## Now obsolete or superseded

These items existed in the original review but no longer fit the codebase. The fix described is no longer the right work.

### [~] 6. `decorate()` re-runs the entire constructor (latent)
- **Status:** superseded by the `addService(...).start()` pattern. The new flow gives consumers an explicit lifecycle without re-running `registerActions`. `decorate()` is still defined on the class but is unused (`index.js:88` has it commented out) and the typed-handler pattern doesn't go through it.
- **Replacement work:** delete `decorate`, `_copyHandlers`, and `useHandlers`. (Folded into the new "code to delete" item below.)

### [~] 9. `executeHandlers()` is dead code
- **Status:** superseded. The new pattern uses `start()`. `executeHandlers()` was only meant to be called after a `decorate` chain, which we no longer do.
- **Replacement work:** delete the method.

### [~] 10. `mergeDeep` treats arrays as objects
- **Status:** superseded. `mergeDeep` is only called from `decorate()`. If `decorate()` is removed, `mergeDeep` and the surrounding `ContextAppendType`/`Reconcile`/`IsBothObject` types in `src/DiscordHandler/types.ts` go with it.
- **Replacement work:** delete.

### [~] 13. `🚀` emoji at `executeHandlers` log
- **Status:** superseded. The line lives inside `executeHandlers()`, which we're deleting per #9.

### [x] 15. Delete the superseded decorate/executeHandlers/mergeDeep code path — DONE in `c622e3c`
- Removed the `<Decorators>` generic, `decorators`/`useHandlers` fields, `on`/`handleEvent`/`decorate` (4 overloads)/`_copyHandlers`/`executeHandlers`/`use`, the `mergeDeep` helper, and the `Reconcile`/`IsBothObject`/`Prettify`/`ContextAppendType`/`EventContext` types from `types.ts`. Removed the corresponding test block. Net -241 lines, -3 type errors.

---


## Done (from "Highest-value")

### [x] 1. Optional `logger` crashes when omitted — DONE in `c631970`
- Constructor now defaults to `pino({ level: "silent" })` when no logger is provided; the field is typed as required `BaseLogger`. Same defaulting in `ActionLoader`. Two tests verify constructor + `start()` succeed without a logger. Eliminated 8 "Object is possibly 'undefined'" type errors.

### [x] 2. `services` initialized as `[]` but used as a map — DONE in `c631970`
- Field is now `private services: Record<string, unknown> = {}`; constructor's `this.services = []` line removed. Semantics unchanged.

### [x] 4. `refreshCommands` will crash on older runtimes; `config.guildId` is unsafe — DONE in `ed19205`
- Iterator Helpers replaced with `Array.from(this.commands.values()).map(v => v.command)`. `this.config` typed as `Config | undefined` from the registry. Framework's own `guildId` slice registered via `registerConfigSlice` so it's validated alongside handler slices at `start()`. -5 type errors.

## Done (from "Privacy", added 2026-11-29)

### [x] 25. `!image` is gone, and so are the photos it kept — DONE in `d1f82dc`
- **Problem:** a DM `!image` saves the attached pictures to `uploads/<discordUserId>.*` for ever, with no purpose and no way to delete them. Photos of members now live in Vereinsruhe (Falk, 2026-11-29).
- **Desired:** the command no longer exists; photos already stored on the production server are deleted.
- **AC:** a DM `!image` with a picture does nothing and stores nothing; the production `uploads/` folder is empty, confirmed by whoever runs the server.
- Command removed. Production never had an `uploads/` folder because `!image` was never used live, so there were no photos to delete (Falk, 2026-11-30).

### [x] 26. The conversation export is out of service — DONE in `3191b87`
- **Problem:** `/export-conversations` copies every readable message of up to 30 days, with full text, as a ZIP to the requester's device. It was an experiment for automatic posts about what happened in the space (Falk, 2026-11-29); it has no stated purpose, and Discord's Developer Policy forbids mining messages.
- **Desired:** the command is gone. If automatic summaries come back, they are a new item with a stated purpose, chosen channels and nothing stored.
- **AC:** `/export-conversations` no longer appears in Discord; no code path reads message history in bulk.
- Removed the handler, its `conversationsExport` config slice, its tests and `jszip`. A leftover config key is stripped at startup, not rejected.

### [x] 27. The bot asks Discord only for what it uses — DONE in `5c199b8`
- **Problem:** the bot requests the privileged Presence intent but only writes presence changes to a trace log; Message Content was needed only for the export; a `users` table (name, age, email) is defined but never used.
- **Desired:** only the intents and permissions the remaining features need, and no unused personal-data table.
- **AC:** the bot runs without Presence (and without Message Content once #26 is done) in the Developer Portal and in code; the `users` table is dropped by a migration; every feature still works.
- Intents are now Guilds, GuildMembers and DirectMessages. Migration 0006 dropped `users` in production on 2026-11-30, and the container now migrates on every start (`9fdf8b4`). Each intent and permission is explained in `docs/discord-access.md`.

## Done (from "Operations")

### ✅ S5.3 — Migrations run on deploy (S) (ex #23)
Schema changes needed a manual `db:migrate`.

**AC:** a fresh database is fully migrated after the first container start.
**Implementation notes:** done in `9fdf8b4`: the container runs pending migrations on every start and exits 1 if they fail. Confirmed by Falk 2026-12-15.

## Source of the 2026-05 review


Reviewers: self + `QualityDev` agent on 2026-05-04. Items 1, 4, 5, 6, 7, 8 were independently flagged by both. Item 2 was a self-finding. Item 14 was added after the typed-handler work surfaced the prod-config bypass. Item 15 was added when the `decorate`-superseding work made #6/#9/#10/#13 mechanical-deletions rather than substantive design choices.

