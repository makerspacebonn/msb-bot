import mqtt, { IClientOptions, MqttClient } from "mqtt";
import type { BaseLogger } from "pino";
import type { Shutdownable } from "./shutdown";

declare module "./registry" {
    interface Services {
        mqtt: MqttService
    }
}

export interface MqttSettings {
    url: string
    username?: string
    password?: string
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"])

// Reads the MQTT settings from the environment (S2.3). Returns every problem at
// once: no URL, an unknown scheme, or a password that would cross the network
// unencrypted. Plain mqtt:// stays allowed for a broker on this machine.
export function mqttSettingsFromEnv(env: Record<string, string | undefined>): { settings: MqttSettings } | { problems: string[] } {
    const raw = env.MQTT_URL?.trim()
    if (!raw) return { problems: ["MQTT_URL is not set (e.g. mqtts://status.makerspacebonn.de:8883)"] }
    let url: URL
    try {
        url = new URL(raw)
    } catch {
        return { problems: ["MQTT_URL is not a valid URL"] }
    }
    const problems: string[] = []
    const scheme = url.protocol.replace(/:$/, "")
    const encrypted = scheme === "mqtts" || scheme === "wss"
    if (!["mqtt", "mqtts", "ws", "wss"].includes(scheme)) {
        problems.push(`MQTT_URL has the scheme ${scheme}; use mqtts:// (or mqtt:// for a local broker)`)
    }
    const hasCredentials = !!(env.MQTT_USER || env.MQTT_PASSWORD || url.username || url.password)
    if (hasCredentials && !encrypted && !LOOPBACK.has(url.hostname)) {
        problems.push(`MQTT_URL would send the MQTT password unencrypted to ${url.hostname}; use mqtts://`)
    }
    if (problems.length > 0) return { problems }
    return { settings: { url: raw, username: env.MQTT_USER, password: env.MQTT_PASSWORD } }
}

export type MessageHandler = (payload: string) => void | Promise<void>
type Connect = (url: string, options: IClientOptions) => MqttClient

// The bot's one MQTT connection (S2.4). Connects on the first subscribe, so a
// bot without MQTT subscribers never opens one. Handlers only see payloads.
export class MqttService implements Shutdownable {
    private client: MqttClient | undefined
    private handlers = new Map<string, MessageHandler[]>()

    constructor(
        private readonly settings: MqttSettings,
        private readonly logger: BaseLogger,
        private readonly connect: Connect = mqtt.connect,
    ) {}

    subscribe(topic: string, handler: MessageHandler): void {
        const client = this.client ?? this.open()
        const known = this.handlers.get(topic)
        if (known) {
            known.push(handler)
            return
        }
        this.handlers.set(topic, [handler])
        // mqtt.js keeps the subscription across reconnects.
        client.subscribe(topic, err => {
            if (err) this.logger.error({ err }, `could not subscribe to ${topic}`)
            else this.logger.info(`subscribed to ${topic}`)
        })
    }

    async shutdown(): Promise<void> {
        await this.client?.endAsync()
    }

    private open(): MqttClient {
        this.logger.info(`connecting to MQTT at ${new URL(this.settings.url).host}`)
        const client = this.connect(this.settings.url, {
            username: this.settings.username,
            password: this.settings.password,
        })
        client.on("connect", () => this.logger.info("connected to MQTT"))
        client.on("reconnect", () => this.logger.info("reconnecting to MQTT"))
        client.on("close", () => this.logger.warn("MQTT connection closed"))
        client.on("error", err => this.logger.error({ err }, "MQTT error"))
        client.on("message", (topic, payload) => this.deliver(topic, payload.toString()))
        this.client = client
        return client
    }

    // A handler that throws affects neither the other handlers nor the connection.
    private async deliver(topic: string, payload: string): Promise<void> {
        for (const handler of this.handlers.get(topic) ?? []) {
            try {
                await handler(payload)
            } catch (err) {
                this.logger.error({ err, topic }, "MQTT message handler failed")
            }
        }
    }
}
