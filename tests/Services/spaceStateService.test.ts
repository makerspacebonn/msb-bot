// @ts-ignore
import { beforeAll, describe, expect, test } from "bun:test";
import { ChangeResult, SpaceStateService } from "../../src/handlers/spaceState/services/spaceStateService";

beforeAll(() => {
    process.env.MSB_STATE_API_URL = "https://status.example/api/msb/state/";
    process.env.MSB_STATE_API_KEY = "test-key";
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function serviceAnswering(answer: (url: string, init: RequestInit) => Promise<Response>, timeoutMs = 50) {
    const calls: { url: string, key: string }[] = [];
    const fetchFn = (async (url: string, init: RequestInit) => {
        calls.push({ url, key: (init.headers as Record<string, string>)["msb-key"] });
        return answer(url, init);
    }) as unknown as typeof fetch;
    return { service: new SpaceStateService(fetchFn, timeoutMs), calls };
}

describe("changing the space state (S2.1)", () => {
    test("confirmed open with end time: changed, right URL and key", async () => {
        const { service, calls } = serviceAnswering(async () => json({ state: { open: true, openUntil: "22:00" } }));
        expect(await service.changeState("open", "22:00")).toEqual({ kind: "changed" });
        expect(calls).toEqual([{ url: "https://status.example/api/msb/state/openUntil/22:00", key: "test-key" }]);
    });

    test("confirmed close: changed", async () => {
        const { service } = serviceAnswering(async () => json({ state: { open: false } }));
        expect(await service.changeState("close", null)).toEqual({ kind: "changed" });
    });

    const refusals: [string, () => Response][] = [
        ["wrong key (401)", () => json({ message: "Go away!" }, 401)],
        ["200 with an error text", () => json("Wrong timestring")],
        ["200 but still the old state", () => json({ state: { open: false } })],
        ["server error", () => new Response("oops", { status: 500 })],
    ];
    for (const [name, answer] of refusals) {
        test(`${name}: rejected`, async () => {
            const { service } = serviceAnswering(async () => answer());
            expect((await service.changeState("open", null)).kind).toBe("rejected");
        });
    }

    test("no answer within the time limit: timeout", async () => {
        const { service } = serviceAnswering((_, init) => new Promise((_, reject) => {
            init.signal!.addEventListener("abort", () => reject(init.signal!.reason));
        }), 30);
        const started = Date.now();
        expect(await service.changeState("open", null)).toEqual({ kind: "timeout" });
        expect(Date.now() - started).toBeLessThan(1_000);
    });

    test("network error: unreachable", async () => {
        const { service } = serviceAnswering(async () => { throw new TypeError("fetch failed"); });
        expect(await service.changeState("close", null)).toEqual({ kind: "unreachable" });
    });
});

describe("what the key holder reads", () => {
    const cases: [ChangeResult, string | null, string][] = [
        [{ kind: "changed" }, "22:00", "Space state changed to open until 22:00."],
        [{ kind: "changed" }, null, "Space state changed to open."],
        [{ kind: "rejected", status: 401 }, null, "nicht geändert"],
        [{ kind: "timeout" }, null, "nicht innerhalb von 10 Sekunden"],
        [{ kind: "unreachable" }, null, "nicht erreichbar"],
    ];
    for (const [result, until, expected] of cases) {
        test(`${result.kind}${until ? " with end time" : ""}`, () => {
            expect(SpaceStateService.replyText(result, "open", until)).toContain(expected);
        });
    }
});
