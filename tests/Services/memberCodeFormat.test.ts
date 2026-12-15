// @ts-ignore
import { describe, expect, test } from "bun:test";
import {
    AttemptLimiter, CODE_WORDS, codeMatches, generateWordCode, parseEnteredCode,
} from "../../src/Services/memberCodeFormat";

describe("word list", () => {
    test("256 distinct words, lower case, no umlauts", () => {
        expect(CODE_WORDS.length).toBe(256);
        expect(new Set(CODE_WORDS).size).toBe(256);
        for (const word of CODE_WORDS) expect(word).toMatch(/^[a-z]{2,10}$/);
    });
});

describe("generating codes", () => {
    test("two words joined by a dash", () => {
        const picks = [0, 185];
        expect(generateWordCode(() => picks.shift()!)).toBe("hammer-eule");
    });

    test("every generated code matches its own printed form", () => {
        for (let i = 0; i < 200; i++) {
            const stored = generateWordCode();
            expect(codeMatches(stored, parseEnteredCode(`${stored}-${i + 1}`)!)).toBe(true);
        }
    });
});

describe("entering a word code", () => {
    const stored = "hammer-eule";
    const cases: [string, number][] = [
        ["hammer-eule-42", 42],
        ["Hammer-Eule-42", 42],
        ["HAMMER EULE 42", 42],
        ["  hammer eule-42 ", 42],
        ["hammer_eule_42", 42],
        ["hammer--eule--42", 42],
        ["hammer-eule-4O", 40],
        ["hammer-eule-l2", 12],
    ];
    for (const [input, id] of cases) {
        test(`accepts "${input}"`, () => {
            const entered = parseEnteredCode(input)!;
            expect(entered.id).toBe(id);
            expect(codeMatches(stored, entered)).toBe(true);
        });
    }

    test("rejects a different word", () => {
        expect(codeMatches(stored, parseEnteredCode("hammer-igel-42")!)).toBe(false);
    });
});

describe("old codes stay valid, exactly as before", () => {
    const stored = "aB3xK9";
    test("exact input matches", () => {
        const entered = parseEnteredCode("aB3xK9-42")!;
        expect(entered.id).toBe(42);
        expect(codeMatches(stored, entered)).toBe(true);
    });
    test("case still matters for old codes", () => {
        expect(codeMatches(stored, parseEnteredCode("ab3xk9-42")!)).toBe(false);
    });
});

describe("unparseable input", () => {
    for (const input of ["", "hammer", "hammer-eule", "42", "hammer-eule-0", "-42"]) {
        test(`"${input}" is not a code`, () => {
            expect(parseEnteredCode(input)).toBeNull();
        });
    }
});

describe("attempt limit", () => {
    const t0 = new Date("2026-12-15T10:00:00Z");
    const minutes = (m: number) => new Date(t0.valueOf() + m * 60_000);

    test("blocks after 5 failures within an hour", () => {
        const limiter = new AttemptLimiter();
        for (let i = 0; i < 4; i++) limiter.recordFailure("u1", minutes(i));
        expect(limiter.isBlocked("u1", minutes(5))).toBe(false);
        limiter.recordFailure("u1", minutes(5));
        expect(limiter.isBlocked("u1", minutes(6))).toBe(true);
    });

    test("lets the person try again once the oldest failure is an hour old", () => {
        const limiter = new AttemptLimiter();
        for (let i = 0; i < 5; i++) limiter.recordFailure("u1", minutes(i));
        expect(limiter.isBlocked("u1", minutes(59))).toBe(true);
        expect(limiter.isBlocked("u1", minutes(60))).toBe(false);
    });

    test("counts each person separately", () => {
        const limiter = new AttemptLimiter();
        for (let i = 0; i < 5; i++) limiter.recordFailure("u1", minutes(i));
        expect(limiter.isBlocked("u2", minutes(6))).toBe(false);
    });
});
