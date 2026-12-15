// Runs against a real Mosquitto broker: `bun run test:db` starts it and sets
// TEST_MQTT_URL. Plain `bun test` skips this file.
// @ts-ignore
import { describe, expect, test } from "bun:test";
import mqtt from "mqtt";
import pino from "pino";
import { MqttService } from "../../src/Services/mqttService";
import { SpaceStateAnnouncer } from "../../src/Services/spaceStateAnnouncer";

const brokerUrl = process.env.TEST_MQTT_URL;
const logger = pino({ level: "silent" });

describe.skipIf(!brokerUrl)("MqttService against a real broker", () => {
    test("receives what is published on its topic, and shuts down", async () => {
        const topic = `msb-bot-test/${Date.now()}`;
        const service = new MqttService({ url: brokerUrl! }, logger);
        const received = new Promise<string>(resolve => service.subscribe(topic, resolve));

        const publisher = await mqtt.connectAsync(brokerUrl!);
        // Publish until the service's subscription is active (it connects lazily).
        const timer = setInterval(() => publisher.publish(topic, '{"open":true}'), 100);
        try {
            expect(await received).toBe('{"open":true}');
        } finally {
            clearInterval(timer);
            await publisher.endAsync();
        }
        await service.shutdown();
    });

    test("a broken state message on the broker is skipped, the next change is announced (S2.2)", async () => {
        const topic = `msb-bot-test/state-${Date.now()}`;
        const service = new MqttService({ url: brokerUrl! }, logger);
        const posts: string[] = [];
        let announced: () => void;
        const firstPost = new Promise<void>(resolve => (announced = resolve));
        const announcer = new SpaceStateAnnouncer(async content => { posts.push(content); announced(); }, logger);
        const seen: string[] = [];
        service.subscribe(topic, async payload => { seen.push(payload); await announcer.handle(payload); });

        const publisher = await mqtt.connectAsync(brokerUrl!);
        try {
            // Wait until the service receives messages at all, then send the sequence.
            const ping = setInterval(() => publisher.publish(topic, '{"open":false}'), 100);
            while (seen.length === 0) await new Promise(resolve => setTimeout(resolve, 20));
            clearInterval(ping);
            await publisher.publishAsync(topic, "kaputt{");
            await publisher.publishAsync(topic, '{"open":true,"openUntil":"22:00"}');
            await firstPost;
        } finally {
            await publisher.endAsync();
            await service.shutdown();
        }
        expect(seen).toContain("kaputt{");
        expect(posts).toEqual(["Der Makerspace ist bis 22:00 geöffnet."]);
    });
});
