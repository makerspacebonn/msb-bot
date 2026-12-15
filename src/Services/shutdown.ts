import type { BaseLogger } from "pino";

// Anything that holds a connection, timer or job implements this; DiscordHandler
// calls it on every service and handler that does when the bot stops (S5.1).
export interface Shutdownable {
    shutdown(): unknown | Promise<unknown>
}

export function isShutdownable(value: unknown): value is Shutdownable {
    return typeof (value as Partial<Shutdownable> | null)?.shutdown === "function"
}

export interface ShutdownStep {
    name: string
    part: Shutdownable
}

// Shuts the parts down one after another, each with a time limit. A part that
// fails or hangs is logged and skipped. Returns whether every part closed.
export async function shutdownInOrder(steps: ShutdownStep[], logger: BaseLogger, stepTimeoutMs = 2_000): Promise<boolean> {
    let allClosed = true
    for (const { name, part } of steps) {
        try {
            await withTimeout(Promise.resolve().then(() => part.shutdown()), stepTimeoutMs)
            logger.debug(`closed ${name}`)
        } catch (err) {
            allClosed = false
            logger.error({ err }, `could not close ${name}`)
        }
    }
    return allClosed
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout>
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms)
    })
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

// Runs the bot's shutdown once, whatever triggered it, and exits.
// `docker stop` sends SIGTERM and kills after 10 s, so the deadline stays below that.
export class ProcessShutdown {
    private running: Promise<void> | undefined

    constructor(
        private readonly logger: BaseLogger,
        private readonly stopAll: () => Promise<boolean>,
        private readonly exit: (code: number) => void = code => process.exit(code),
        private readonly deadlineMs = 8_000,
    ) {}

    // Safe to call more than once: later calls wait for the first run.
    run(reason: string, exitCode = 0): Promise<void> {
        this.running ??= this.stop(reason, exitCode)
        return this.running
    }

    private async stop(reason: string, exitCode: number): Promise<void> {
        this.logger.info(`shutting down (${reason})`)
        const deadline = setTimeout(() => {
            this.logger.error(`shutdown took longer than ${this.deadlineMs} ms, exiting anyway`)
            this.exit(1)
        }, this.deadlineMs)
        deadline.unref?.()

        const allClosed = await this.stopAll()
        clearTimeout(deadline)
        this.logger.info(allClosed ? "clean shutdown" : "shutdown finished with errors")
        this.exit(!allClosed && exitCode === 0 ? 1 : exitCode)
    }
}

interface ProcessEvents {
    on(event: string, listener: (...args: any[]) => void): unknown
}

// SIGTERM (docker stop) and SIGINT (Ctrl+C) shut down cleanly; errors nobody
// caught are logged instead of vanishing.
export function installProcessHandlers(proc: ProcessEvents, shutdown: ProcessShutdown, logger: BaseLogger): void {
    proc.on("SIGTERM", () => { void shutdown.run("SIGTERM") })
    proc.on("SIGINT", () => { void shutdown.run("SIGINT") })
    proc.on("unhandledRejection", (reason: unknown) => {
        logger.error({ err: reason }, "unhandled promise rejection")
    })
    proc.on("uncaughtException", (err: unknown) => {
        logger.fatal({ err }, "uncaught exception")
        void shutdown.run("uncaught exception", 1)
    })
}
