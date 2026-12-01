# BACKLOG

Improvement candidates for `src/DiscordHandler/` and adjacent code, gathered from a self-review and a parallel review by the QualityDev agent on 2026-05-04. Each item has: the concrete problem, why it matters, and a sketch of the fix or test to write.

Last updated 2026-05-04 after #1, #2, and #15 landed on top of the typed-handler + Zod-validation work (`6a97255`, `b28903a`, `34a4977`, `9426b39`, `c622e3c`, `c631970`).

Decide which to pull into work. Mark with `[x]` once accepted/scheduled, `[~]` if explicitly declined, leave `[ ]` if undecided.

---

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

## Highest-value (still open)

### [x] 1. Optional `logger` crashes when omitted — DONE in `c631970`
- Constructor now defaults to `pino({ level: "silent" })` when no logger is provided; the field is typed as required `BaseLogger`. Same defaulting in `ActionLoader`. Two tests verify constructor + `start()` succeed without a logger. Eliminated 8 "Object is possibly 'undefined'" type errors.

### [x] 2. `services` initialized as `[]` but used as a map — DONE in `c631970`
- Field is now `private services: Record<string, unknown> = {}`; constructor's `this.services = []` line removed. Semantics unchanged.

### [ ] 3. Migrate legacy handlers to the typed-ctx pattern (was: untyped execute-context contract)
- **Status:** in progress. Migrated: `SpaceStateInfo.ts` (`d4a3ed7`), `presenceEvent.ts` (`3d11e22`), `readyHandler.ts` (`85a8934`), `welcomeUsers/welcomeMessage.ts` (`bf0f434`), `welcomeMember/welcomeInfos.ts` (`c7a2a43`), `trashInfos/nextTrashDatesCommand.ts` (`7724b1c`). Deleted as dead stubs: `trashInfos/regularTrashInfos.ts` (`e3dbc46`). Remaining handlers still on the untyped pattern: `memberCode/generateCodesCommand.ts`, `memberCode/listUnusedCodesCommand.ts`, `memberCode/membercodeCommand.ts`, `trashInfos/reactOnButtonClickInteractionCreateHandler.ts`, `spaceState/changeSpaceState.ts`. Plus the untracked `askForInfos.ts`.
- **Per-handler steps:** convert to `defineEventHandler` or `defineCommandHandler` with explicit `needs`, destructure the ctx in the `execute` signature (e.g. `execute(args, { logger, config })` for events, `execute(interaction, { logger })` for commands) — established convention — declare any config slice this handler reads via `registerConfigSlice` + `z.infer`, drop the untyped class body. Tighten any internal classes/services it constructs to take only what they actually need (see `d4a3ed7`'s `SpaceStateInfoProcessor` example).
- **Sequencing:** safe to do one handler per PR. The framework supports both old and new shapes simultaneously, so there is no flag-day. Both `defineEventHandler` and `defineCommandHandler` are now available (the latter added in `c7541dc`).

### [x] 4. `refreshCommands` will crash on older runtimes; `config.guildId` is unsafe — DONE in `ed19205`
- Iterator Helpers replaced with `Array.from(this.commands.values()).map(v => v.command)`. `this.config` typed as `Config | undefined` from the registry. Framework's own `guildId` slice registered via `registerConfigSlice` so it's validated alongside handler slices at `start()`. -5 type errors.

### [ ] 5. Double-listener registration on event handlers; silent map overwrites
- **File:** `src/DiscordHandler/DiscordHandler.ts:203, 217-220, 222`
- **Problem:** `registerActions` calls `client.on(eventType, …)` for every loaded event handler with no deduplication. Two `Events.ClientReady` handlers register two independent listeners on the same client. Note that the new typed-handler path uses the *same* `client.on(...)` call site, so this issue affects both paths. Additionally, `this.events.set(action.getName(), action)` keys the registry by `getName()` (not by event type), so two handlers that share a name silently overwrite — but both listeners are still live on the Discord client.
- **Fix:** Track event-type registrations explicitly. Warn (or error) on duplicate `getName()` for events and commands. Same defensive treatment in `commands.set` (`:225`).
- **Test:** Load a directory with two handlers sharing `getName()`; assert one is loaded and the other rejected with a clear log.

---

## Medium priority

### [ ] 7. `run` dispatch path remains untested
- **Status:** the `execute` event-dispatch path is now covered end-to-end by `tests/DiscordHandler/DiscordHandler-Typed.test.ts` (event emission → captured ctx → assertions). The `run` path and the command `execute` path are still uncovered.
- **Test:** Add a fixture command handler with only `execute` (no `run`), emit `interactionCreate`, assert ctx contents. Same for a legacy `run`-only event handler.

### [ ] 8. `ActionLoader` swallows handler constructor failures silently
- **File:** `src/DiscordHandler/ActionLoader.ts:90-93`
- **Problem:** A handler whose constructor throws (missing env var, bad import, runtime require error) is silently skipped from the loaded set. The outer `catch` re-throws only file-level load errors, not constructor errors.
- **Test:** Add a fixture file that exports a class throwing in its constructor. Assert other handlers still load. Assert the error is logged through a spy logger so test infra can verify it.

### [ ] 14. Hardcoded bot-ID switch decides which config to use
- **File:** `src/Services/trashDiscordService.ts:48-52`
- **Problem:** `TrashDiscordService` chooses between `config.trashInfo` (loaded from `msb.config.json`) and a hardcoded inline `msb` object based on `this.client?.user?.id == '1319391085641994280'`. Production config lives in code instead of `msb.prod.config.json`, the choice happens at runtime based on bot identity rather than environment, and the prod path bypasses the new Zod-driven config validation introduced via `registerConfigSlice` (since the inline object isn't passed through `validateConfig`).
- **Fix:** Pick which config file to load once at startup (e.g. via `NODE_ENV` or an explicit env var) so `index.js` ends up holding a single config object. Delete the inline `msb` block. The `TrashDiscordService` constructor then just reads `config.trashInfo` unconditionally. Once this is gone, every config path runs through `validateConfig` at `start()`.
- **Depends on:** runtime config validation — already landed in `34a4977`.

### [ ] 16. `SpaceStateInfoProcessor` instantiates the MQTT client directly
- **File:** `src/handlers/spaceState/SpaceStateInfo.ts` (`SpaceStateInfoProcessor` constructor)
- **Problem:** the processor calls `mqtt.connect(...)` itself, reads `process.env.MQTT_URL`/`MQTT_USER`/`MQTT_PASSWORD` directly, and owns the lifecycle of the MQTT connection. That hides a hard dependency: the processor cannot be exercised without a live broker, can't be mocked for tests, and concentrates connection-management logic inside a feature handler instead of a reusable service. Same shape will recur for any future handler that wants MQTT.
- **Fix:** introduce an `MqttService` (e.g. `src/Services/mqttService.ts`) that owns the connection, exposes a small surface (`subscribe(topic, handler)`, maybe `publish(topic, payload)` later), and is registered in the `Services` registry by augmenting from its own file. `index.js` constructs and `addService("mqttService", ...)` it the same way `trashService` is wired today. `SpaceStateInfoProcessor` then takes an `MqttService` (or the handler subscribes via `ctx.mqttService.subscribe(topic, ...)` and the processor never sees mqtt directly). Env-var reading moves out of the processor and into the service constructor or — better — into the env-var schema from #12.
- **Test:** with the service in place, the processor (or the handler) can be tested with a fake `MqttService` that synthesises messages, verifying state-change handling and `checkChangeAbuse` without a real broker.
- **Note:** mirrors the dependency-injection pattern the rest of the framework now uses. Doing this also makes #14's prod-config story land cleaner since `MqttService` would read its config slice through `registerConfigSlice` like everyone else.

---

## Lower priority

### [ ] 11. `src/commands/keyCodeCommand.js` is unreachable dead code
- **File:** `src/commands/keyCodeCommand.js` (untracked)
- **Problem:** `ActionLoader.isTypeScriptFile` (`ActionLoader.ts:53`) only matches `.ts`. The constructor loads from `handlerPath` which is `src/handlers/`, not `src/commands/`. So this file is never loaded. It also requires `../../msb.config.json` (gitignored).
- **Decision needed:** Port to TS and move under `src/handlers/`, or delete?

### [ ] 12. No env-var validation at startup
- **Files:** `src/index.js:112`, `src/DiscordHandler/DiscordHandler.ts:62, 276`
- **Problem:** `process.env.DISCORD_BOT_TOKEN`, `DISCORD_CLIENT_ID`, `DATABASE_URL`, `MQTT_USER`, `MQTT_PASSWORD` accessed without a guard. Missing values produce confusing downstream errors (e.g., `REST.setToken(undefined)` throws inside discord.js with a stack that doesn't reveal the cause).
- **Fix:** Now that Zod is a project dependency, this is one schema:
  ```ts
  const env = z.object({
    DISCORD_BOT_TOKEN: z.string(),
    DISCORD_CLIENT_ID: z.string(),
    DATABASE_URL: z.string().url(),
    MQTT_USER: z.string(),
    MQTT_PASSWORD: z.string(),
  }).parse(process.env);
  ```
  Place it at the top of `index.js`. Same fail-fast UX as `start()`.

---

## Playbook retrofit gaps (added 2026-11-12)

Gaps against the TypeScript/Bun starter checklist in `ai-development-skill/docs/languages/typescript-bun.md`. Intent only; approach is chosen when an item is pulled.

### [ ] 17. A working lint/format check
- **Problem:** `bunx eslint` crashes (ESLint 9 ignores the legacy `.eslintrc.json`), so there is no fast check after a change.
- **Desired:** one zero-warning lint/format command that passes on `main` and runs in CI.
- **AC:** the command exits 0 on a clean checkout; CI fails on a new lint error.

### [ ] 18. Type-checking that passes and is enforced
- **Problem:** `bunx tsc --noEmit` reports 49 errors, `tsconfig.json` is gitignored (so fresh clones and CI have none), and the strict flags from the playbook (`noUncheckedIndexedAccess`, `noImplicitOverride`, `verbatimModuleSyntax`, `isolatedModules`) are off.
- **Desired:** a tracked tsconfig and a `typecheck` script that is green and part of the gate.
- **AC:** `typecheck` exits 0 on a fresh clone; CI runs it.

### [ ] 19. One-command quality gate with evidence
- **Problem:** the gate is only `bun test`; there is no `qa` script that runs lint, typecheck and tests in order and leaves evidence.
- **Desired:** a single `qa` command, referenced in CLAUDE.md `## Gate`, that writes a summary file.
- **AC:** `qa` fails if any stage fails; the summary records each stage's result.

### [ ] 20. Commit hooks that enforce the house rules
- **Problem:** nothing stops a commit with lint errors, a non-conventional message, or AI attribution.
- **Desired:** hooks that run the fast check and validate the commit message, installed with one setup command.
- **AC:** a commit with a bad message or lint error is rejected locally.

### [ ] 21. Supply-chain hygiene: install delay, automated updates, single lockfile
- **Problem:** no `bunfig.toml` (no `minimumReleaseAge`), no Renovate / scheduled audit, and a stale `package-lock.json` sits next to `bun.lock`; jest leftovers (`@types/jest`, `ts-jest`) remain in devDependencies.
- **Desired:** new releases are held back a day, dependency and action-pin updates arrive as PRs, and only the Bun lockfile exists.
- **AC:** Renovate (or equivalent) opens update PRs; a weekly audit runs; `package-lock.json` is gone.

### [ ] 22. Clean shutdown in the container
- **Problem:** only SIGINT is handled; `docker stop` sends SIGTERM to Bun as PID 1, MQTT and the scheduler are never closed, and unhandled rejections are not trapped.
- **Desired:** the bot stops accepting work, closes Discord/MQTT/DB/scheduler and exits on SIGTERM.
- **AC:** `docker stop` exits within the grace period with a clean-shutdown log line.

### [ ] 23. Migrations run on deploy
- **Problem:** the bot doesn't apply Drizzle migrations at start (`migrateDB()` exists but its call is commented out in `src/index.js:54`); schema changes need a manual `db:migrate`.
- **Desired:** the container applies pending migrations before the bot connects.
- **AC:** a fresh database is fully migrated after the first container start.

### [ ] 24. Standard dev lifecycle scripts
- **Problem:** only `dev` exists; there are no detached `dev:start/stop/status/logs` wrappers, no `deps:check`/`security:scan`, and stray scratch files (`src/example.ts`, `src/generictest.ts`, `src/test*.ts`, `build.sh`, `output.pdf`) linger.
- **Desired:** the playbook script set, so agents never run the bot inline.
- **AC:** `dev:start` returns immediately and `dev:status` reports the running bot.

---

## Privacy (added 2026-11-29)

From the MakerSpace's privacy check (`msb-datenschutz/dienste/discord.md`, sections 5 and 6.2). The privacy notice can only promise what these items deliver. Intent only.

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

### [ ] 28. A member's Discord ID is forgotten when the membership ends
- **Problem:** `membercodes` keeps who redeemed a code and when, for ever, even after the person loses the member role or leaves.
- **Desired:** when someone loses the member role or leaves the server, the bot removes their Discord ID from the codes they redeemed.
- **AC:** after the role is taken away, the database no longer links that person to any code; a person who comes back can redeem a new code.

### [ ] 29. People can read what the bot does with their data and ask for deletion
- **Problem:** Discord's Developer Terms require a privacy policy that says what the bot collects, how it is used and how to have it deleted, linked in the Developer Portal. The bot has none.
- **Desired:** a short privacy text for the bot (or a section in the Verein's privacy notice) and a way to have one's data deleted, linked from the Developer Portal and from the bot.
- **AC:** the Developer Portal shows the privacy policy URL; the text or a slash command tells people how to have their data deleted, and doing so removes their rows.

### [ ] 30. The space state arrives over an encrypted connection
- **Problem:** the bot connects to the MQTT broker over plain `mqtt://` with credentials by default.
- **Desired:** the connection is encrypted.
- **AC:** the production config uses `mqtts://`; a plain connection is refused or warned about at start.

### [ ] 31. The bot runs on the Verein's own server
- **Problem:** the bot runs on a server Falk rents privately at DigitalOcean (EU). That needs a data processing agreement between the Verein and Falk, and nobody else can take over operations. Which image and config run there is unknown: the current code would not start with the local production config.
- **Desired:** the bot runs on an instance of the Verein, from a known image and config, with its database and logs there; the old server's data is handed over and deleted, which ends the agreement.
- **AC:** the bot answers from the Verein's instance; the running image tag and config are documented; the old server holds no bot data any more, confirmed in writing.

### [ ] 32. Logs keep no names for long
- **Problem:** at info and warn level the bot logs user names and IDs (image handler, welcome failures), and Docker log retention on the host is not set.
- **Desired:** logs name people only where needed for debugging and are deleted after 14 days.
- **AC:** the container's log rotation keeps at most 14 days; a normal day's info log contains no display names.

---

## Upcoming features (merged from `UPCOMING.md`, 2026-11-12)

Feature ideas, not yet sliced into stories.

- **welcome new users**
- **help out new members with information**
- **event info**
  - announce events of the next 14 days
  - announce event 1 day before
  - list all events
  - tell info about msb events
- **inventory**
  - tell me where i might find stuff
  - tell me where i have to put stuff
- **projects**
  - inform about current projects
- **knowledge**
  - who has what knowledge

---

## Recommended sequencing

Done so far: #1, #2, #4, #6, #9, #10, #13, #15. Plus the projects feature removal (`d41f53d`) which fixed the only previously-failing test.

1. **#3 migration** — convert handlers to `defineEventHandler` one at a time. After each, delete the corresponding old class. The POC stays last; remove it once the real `SpaceStateInfo.ts` is migrated.
2. **#5 + #7 + #8** — once typing is solid these become mechanical: write the test first, then make the change.
3. **#14** — kill the bot-ID config switch; everything goes through `validateConfig`.
4. **#11 + #12** — small cleanups.

## Source

Reviewers: self + `QualityDev` agent on 2026-05-04. Items 1, 4, 5, 6, 7, 8 were independently flagged by both. Item 2 was a self-finding. Item 14 was added after the typed-handler work surfaced the prod-config bypass. Item 15 was added when the `decorate`-superseding work made #6/#9/#10/#13 mechanical-deletions rather than substantive design choices.

---

## Trash reminders (added 2026-12-01)

### [ ] 33. The black bin (Restmüll) still gets a "put it out" button
- **Problem:** the MakerSpace doesn't put out the black bin. Restmüll is listed as a type that needs no confirmation, yet before a Restmüll pickup the bot still posts the "Hast du den Müll rausgestellt?" request with a button for it (Falk, 2026-12-01; from an Obsidian todo of 2025-09-23 "Schwarzen Müll ausblenden").
- **Desired:** announcing the pickup dates is fine, but nobody is asked to confirm the black bin.
- **AC:** on the day before a Restmüll-only pickup the date is announced and no button appears; on a day with Restmüll plus another bin the button appears and names only the other bin; the symptom is reproduced before the fix and gone after.

### [ ] 34. The bot warns before it runs out of trash dates
- **Problem:** the bot only knows the pickup dates it was given. When the last one has passed it silently stops reminding, and nobody notices until a bin is missed. Nobody remembers how to give it new dates either (Falk, 2026-12-01, voice note).
- **Desired:** well before the last known date, the bot says in the channel that its dates are running out and explains how to give it new ones.
- **AC:** about 4 weeks before the last known pickup date the bot posts one message naming that date and the steps to load new dates; it does not repeat the message every day; once new dates are loaded, no warning appears until they run low again. Size: S.
