import { describe, expect, mock, test } from "bun:test";
import { Client, Events } from "discord.js";
import pino from "pino";
import { DiscordHandler } from "../../src/DiscordHandler/DiscordHandler";
import {
  AsyncThrowingHandler,
  SyncThrowingHandler,
} from "../testData/throwingHandler/throwing";

describe("DiscordHandler - event handler error isolation", () => {
  test("a throwing or rejecting handler is logged, not propagated", async () => {
    const logger = pino({ level: "silent" });
    const errorSpy = mock(() => {});
    logger.error = errorSpy as any;

    const client = new Client({ intents: [] });
    new DiscordHandler({
      handlerPath: __dirname + "/../testData/throwingHandler",
      client,
      logger,
    });

    expect(() => client.emit(Events.ClientReady, client as any)).not.toThrow();
    // let the async handler's rejection settle
    await new Promise((r) => setTimeout(r, 0));

    expect(SyncThrowingHandler.calls).toBe(1);
    expect(AsyncThrowingHandler.calls).toBe(1);
    expect(errorSpy).toHaveBeenCalledTimes(2);
  });
});
