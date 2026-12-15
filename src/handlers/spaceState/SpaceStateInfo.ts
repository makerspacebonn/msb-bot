import { Events, TextChannel } from "discord.js";
import { z } from "zod";
import { defineEventHandler } from "../../DiscordHandler/define";
import { registerConfigSlice } from "../../Services/registry";
import { SpaceStateAnnouncer } from "../../Services/spaceStateAnnouncer";

const configSlice = registerConfigSlice({
  spaceStateInfo: z.object({
    channelId: z.string(),
    guildId: z.string(),
    mqttTopic: z.string(),
  }),
});

declare module "../../Services/registry" {
  interface Config extends z.infer<typeof configSlice> {}
}

// ClientReady can fire more than once across reconnects; subscribe only once.
let subscribed = false;

export default defineEventHandler({
  name: "spacestate handler",
  eventType: Events.ClientReady,
  needs: ["client", "logger", "config", "mqtt"],
  execute([], { client, logger, config, mqtt }) {
    if (subscribed) return;

    const channelId = config.spaceStateInfo.channelId;
    const channel = client.channels.cache.get(channelId);
    if (!channel || !(channel instanceof TextChannel)) {
      logger.error("channel not found: %s", String(channel));
      return;
    }

    const announcer = new SpaceStateAnnouncer(
      (content) => channel.send({ content }),
      logger.child({}, { msgPrefix: "[SpaceStateAnnouncer] " }),
    );
    mqtt.subscribe(config.spaceStateInfo.mqttTopic, (payload) => announcer.handle(payload));
    subscribed = true;
  },
});
