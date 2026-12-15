import type { BaseLogger } from "pino";
import { z } from "zod";

// As published by the status service (msb-infocenter, topic msb/state).
const stateMessage = z.object({
    open: z.boolean(),
    openUntil: z.string().optional(), // "22:00"
    lastchange: z.number().optional(), // unix seconds
    message: z.string().optional(),
})
type State = z.infer<typeof stateMessage>

// A message that isn't valid JSON or doesn't look like a state, or null.
export function parseStateMessage(payload: string): State | null {
    try {
        const parsed = stateMessage.safeParse(JSON.parse(payload))
        return parsed.success ? parsed.data : null
    } catch {
        return null
    }
}

type Send = (content: string) => Promise<unknown>

// Turns space-state messages from MQTT into channel posts. The first message
// after start only sets the baseline; repeats of the same state are ignored.
export class SpaceStateAnnouncer {
    private lastState: State | undefined
    private stateChanges: State[] = []

    constructor(
        private readonly send: Send,
        private readonly logger: BaseLogger,
        private readonly now: () => number = Date.now,
    ) {}

    async handle(payload: string): Promise<void> {
        this.logger.debug(`space state message ${payload}`)
        const state = parseStateMessage(payload)
        if (!state) {
            // Ignored, so the next valid message is compared with the last valid one (S2.2).
            this.logger.warn(`ignored a space state message that is not a valid state: ${payload.slice(0, 200)}`)
            return
        }
        if (this.lastState === undefined) {
            this.lastState = state
            return
        }
        if (this.lastState.open === state.open && this.lastState.openUntil === state.openUntil) return

        this.stateChanges.push(state)
        this.lastState = state
        const stateText = state.open ? "geöffnet." : "geschlossen."
        if (state.open && state.openUntil) {
            await this.send("Der Makerspace ist bis " + state.openUntil + " " + stateText)
        } else {
            await this.send("Der Makerspace ist nun " + stateText)
        }
        this.checkChangeAbuse()
    }

    // More than 4 changes within an hour earn a telling-off.
    private checkChangeAbuse() {
        if (this.stateChanges.length <= 4) return
        const anHourAgo = this.now() / 1000 - 3600
        this.stateChanges = this.stateChanges.filter(state => (state.lastchange ?? 0) > anHourAgo)
        if (this.stateChanges.length > 4) {
            void this.send("Hör auf dauernd den Knopf zu drücken!")
        }
    }
}
