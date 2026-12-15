import { z } from "zod";

export type ChangeResult =
    | { kind: "changed" }
    | { kind: "rejected", status: number }
    | { kind: "timeout" }
    | { kind: "unreachable" }

// What the status service (msb-infocenter) answers on success: the new state.
const stateResponse = z.object({ state: z.object({ open: z.boolean() }) })

export class SpaceStateService {
    private stateApiUrl: string;
    private apiKey: string;

    constructor(
        private readonly fetchFn: typeof fetch = fetch,
        private readonly timeoutMs = 10_000,
    ) {
        this.stateApiUrl = process.env.MSB_STATE_API_URL || ''
        if (this.stateApiUrl === '') {
            throw new Error('MSB_STATE_API_URL is not set')
        }
        this.apiKey = process.env.MSB_STATE_API_KEY || ''
        if (this.apiKey === '') {
            throw new Error('MSB_STATE_API_KEY is not set')
        }
    }

    // Changed only when the service confirms the requested state (S2.1). It
    // answers some refusals with 200 and a text, so the status code isn't enough.
    async changeState(state: 'open' | 'close', until: string | null): Promise<ChangeResult> {
        let requestUrl = this.stateApiUrl + state
        if (state == 'open' && until && until.match(/[012]?\d{1}:\d{2}/)) {
            requestUrl += `Until/${until}`
        }

        let response: Response
        try {
            response = await this.fetchFn(requestUrl, {
                headers: { 'msb-key': this.apiKey },
                signal: AbortSignal.timeout(this.timeoutMs),
            })
        } catch (err) {
            const name = (err as Error)?.name
            return name === 'TimeoutError' || name === 'AbortError' ? { kind: 'timeout' } : { kind: 'unreachable' }
        }

        const body = stateResponse.safeParse(await response.json().catch(() => null))
        if (response.ok && body.success && body.data.state.open === (state === 'open')) {
            return { kind: 'changed' }
        }
        return { kind: 'rejected', status: response.status }
    }

    // The reply the key holder sees for a result.
    static replyText(result: ChangeResult, state: string, until: string | null): string {
        switch (result.kind) {
            case 'changed':
                return `Space state changed to ${state}${until ? ` until ${until}` : ''}.`
            case 'rejected':
                return 'Der Status wurde nicht geändert: Der Status-Dienst hat die Änderung abgelehnt.'
            case 'timeout':
                return 'Der Status-Dienst hat nicht innerhalb von 10 Sekunden geantwortet. Bitte prüf den Status und versuch es noch einmal.'
            case 'unreachable':
                return 'Der Status wurde nicht geändert: Der Status-Dienst ist gerade nicht erreichbar.'
            default:
                return result satisfies never
        }
    }
}
