// Test fixture: an event handler that holds something (like the MQTT client)
// and closes it through `shutdown`.
import { Events } from "discord.js";
import { defineEventHandler } from "../../../src/DiscordHandler/define";

export const closed: string[] = [];

export default defineEventHandler({
  name: "holds-a-connection",
  eventType: Events.ClientReady,
  needs: [],
  shutdown: () => { closed.push("handler holds-a-connection"); },
  execute() {},
});
