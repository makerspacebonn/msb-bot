// Database tests: run with `bun run test:db` (scripts/test-db.sh), which starts a
// throwaway Postgres and sets TEST_DATABASE_URL. Plain `bun test` skips them.
// @ts-ignore
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createDb } from "../../src/db/client";
import { eq } from "drizzle-orm";
import * as schema from "../../src/db/schema";
import type { MembercodeCommandHandler } from "../../src/handlers/memberCode/membercodeCommand";

const testDb = process.env.TEST_DATABASE_URL;
// Never touch a database that wasn't started for the tests.
const runAgainstTestDb = !!testDb && process.env.DATABASE_URL === testDb;

// Each test uses its own guild and users, so tests don't see each other's codes.
let unique = 0;
const nextId = () => `${Date.now()}${++unique}`;

interface FakeRun {
    interaction: any;
    replies: string[];
    rolesAdded: string[];
    done: Promise<string>;
}

// The parts of a Discord slash-command interaction the member-code commands use.
function fakeInteraction(options: { guildId: string; userId: string; code?: string; amount?: number }): FakeRun {
    const replies: string[] = [];
    const rolesAdded: string[] = [];
    let finish: (content: string) => void;
    const done = new Promise<string>(resolve => (finish = resolve));
    const interaction = {
        isChatInputCommand: () => true,
        user: { id: options.userId },
        member: { roles: { cache: new Map() } },
        channel: { type: 0 },
        guild: {
            id: options.guildId,
            members: { fetch: async () => ({ roles: { add: async (role: string) => { rolesAdded.push(role); } } }) },
        },
        options: {
            getString: () => options.code,
            getInteger: () => options.amount,
        },
        deferReply: async () => {},
        editReply: async ({ content }: { content: string }) => { replies.push(content); finish(content); },
    };
    return { interaction, replies, rolesAdded, done };
}

describe.skipIf(!runAgainstTestDb)("member codes against the test database", () => {
    const db = createDb(testDb!);
    afterAll(() => db.$client.end());

    // Imported only here: the handlers read msb.config.json (gitignored) at import time,
    // so a plain `bun test` without it (CI) must not load them.
    let commands: typeof import("../../src/handlers/memberCode/membercodeCommand");
    let generateCommands: typeof import("../../src/handlers/memberCode/generateCodesCommand");
    beforeAll(async () => {
        commands = await import("../../src/handlers/memberCode/membercodeCommand");
        generateCommands = await import("../../src/handlers/memberCode/generateCodesCommand");
    });
    const newRedeemHandler = () => new commands.MembercodeCommandHandler();

    const redeem = async (handler: MembercodeCommandHandler, guildId: string, userId: string, code: string) => {
        const run = fakeInteraction({ guildId, userId, code });
        await handler.execute({ interaction: run.interaction, db });
        return { reply: await run.done, rolesAdded: run.rolesAdded };
    };

    const generate = async (guildId: string, amount: number) => {
        const admin = nextId();
        const run = fakeInteraction({ guildId, userId: admin, amount });
        const config = { membercodes: { allowedUsers: [admin], allowedRole: "none" } };
        await new generateCommands.GenerateCodesCommandHandler().execute({ interaction: run.interaction, config, logger: { debug() {} }, db } as any);
        return run.replies.at(-1)!.split("\n").slice(1);
    };

    test("generated codes are word codes with the row id", async () => {
        const codes = await generate(nextId(), 3);
        expect(codes).toHaveLength(3);
        for (const code of codes) expect(code).toMatch(/^[a-z]+-[a-z]+-\d+$/);
    });

    test("a code typed loosely unlocks the member role and is then used up", async () => {
        const guildId = nextId();
        const [code] = await generate(guildId, 1);
        const handler = newRedeemHandler();
        const typed = ` ${code.toUpperCase().replaceAll("-", " ")} `;

        const first = await redeem(handler, guildId, nextId(), typed);
        expect(first.reply).toContain("Willkommen im Mitgliederbereich");
        expect(first.rolesAdded).toHaveLength(1);

        const second = await redeem(handler, guildId, nextId(), code);
        expect(second.reply).toContain("bereits verwendet");
        expect(second.rolesAdded).toHaveLength(0);
    });

    test("an old code still works, exactly as printed", async () => {
        const guildId = nextId();
        const [row] = await db.insert(schema.memberCodesTable).values({ code: `aB3x${unique}`, guildId }).returning();
        const handler = newRedeemHandler();

        const wrongCase = await redeem(handler, guildId, nextId(), `${row.code.toLowerCase()}-${row.id}`);
        expect(wrongCase.reply).toContain("nicht gefunden");

        const exact = await redeem(handler, guildId, nextId(), `${row.code}-${row.id}`);
        expect(exact.reply).toContain("Willkommen im Mitgliederbereich");
    });

    test("after 5 wrong codes even a valid code is refused, and the code stays unused", async () => {
        const guildId = nextId();
        const [code] = await generate(guildId, 1);
        const handler = newRedeemHandler();
        const guesser = nextId();

        for (let i = 0; i < 5; i++) {
            const wrong = await redeem(handler, guildId, guesser, `falsch-wort-${i + 1}`);
            expect(wrong.reply).toContain("nicht gefunden");
        }
        const blocked = await redeem(handler, guildId, guesser, code);
        expect(blocked.reply).toContain("zu viele falsche Codes");
        expect(blocked.rolesAdded).toHaveLength(0);

        const id = Number(code.split("-").at(-1));
        const row = await db.query.memberCodesTable.findFirst({ where: eq(schema.memberCodesTable.id, id) });
        expect(row?.userId).toBeNull();

        const someoneElse = await redeem(handler, guildId, nextId(), code);
        expect(someoneElse.reply).toContain("Willkommen im Mitgliederbereich");
    });

    test("50 redemptions don't open more database connections (S1.2)", async () => {
        const openConnections = async () => {
            const result = await db.$client.query("select count(*)::int as n from pg_stat_activity where datname = current_database()");
            return result.rows[0].n as number;
        };
        const guildId = nextId();
        const handler = newRedeemHandler();
        for (let i = 0; i < 5; i++) await redeem(handler, guildId, nextId(), `warm-up-${i + 1}`);
        const before = await openConnections();
        for (let i = 0; i < 50; i++) await redeem(handler, guildId, nextId(), `nicht-da-${i + 1}`);
        expect(await openConnections()).toBe(before);
    });
});
