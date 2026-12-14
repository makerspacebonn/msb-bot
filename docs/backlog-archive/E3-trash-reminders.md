# Archive: E3 — Trash reminders

Done stories of epic E3, moved from `docs/BACKLOG.md`.

### ✅ S3.1 — The black bin (Restmüll) gets no "put it out" button (S) (ex #33)
The MakerSpace doesn't put out the black bin, yet before a Restmüll pickup the bot still asks "Hast du den Müll rausgestellt?" with a button for it (Falk, 2026-12-01).

**AC:** on the day before a Restmüll-only pickup the date is announced and no button appears; on a day with Restmüll plus another bin the button names only the other bin; the symptom is reproduced before the fix and gone after.
**Implementation notes:** the configured skip type was `Restmülltonne`, but the calendar names the bin `Restabfallbehälter`, so the filter never matched; the old test used the invented name too. Reproduced with real calendar types in a test, fixed in the production defaults and the local config files. Trap recorded in `docs/runtime-traps.md`. Done 2026-12-15.


### ✅ S3.4 — Trash messages come at fixed times, once (S)
The bot announced every pickup on each of the three days before it, repeated the announcement every ~30 messages, posted shortly after midnight, and asked for confirmation of bulky waste (Falk, 2026-12-15).

**AC:** bins are announced 2 days before the pickup and mentioned again on the put-out day (the day before the pickup); bulky waste is announced 7 days before and mentioned on the put-out day; only the confirmation request has a button, and none appears for the black bin, bulky waste or Christmas trees; nothing is posted before 9:00 Berlin time; each announcement and reminder is posted once a day, only the button request is brought back to the front until someone answers.
**Implementation notes:** the day plan is a pure function with an injected clock (`src/Services/trashSchedule.ts`) counting Berlin calendar days, so DST and late evenings don't shift it. Reminders without a button read "Morgen kommt die Abfuhr: …". `postOnce` also checks the last 50 channel messages, so a restart does not repost. Verified by table-driven tests and a simulation of the real service with a fake channel over the 2026/27 dates. Done 2026-12-15.
