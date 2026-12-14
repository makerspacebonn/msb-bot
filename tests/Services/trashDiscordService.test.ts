// @ts-ignore
import { describe, expect, test } from "bun:test";
import { TrashDate } from "../../src/Services/TrashService";
import { MSB_TRASH_CONFIG } from "../../src/Services/trashDiscordService";
import { calendarDaysUntil, isPostingTime, planTrashMessages } from "../../src/Services/trashSchedule";

// A pickup day as the calendar parser produces it: midnight Berlin time.
const pickup = (type: string, day: string) => new TrashDate(type, new Date(`${day}T00:00:00+01:00`));
const at = (iso: string) => new Date(iso);

// Type names as the bot parses them from muell.ics (see docs/runtime-traps.md).
const BIN = "Papierbehälter";
const BLACK_BIN = "Restabfallbehälter";
const BULKY = "Sperrmüll";

describe("which pickups the bot mentions today, and how", () => {
    const now = at("2027-01-04T09:00:00+01:00"); // Monday
    const cases: [string, TrashDate, "announce" | "remindWithoutButton" | "askToConfirm" | "nothing"][] = [
        ["bin, 3 days ahead", pickup(BIN, "2027-01-07"), "nothing"],
        ["bin, 2 days ahead", pickup(BIN, "2027-01-06"), "announce"],
        ["bin, put-out day", pickup(BIN, "2027-01-05"), "askToConfirm"],
        ["black bin, 2 days ahead", pickup(BLACK_BIN, "2027-01-06"), "announce"],
        ["black bin, put-out day: no button (S3.1)", pickup(BLACK_BIN, "2027-01-05"), "remindWithoutButton"],
        ["Christmas trees, put-out day: no button", pickup("Weihnachtsbäume", "2027-01-05"), "remindWithoutButton"],
        ["bulky waste, 8 days ahead", pickup(BULKY, "2027-01-12"), "nothing"],
        ["bulky waste, a week ahead", pickup(BULKY, "2027-01-11"), "announce"],
        ["bulky waste, 2 days ahead", pickup(BULKY, "2027-01-06"), "nothing"],
        ["bulky waste, put-out day: no button", pickup(BULKY, "2027-01-05"), "remindWithoutButton"],
        ["pickup today", pickup(BIN, "2027-01-04"), "nothing"],
    ];

    for (const [name, date, expected] of cases) {
        test(name, () => {
            const plan = planTrashMessages([date], now, MSB_TRASH_CONFIG);
            const where = (Object.keys(plan) as (keyof typeof plan)[]).filter(k => plan[k].length > 0);
            expect(where).toEqual(expected === "nothing" ? [] : [expected]);
        });
    }

    test("black bin plus paper on the put-out day: the button names only paper", () => {
        const plan = planTrashMessages([pickup(BLACK_BIN, "2027-01-05"), pickup(BIN, "2027-01-05")], now, MSB_TRASH_CONFIG);
        expect(plan.askToConfirm.map(d => d.type)).toEqual([BIN]);
        expect(plan.remindWithoutButton.map(d => d.type)).toEqual([BLACK_BIN]);
    });
});

describe("calendar days in Berlin", () => {
    test("late evening still counts the same day", () => {
        expect(calendarDaysUntil(pickup(BIN, "2027-01-06").startDate, at("2027-01-04T23:50:00+01:00"))).toBe(2);
    });

    test("across the switch to summer time", () => {
        const sundayAfterSwitch = new TrashDate(BIN, new Date("2027-03-29T00:00:00+02:00"));
        expect(calendarDaysUntil(sundayAfterSwitch.startDate, at("2027-03-27T00:30:00+01:00"))).toBe(2);
    });
});

describe("posting time", () => {
    test("nothing before 9 in Berlin, also in summer", () => {
        expect(isPostingTime(at("2027-01-04T08:59:00+01:00"), 9)).toBe(false);
        expect(isPostingTime(at("2027-01-04T09:00:00+01:00"), 9)).toBe(true);
        expect(isPostingTime(at("2027-07-05T08:30:00+02:00"), 9)).toBe(false);
        expect(isPostingTime(at("2027-07-05T07:00:00Z"), 9)).toBe(true); // 09:00 CEST
    });
});
