// @ts-ignore
import { describe, expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { Client } from "discord.js";
import { DiscordHandler } from "../../src/DiscordHandler/DiscordHandler";
import { installProcessHandlers, isShutdownable, ProcessShutdown, shutdownInOrder } from "../../src/Services/shutdown";
import { closed as fixtureClosed } from "../testData/shutdownHandler/withShutdown";

function recordingLogger() {
    const lines: string[] = [];
    const log = (level: string) => (...args: unknown[]) => {
        lines.push(`${level}: ${args.filter(a => typeof a === "string").join("")}`);
    };
    const logger = { info: log("info"), error: log("error"), debug: log("debug"), fatal: log("fatal"), warn: log("warn"), trace: log("trace"), level: "debug", silent() {} } as any;
    return { lines, logger };
}

const part = (closed: string[], name: string) => ({ name, part: { shutdown: () => { closed.push(name); } } });

describe("shutdownInOrder", () => {
    test("closes the parts in the given order", async () => {
        const { logger } = recordingLogger();
        const closed: string[] = [];
        expect(await shutdownInOrder([part(closed, "mqtt"), part(closed, "discord"), part(closed, "db")], logger)).toBe(true);
        expect(closed).toEqual(["mqtt", "discord", "db"]);
    });

    test("a failing or hanging part is logged, the rest still close", async () => {
        const { logger, lines } = recordingLogger();
        const closed: string[] = [];
        const ok = await shutdownInOrder([
            { name: "throws", part: { shutdown: () => { throw new Error("boom"); } } },
            { name: "hangs", part: { shutdown: () => new Promise(() => {}) } },
            part(closed, "db"),
        ], logger, 30);
        expect(ok).toBe(false);
        expect(closed).toEqual(["db"]);
        expect(lines.filter(l => l.startsWith("error:"))).toEqual(["error: could not close throws", "error: could not close hangs"]);
    });

    test("isShutdownable recognises anything with a shutdown function", () => {
        expect(isShutdownable({ shutdown() {} })).toBe(true);
        expect(isShutdownable({ shutdown: undefined })).toBe(false);
        expect(isShutdownable(null)).toBe(false);
        expect(isShutdownable("db")).toBe(false);
    });
});

describe("DiscordHandler.shutdown", () => {
    test("handlers first, then the Discord client, then services newest first; others are skipped", async () => {
        const { logger } = recordingLogger();
        const closed: string[] = [];
        fixtureClosed.length = 0;
        const client = new Client({ intents: [] });
        client.destroy = async () => { closed.push("discord client"); };
        const handler = new DiscordHandler({ handlerPath: __dirname + "/../testData/shutdownHandler", client, logger });
        handler.addService("db", { shutdown: () => { closed.push("service db"); } });
        handler.addService("config", { some: "value" });
        handler.addService("trashDiscordService", { shutdown: () => { closed.push("service trashDiscordService"); } });

        expect(await handler.shutdown()).toBe(true);

        expect(fixtureClosed).toEqual(["handler holds-a-connection"]);
        expect(closed).toEqual(["discord client", "service trashDiscordService", "service db"]);
    });
});

describe("ProcessShutdown", () => {
    const setup = (stopAll: () => Promise<boolean>, deadlineMs = 1_000) => {
        const { lines, logger } = recordingLogger();
        const exits: number[] = [];
        return { lines, logger, exits, shutdown: new ProcessShutdown(logger, stopAll, (code: number) => exits.push(code), deadlineMs) };
    };

    test("logs a clean-shutdown line and exits 0", async () => {
        const { lines, exits, shutdown } = setup(async () => true);
        await shutdown.run("SIGTERM");
        expect(lines).toEqual(["info: shutting down (SIGTERM)", "info: clean shutdown"]);
        expect(exits).toEqual([0]);
    });

    test("exits 1 when something could not be closed", async () => {
        const { exits, shutdown } = setup(async () => false);
        await shutdown.run("SIGTERM");
        expect(exits).toEqual([1]);
    });

    test("a second signal does not stop things twice", async () => {
        let stops = 0;
        const { exits, shutdown } = setup(async () => { stops++; return true; });
        await Promise.all([shutdown.run("SIGTERM"), shutdown.run("SIGINT")]);
        expect(stops).toBe(1);
        expect(exits).toEqual([0]);
    });

    test("exits anyway when stopping exceeds the deadline", async () => {
        const { exits, lines, shutdown } = setup(() => new Promise(() => {}), 30);
        void shutdown.run("SIGTERM");
        await new Promise(resolve => setTimeout(resolve, 60));
        expect(exits).toEqual([1]);
        expect(lines.some(l => l.includes("took longer than 30 ms"))).toBe(true);
    });
});

describe("process handlers", () => {
    const setup = () => {
        const { lines, logger } = recordingLogger();
        const exits: number[] = [];
        const shutdown = new ProcessShutdown(logger, async () => true, (code: number) => exits.push(code));
        const proc = new EventEmitter();
        installProcessHandlers(proc, shutdown, logger);
        return { lines, exits, shutdown, proc };
    };

    for (const signal of ["SIGTERM", "SIGINT"]) {
        test(`${signal} starts the shutdown`, async () => {
            const { exits, shutdown, proc } = setup();
            proc.emit(signal);
            await shutdown.run("again");
            expect(exits).toEqual([0]);
        });
    }

    test("an unhandled rejection is logged and does not stop the bot", () => {
        const { lines, exits, proc } = setup();
        proc.emit("unhandledRejection", new Error("lost promise"));
        expect(lines).toContain("error: unhandled promise rejection");
        expect(exits).toEqual([]);
    });

    test("an uncaught exception is logged and shuts down with exit code 1", async () => {
        const { lines, exits, shutdown, proc } = setup();
        proc.emit("uncaughtException", new Error("crash"));
        await shutdown.run("again");
        expect(lines).toContain("fatal: uncaught exception");
        expect(exits).toEqual([1]);
    });
});
