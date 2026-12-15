// @ts-ignore
import { describe, expect, test } from "bun:test";
import pino from "pino";
import { SpaceStateAnnouncer } from "../../src/Services/spaceStateAnnouncer";

const logger = pino({ level: "silent" });
const NOW = Date.parse("2026-12-15T18:00:00Z");

function announcer() {
    const posts: string[] = [];
    const a = new SpaceStateAnnouncer(async content => { posts.push(content); }, logger, () => NOW);
    return { a, posts };
}
const msg = (open: boolean, openUntil = "", lastchange = NOW / 1000) => JSON.stringify({ open, openUntil, lastchange });

describe("space state announcements", () => {
    test("the first message after start only sets the baseline", async () => {
        const { a, posts } = announcer();
        await a.handle(msg(true));
        expect(posts).toEqual([]);
    });

    test("a change is announced, a repeat is not", async () => {
        const { a, posts } = announcer();
        await a.handle(msg(false));
        await a.handle(msg(true));
        await a.handle(msg(true));
        await a.handle(msg(false));
        expect(posts).toEqual(["Der Makerspace ist nun geöffnet.", "Der Makerspace ist nun geschlossen."]);
    });

    test("opening with an end time names it", async () => {
        const { a, posts } = announcer();
        await a.handle(msg(false));
        await a.handle(msg(true, "22:00"));
        expect(posts).toEqual(["Der Makerspace ist bis 22:00 geöffnet."]);
    });

    test("more than 4 changes within an hour earn a telling-off", async () => {
        const { a, posts } = announcer();
        await a.handle(msg(false));
        for (let i = 0; i < 5; i++) await a.handle(msg(i % 2 === 0));
        expect(posts.at(-1)).toBe("Hör auf dauernd den Knopf zu drücken!");
    });

    test("changes older than an hour don't count", async () => {
        const { a, posts } = announcer();
        const twoHoursAgo = NOW / 1000 - 7200;
        await a.handle(msg(false));
        for (let i = 0; i < 5; i++) await a.handle(msg(i % 2 === 0, "", twoHoursAgo));
        expect(posts).not.toContain("Hör auf dauernd den Knopf zu drücken!");
    });

    test("a broken message is logged as a warning and ignored; the next valid one is announced (S2.2)", async () => {
        const warnings: string[] = [];
        const posts: string[] = [];
        const warnLogger = { ...logger, debug() {}, warn: (m: string) => { warnings.push(m); } } as any;
        const a = new SpaceStateAnnouncer(async content => { posts.push(content); }, warnLogger, () => NOW);
        await a.handle(msg(false));
        for (const broken of ["not json", "{", "null", '"open"', '{"open":"yes"}', '{"openUntil":"22:00"}']) {
            await a.handle(broken);
        }
        await a.handle(msg(true));
        expect(warnings).toHaveLength(6);
        expect(posts).toEqual(["Der Makerspace ist nun geöffnet."]);
    });

    test("a real message from the status service is understood", async () => {
        const { a, posts } = announcer();
        await a.handle('{"open":false,"lastchange":1765800000}');
        await a.handle('{"open":true,"lastchange":1765803600,"message":"nur für Mitglieder","openUntil":"22:00"}');
        expect(posts).toEqual(["Der Makerspace ist bis 22:00 geöffnet."]);
    });
});
