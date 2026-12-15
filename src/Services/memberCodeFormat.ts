import {randomInt} from "node:crypto";

// Member codes are printed and typed by people: two easy German words plus the
// row id, e.g. "hammer-eule-42". No umlauts or ß, so any keyboard works.
// 256 words -> 65,536 word pairs per id; with the attempt limit that is out of reach.
export const CODE_WORDS = [
    "hammer", "zange", "feile", "bohrer", "schraube", "mutter", "nagel", "hobel",
    "zwinge", "kleber", "pinsel", "farbe", "lack", "draht", "kabel", "lampe",
    "motor", "akku", "sensor", "platine", "chip", "diode", "relais", "schalter",
    "taster", "stecker", "buchse", "lupe", "laser", "drucker", "spule", "filament",
    "roboter", "rakete", "drohne", "kompass", "karte", "radio", "antenne", "funke",
    "magnet", "feder", "hebel", "rolle", "rad", "achse", "welle", "kette",
    "seil", "knoten", "nadel", "faden", "stoff", "knopf", "leder", "holz",
    "brett", "balken", "latte", "stein", "glas", "kupfer", "zinn", "eisen",
    "stahl", "silber", "gold", "messing", "alu", "papier", "pappe", "karton",
    "tinte", "stift", "kreide", "lineal", "zirkel", "winkel", "waage", "uhr",
    "pendel", "kurbel", "pumpe", "ventil", "schlauch", "tank", "kessel", "ofen",
    "flamme", "lunte", "docht", "kerze", "laterne", "fackel", "spiegel", "linse",
    "prisma", "kamera", "bild", "rahmen", "leiter", "tisch", "stuhl", "regal",
    "kiste", "korb", "eimer", "becher", "tasse", "kanne", "flasche", "dose",
    "deckel", "boden", "wand", "dach", "turm", "tunnel", "hafen", "schiff",
    "boot", "segel", "anker", "insel", "strand", "meer", "fluss", "berg",
    "wald", "baum", "blatt", "ast", "wurzel", "blume", "rose", "tulpe",
    "kaktus", "moos", "pilz", "apfel", "birne", "kirsche", "pflaume", "zitrone",
    "banane", "melone", "tomate", "gurke", "karotte", "kartoffel", "zwiebel", "brot",
    "kuchen", "keks", "waffel", "honig", "zucker", "salz", "pfeffer", "tee",
    "kaffee", "kakao", "milch", "suppe", "nudel", "pizza", "wolke", "regen",
    "schnee", "nebel", "sturm", "blitz", "donner", "sonne", "mond", "stern",
    "komet", "planet", "orbit", "fuchs", "dachs", "hase", "igel", "biber",
    "otter", "eule", "rabe", "adler", "falke", "spatz", "amsel", "taube",
    "ente", "gans", "schwan", "storch", "frosch", "molch", "fisch", "forelle",
    "hecht", "krabbe", "hummer", "qualle", "delfin", "wal", "robbe", "pinguin",
    "wolf", "luchs", "tiger", "panther", "zebra", "giraffe", "kamel", "lama",
    "esel", "pferd", "pony", "ziege", "schaf", "lamm", "kalb", "katze",
    "hund", "maus", "ratte", "hamster", "biene", "hummel", "ameise", "grille",
    "spinne", "schnecke", "raupe", "falter", "libelle", "drache", "riese", "zwerg",
    "ritter", "burg", "krone", "schwert", "schild", "helm", "pfeil", "bogen",
    "trommel", "geige", "harfe", "gitarre", "orgel", "klavier", "glocke", "pfeife",
] as const

// The word part stored in the database (the id is the row's own id).
export function generateWordCode(pick: (n: number) => number = randomInt): string {
    return `${CODE_WORDS[pick(CODE_WORDS.length)]}-${CODE_WORDS[pick(CODE_WORDS.length)]}`
}

export interface EnteredCode {
    id: number
    // As typed, for old codes, which are case-sensitive.
    raw: string
    // Lower case, single dashes, for word codes.
    normalized: string
}

// Splits "<code>-<id>" as typed. Tolerant for word codes: case, spaces and
// underscores don't matter, and O / I / L are read as 0 / 1 / 1 in the id.
export function parseEnteredCode(input: string): EnteredCode | null {
    const trimmed = input.trim()
    const match = /^(.*\S)[\s_-]+([0-9oOiIlL]+)$/.exec(trimmed)
    if (!match) return null
    const digits = match[2].replace(/[oO]/g, '0').replace(/[iIlL]/g, '1')
    const id = Number.parseInt(digits, 10)
    if (!Number.isSafeInteger(id) || id <= 0) return null
    return {
        id,
        raw: match[1],
        normalized: match[1].toLowerCase().split(/[\s_-]+/).filter(Boolean).join('-'),
    }
}

const isWordCode = (stored: string) => /^[a-z]+-[a-z]+$/.test(stored)

// Word codes compare tolerantly; codes from before 2026-12 compare exactly, as they always did.
export function codeMatches(stored: string, entered: EnteredCode): boolean {
    return isWordCode(stored) ? stored === entered.normalized : stored === entered.raw
}

// Remembers failed redemptions per person, in memory only (forgotten on restart).
export class AttemptLimiter {
    private failures = new Map<string, number[]>()

    constructor(
        private readonly maxFailures: number = 5,
        private readonly windowMs: number = 60 * 60 * 1000,
    ) {}

    isBlocked(userId: string, now: Date): boolean {
        return this.recent(userId, now).length >= this.maxFailures
    }

    recordFailure(userId: string, now: Date): void {
        this.failures.set(userId, [...this.recent(userId, now), now.valueOf()])
    }

    private recent(userId: string, now: Date): number[] {
        const since = now.valueOf() - this.windowMs
        const recent = (this.failures.get(userId) ?? []).filter(t => t > since)
        if (recent.length === 0) this.failures.delete(userId)
        else this.failures.set(userId, recent)
        return recent
    }
}
