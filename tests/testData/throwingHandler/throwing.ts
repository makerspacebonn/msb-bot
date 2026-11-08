// Test fixture: event handlers that fail, synchronously and asynchronously.
import { Events } from "discord.js";

export class SyncThrowingHandler {
  eventType = Events.ClientReady;
  static calls = 0;
  getName(): string {
    return "sync-throwing-handler";
  }
  execute() {
    SyncThrowingHandler.calls++;
    throw new Error("sync boom");
  }
}

export class AsyncThrowingHandler {
  eventType = Events.ClientReady;
  static calls = 0;
  getName(): string {
    return "async-throwing-handler";
  }
  async execute() {
    AsyncThrowingHandler.calls++;
    throw new Error("async boom");
  }
}
