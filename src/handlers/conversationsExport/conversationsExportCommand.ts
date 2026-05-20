import {
  ApplicationCommandData,
  ChannelType,
  ChatInputCommandInteraction,
  DiscordAPIError,
  GuildBasedChannel,
  GuildMemberRoleManager,
  InteractionContextType,
  MessageFlags,
  PermissionsBitField,
  SlashCommandBuilder,
  SnowflakeUtil,
  TextChannel,
  ThreadChannel,
} from "discord.js";
import JSZip from "jszip";
import { z } from "zod";
import { defineCommandHandler } from "../../DiscordHandler/define";
import { registerConfigSlice } from "../../Services/registry";
import {
  MessageExporter,
  type MessageRecord,
} from "./messageExporter";

const configSlice = registerConfigSlice({
  conversationsExport: z.object({
    allowedUserIds: z.array(z.string()).default([]),
    allowedRoleId: z.string().optional(),
  }),
});

declare module "../../Services/registry" {
  interface Config extends z.infer<typeof configSlice> {}
}

const READABLE_TEXT_TYPES: ReadonlyArray<ChannelType> = [
  ChannelType.GuildText,
  ChannelType.GuildAnnouncement,
  ChannelType.PublicThread,
  ChannelType.PrivateThread,
  ChannelType.AnnouncementThread,
];

const DISCORD_ATTACHMENT_LIMIT_BYTES = 24 * 1024 * 1024;

type FetchableChannel = TextChannel | ThreadChannel;

export default defineCommandHandler({
  name: "export-conversations",
  command: new SlashCommandBuilder()
    .setName("export-conversations")
    .setDescription("Download all conversations from the last N days.")
    .setDescriptionLocalizations({
      de: "Lade alle Unterhaltungen der letzten N Tage herunter.",
    })
    .setContexts([InteractionContextType.Guild])
    .addIntegerOption((o) =>
      o
        .setName("days")
        .setDescription("Number of days back (1–30)")
        .setMinValue(1)
        .setMaxValue(30)
        .setRequired(true),
    )
    .toJSON() as ApplicationCommandData,
  needs: ["config", "logger"],
  async execute(interaction, { config, logger }) {
    if (!interaction.inGuild() || !interaction.guild) {
      await interaction.reply({
        content: "Dieser Befehl funktioniert nur in einer Guild.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (!isAllowed(interaction, config.conversationsExport)) {
      await interaction.reply({
        content: "Du darfst das nicht.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const days = interaction.options.getInteger("days", true);
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const now = Date.now();
    const afterTs = now - days * 86_400_000;
    const afterSnowflake = SnowflakeUtil.generate({
      timestamp: afterTs,
    }).toString();

    const guild = interaction.guild;
    const botMember = guild.members.me;
    if (!botMember) {
      await interaction.editReply({
        content: "Konnte den Bot-Mitgliedseintrag nicht lesen.",
      });
      return;
    }

    const channels: FetchableChannel[] = [];
    for (const channel of guild.channels.cache.values()) {
      if (!isFetchable(channel, botMember)) continue;
      channels.push(channel as FetchableChannel);
    }

    const records: MessageRecord[] = [];
    let skipped = 0;

    for (const channel of channels) {
      try {
        const fetched = await fetchSince(channel, afterSnowflake, afterTs);
        records.push(...fetched);
      } catch (err) {
        skipped++;
        if (err instanceof DiscordAPIError) {
          logger.warn(
            { channel: channel.name, code: err.code },
            "skipping channel during export",
          );
        } else {
          logger.error({ channel: channel.name, err }, "export fetch error");
        }
      }
    }

    records.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const zip = new JSZip();
    zip.file("conversations.json", MessageExporter.toJson(records));
    zip.file("conversations.md", MessageExporter.toMarkdown(records));
    const buffer = await zip.generateAsync({ type: "nodebuffer" });

    const fromIso = new Date(afterTs).toISOString().slice(0, 10);
    const toIso = new Date(now).toISOString().slice(0, 10);
    const zipName = `conversations-${fromIso}_to_${toIso}.zip`;

    if (buffer.byteLength > DISCORD_ATTACHMENT_LIMIT_BYTES) {
      await interaction.editReply({
        content:
          `Export zu groß (${formatBytes(buffer.byteLength)}). ` +
          `Bitte einen kleineren Zeitraum wählen. ` +
          `${records.length} Nachrichten aus ${channels.length - skipped} Kanälen wären enthalten.`,
      });
      return;
    }

    const summary =
      `${records.length} Nachrichten aus ${channels.length - skipped} Kanälen ` +
      `(${days} Tage)${skipped > 0 ? `, ${skipped} Kanal/Kanäle übersprungen` : ""}.`;

    await interaction.editReply({
      content: summary,
      files: [{ attachment: buffer, name: zipName }],
    });
  },
});

function isAllowed(
  interaction: ChatInputCommandInteraction,
  cfg: { allowedUserIds: string[]; allowedRoleId?: string },
): boolean {
  if (cfg.allowedUserIds.includes(interaction.user.id)) return true;
  if (
    cfg.allowedRoleId &&
    interaction.member?.roles instanceof GuildMemberRoleManager &&
    interaction.member.roles.cache.has(cfg.allowedRoleId)
  ) {
    return true;
  }
  return false;
}

function isFetchable(
  channel: GuildBasedChannel,
  botMember: { id: string },
): channel is FetchableChannel {
  if (!READABLE_TEXT_TYPES.includes(channel.type)) return false;
  const c = channel as TextChannel | ThreadChannel;
  if (typeof (c as TextChannel).viewable === "boolean" && !(c as TextChannel).viewable) {
    return false;
  }
  const perms = c.permissionsFor(botMember.id);
  if (!perms) return false;
  return (
    perms.has(PermissionsBitField.Flags.ViewChannel) &&
    perms.has(PermissionsBitField.Flags.ReadMessageHistory)
  );
}

async function fetchSince(
  channel: FetchableChannel,
  afterSnowflake: string,
  afterTs: number,
): Promise<MessageRecord[]> {
  const out: MessageRecord[] = [];
  let cursor = afterSnowflake;

  while (true) {
    const batch = await channel.messages.fetch({ limit: 100, after: cursor });
    if (batch.size === 0) break;

    const sorted = [...batch.values()].sort(
      (a, b) => a.createdTimestamp - b.createdTimestamp,
    );

    for (const m of sorted) {
      if (m.createdTimestamp < afterTs) continue;
      out.push({
        id: m.id,
        channelId: channel.id,
        channelName: channel.name,
        threadId: channel.isThread() ? channel.id : undefined,
        authorId: m.author.id,
        authorTag: m.author.tag,
        createdAt: new Date(m.createdTimestamp).toISOString(),
        editedAt: m.editedTimestamp
          ? new Date(m.editedTimestamp).toISOString()
          : undefined,
        content: m.content,
        attachments: [...m.attachments.values()].map((a) => ({
          name: a.name,
          url: a.url,
          size: a.size,
          contentType: a.contentType,
        })),
        embeds: m.embeds.map((e) => e.toJSON()),
        reactions: [...m.reactions.cache.values()].map((r) => ({
          emoji: r.emoji.toString(),
          count: r.count,
        })),
        replyToMessageId: m.reference?.messageId ?? undefined,
      });
    }

    cursor = sorted[sorted.length - 1].id;
  }

  return out;
}

function formatBytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}
