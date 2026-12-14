# Trash dates: where they come from and how to renew them

The bot reads pickup dates from `src/muell.ics`, which ships inside the image. When the last date in that file has passed, the reminders stop silently (warning before that: `docs/BACKLOG.md` S3.2).

**Source:** the bonnorange Abfallplaner, [bonnorange.de/abfuhrtermine](https://www.bonnorange.de/abfuhrtermine), address **Kennedyallee 18, 53175 Bonn**, exported as a calendar file (`Leerungstermine<id>.ics`, `PRODID: https://www5.bonn.de/WasteManagementBonnOrange`). The next year's dates were available by mid-December in 2026.

**Renew (once a year, in December):**
1. Download the calendar export for the next year from the Abfallplaner.
2. Append its `VEVENT` blocks to `src/muell.ics` instead of replacing the file, so the remaining dates of the current year stay. Keep a single `BEGIN:VCALENDAR` / `END:VCALENDAR`.
3. Check: number of events and first/last date (`grep -c BEGIN:VEVENT src/muell.ics`), and run `bun test`.
4. Commit (`chore(trash): add <year> pickup dates`) and push: the new image carries the file.

Last renewed: 2026-12-15 (dates up to 2027-12-30).
