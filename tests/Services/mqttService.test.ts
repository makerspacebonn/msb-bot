// @ts-ignore
import { describe, expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import pino from "pino";
import { MqttService, mqttSettingsFromEnv } from "../../src/Services/mqttService";

const logger = pino({ level: "silent" });

// The parts of an mqtt.js client the service uses.
function fakeBroker() {
    const client = Object.assign(new EventEmitter(), {
        subscriptions: [] as string[],
        ended: false,
        subscribe(topic: string, done: (err?: Error) => void) { this.subscriptions.push(topic); done(); },
        async endAsync() { this.ended = true; },
    });
    const connects: { url: string, options: any }[] = [];
    const connect = (url: string, options: any) => { connects.push({ url, options }); return client as any; };
    const publish = (topic: string, payload: string) => client.emit("message", topic, Buffer.from(payload));
    return { client, connects, connect, publish };
}

const settings = { url: "mqtts://broker.example:8883", username: "bot", password: "secret" };
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

describe("MqttService", () => {
    test("connects only on the first subscribe, once, with the credentials", () => {
        const broker = fakeBroker();
        const service = new MqttService(settings, logger, broker.connect);
        expect(broker.connects).toHaveLength(0);
        service.subscribe("a", () => {});
        service.subscribe("b", () => {});
        expect(broker.connects).toEqual([{ url: settings.url, options: { username: "bot", password: "secret" } }]);
        expect(broker.client.subscriptions).toEqual(["a", "b"]);
    });

    test("delivers payloads as text to the handlers of that topic only", async () => {
        const broker = fakeBroker();
        const service = new MqttService(settings, logger, broker.connect);
        const got: string[] = [];
        service.subscribe("space/state", p => { got.push(`1:${p}`); });
        service.subscribe("space/state", p => { got.push(`2:${p}`); });
        service.subscribe("other", p => { got.push(`other:${p}`); });
        broker.publish("space/state", '{"open":true}');
        await flush();
        expect(got).toEqual(['1:{"open":true}', '2:{"open":true}']);
        expect(broker.client.subscriptions).toEqual(["space/state", "other"]);
    });

    test("a throwing handler doesn't stop the other handlers", async () => {
        const broker = fakeBroker();
        const service = new MqttService(settings, logger, broker.connect);
        const got: string[] = [];
        service.subscribe("t", () => { throw new Error("boom"); });
        service.subscribe("t", p => { got.push(p); });
        broker.publish("t", "x");
        await flush();
        expect(got).toEqual(["x"]);
    });

    test("shutdown ends the connection; without one it does nothing", async () => {
        const unused = fakeBroker();
        await new MqttService(settings, logger, unused.connect).shutdown();
        expect(unused.connects).toHaveLength(0);

        const broker = fakeBroker();
        const service = new MqttService(settings, logger, broker.connect);
        service.subscribe("t", () => {});
        await service.shutdown();
        expect(broker.client.ended).toBe(true);
    });
});

describe("MQTT settings from the environment (S2.3)", () => {
    const cases: [string, Record<string, string | undefined>, string | null][] = [
        ["encrypted with credentials", { MQTT_URL: "mqtts://status.makerspacebonn.de:8883", MQTT_USER: "bot", MQTT_PASSWORD: "pw" }, null],
        ["secure websocket with credentials", { MQTT_URL: "wss://status.makerspacebonn.de/mqtt", MQTT_USER: "bot", MQTT_PASSWORD: "pw" }, null],
        ["plain to localhost with credentials (dev)", { MQTT_URL: "mqtt://localhost", MQTT_USER: "bot", MQTT_PASSWORD: "pw" }, null],
        ["plain without credentials", { MQTT_URL: "mqtt://test.mosquitto.org" }, null],
        ["no URL: no fallback any more", { MQTT_USER: "bot", MQTT_PASSWORD: "pw" }, "MQTT_URL is not set"],
        ["empty URL", { MQTT_URL: "  " }, "MQTT_URL is not set"],
        ["not a URL", { MQTT_URL: "status.makerspacebonn.de" }, "not a valid URL"],
        ["unknown scheme", { MQTT_URL: "http://status.makerspacebonn.de" }, "scheme http"],
        ["password in the clear over the network", { MQTT_URL: "mqtt://status.makerspacebonn.de", MQTT_USER: "bot", MQTT_PASSWORD: "pw" }, "unencrypted to status.makerspacebonn.de"],
        ["password inside a plain URL", { MQTT_URL: "mqtt://bot:pw@status.makerspacebonn.de" }, "unencrypted"],
        ["plain websocket with password", { MQTT_URL: "ws://status.makerspacebonn.de/mqtt", MQTT_PASSWORD: "pw" }, "unencrypted"],
    ];
    for (const [name, env, problem] of cases) {
        test(name, () => {
            const result = mqttSettingsFromEnv(env);
            if (problem === null) {
                expect("settings" in result && result.settings.url).toBe(env.MQTT_URL!);
            } else {
                expect("problems" in result && result.problems.join(" | ")).toContain(problem);
            }
        });
    }

    test("the password never appears in a problem message", () => {
        const result = mqttSettingsFromEnv({ MQTT_URL: "mqtt://broker.example", MQTT_USER: "bot", MQTT_PASSWORD: "hunter2" });
        expect(JSON.stringify(result)).not.toContain("hunter2");
    });
});
