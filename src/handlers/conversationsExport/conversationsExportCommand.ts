import {
  ApplicationCommandData,
  ChannelType,
  ChatInputCommandInteraction,
  DiscordAPIError,
  ForumChannel,
  GuildBasedChannel,
  GuildMemberRoleManager,
  InteractionContextType,
  MediaChannel,
  MessageFlags,
  PermissionsBitField,
  Role,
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
    visibleToRoleIds: z.array(z.string()).default([]),
  }),
});

declare module "../../Services/registry" {
  interface Config extends z.infer<typeof configSlice> {}
}

const PARENT_TEXT_TYPES: ReadonlyArray<ChannelType> = [
  ChannelType.GuildText,
  ChannelType.GuildAnnouncement,
];

const THREAD_CONTAINER_TYPES: ReadonlyArray<ChannelType> = [
  ChannelType.GuildText,
  ChannelType.GuildAnnouncement,
  ChannelType.GuildForum,
  ChannelType.GuildMedia,
];

const DISCORD_ATTACHMENT_LIMIT_BYTES = 24 * 1024 * 1024;

type TextLikeChannel = TextChannel | ThreadChannel;
type ThreadContainer = TextChannel | ForumChannel | MediaChannel;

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

    const startedAt = Date.now();
    const progress = makeProgress(interaction, logger);
    await progress.force(`⏳ Starte Export der letzten ${days} Tage…`);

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

    const visibilityRoles: Role[] = [];
    const missingRoleIds: string[] = [];
    for (const id of config.conversationsExport.visibleToRoleIds) {
      const role = guild.roles.cache.get(id);
      if (role) visibilityRoles.push(role);
      else missingRoleIds.push(id);
    }
    if (missingRoleIds.length > 0) {
      await interaction.editReply({
        content:
          `Konfiguration fehlerhaft: visibleToRoleIds enthält Rollen, die ` +
          `in der Guild nicht existieren: ${missingRoleIds.join(", ")}`,
      });
      return;
    }

    const parentChannels: GuildBasedChannel[] = [];
    const visibleParentIds = new Set<string>();
    const cachedThreads = new Map<string, ThreadChannel>();
    let hiddenByRole = 0;
    for (const channel of guild.channels.cache.values()) {
      if (channel.isThread()) {
        cachedThreads.set(channel.id, channel as ThreadChannel);
      } else if (
        PARENT_TEXT_TYPES.includes(channel.type) ||
        THREAD_CONTAINER_TYPES.includes(channel.type)
      ) {
        if (!isVisibleToAllRoles(channel, visibilityRoles)) {
          hiddenByRole++;
          continue;
        }
        parentChannels.push(channel);
        visibleParentIds.add(channel.id);
      }
    }

    if (visibilityRoles.length > 0) {
      for (const [id, t] of cachedThreads) {
        if (!t.parentId || !visibleParentIds.has(t.parentId)) {
          cachedThreads.delete(id);
        }
      }
    }

    await progress.force(
      `🔍 ${parentChannels.length} Kanäle gefunden` +
        (hiddenByRole > 0
          ? ` (${hiddenByRole} per Rollensichtbarkeit ausgeschlossen)`
          : "") +
        `. Suche Threads/Forum-Posts…`,
    );

    for (let i = 0; i < parentChannels.length; i++) {
      const parent = parentChannels[i];
      if (!THREAD_CONTAINER_TYPES.includes(parent.type)) continue;
      const container = parent as ThreadContainer;
      try {
        const active = await container.threads.fetchActive();
        for (const t of active.threads.values()) cachedThreads.set(t.id, t);
      } catch (err) {
        logger.warn(
          { channel: parent.name, err },
          "could not fetch active threads",
        );
      }
      try {
        const archived = await container.threads.fetchArchived({ limit: 100 });
        for (const t of archived.threads.values()) cachedThreads.set(t.id, t);
      } catch (err) {
        logger.warn(
          { channel: parent.name, err },
          "could not fetch archived threads",
        );
      }
      await progress.maybe(
        `🔍 Suche Threads… (${i + 1}/${parentChannels.length} Kanäle) — ` +
          `bisher ${cachedThreads.size} Threads gefunden`,
      );
    }

    const records: MessageRecord[] = [];
    let processedChannels = 0;
    let skipped = 0;
    const fetchableParents = parentChannels.filter(
      (p) => PARENT_TEXT_TYPES.includes(p.type) && isFetchable(p, botMember),
    );
    const fetchableThreads = [...cachedThreads.values()].filter((t) =>
      isFetchable(t, botMember),
    );
    const totalToFetch = fetchableParents.length + fetchableThreads.length;

    await progress.force(
      `📥 Lese Nachrichten aus ${fetchableParents.length} Kanälen + ` +
        `${fetchableThreads.length} Threads…`,
    );

    for (const parent of fetchableParents) {
      processedChannels++;
      try {
        const fetched = await fetchSince(
          parent as TextChannel,
          afterSnowflake,
          afterTs,
          undefined,
        );
        records.push(...fetched);
      } catch (err) {
        skipped++;
        logFetchError(logger, parent.name, err);
      }
      await progress.maybe(
        `📥 ${processedChannels}/${totalToFetch} — #${parent.name} ` +
          `(${records.length} Nachrichten bisher)`,
      );
    }

    for (const thread of fetchableThreads) {
      const parent = thread.parent ?? null;
      processedChannels++;
      try {
        const fetched = await fetchSince(thread, afterSnowflake, afterTs, parent);
        records.push(...fetched);
      } catch (err) {
        skipped++;
        logFetchError(logger, thread.name, err);
      }
      await progress.maybe(
        `📥 ${processedChannels}/${totalToFetch} — 🧵 ${thread.name} ` +
          `(${records.length} Nachrichten bisher)`,
      );
    }

    await progress.force(
      `📦 ${records.length} Nachrichten gelesen. Erstelle Zip-Archiv…`,
    );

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
          `${records.length} Nachrichten aus ${processedChannels - skipped} Kanälen wären enthalten.`,
      });
      return;
    }

    const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
    const summary =
      `✅ ${records.length} Nachrichten aus ${processedChannels - skipped} Kanälen/Threads ` +
      `(${days} Tage, ${elapsed}s)${skipped > 0 ? `, ${skipped} übersprungen` : ""}` +
      `${hiddenByRole > 0 ? `, ${hiddenByRole} Kanäle wegen Rollensichtbarkeit ausgeschlossen` : ""}.`;

    await interaction.editReply({
      content: summary,
      files: [{ attachment: buffer, name: zipName }],
    });
  },
});

interface ProgressReporter {
  maybe: (content: string) => Promise<void>;
  force: (content: string) => Promise<void>;
}

function makeProgress(
  interaction: ChatInputCommandInteraction,
  logger: { warn: (...a: unknown[]) => void },
): ProgressReporter {
  let lastEditAt = 0;
  const minIntervalMs = 1500;

  const send = async (content: string): Promise<void> => {
    try {
      await interaction.editReply({ content });
      lastEditAt = Date.now();
    } catch (err) {
      logger.warn({ err }, "progress edit failed");
    }
  };

  return {
    maybe: (content) => {
      if (Date.now() - lastEditAt < minIntervalMs) return Promise.resolve();
      return send(content);
    },
    force: (content) => send(content),
  };
}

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

function isVisibleToAllRoles(
  channel: GuildBasedChannel,
  roles: Role[],
): boolean {
  if (roles.length === 0) return true;
  for (const role of roles) {
    const perms = channel.permissionsFor(role);
    if (!perms || !perms.has(PermissionsBitField.Flags.ViewChannel)) {
      return false;
    }
  }
  return true;
}

function isFetchable(
  channel: GuildBasedChannel | ThreadChannel,
  botMember: { id: string },
): boolean {
  const fetchableTypes: ChannelType[] = [
    ChannelType.GuildText,
    ChannelType.GuildAnnouncement,
    ChannelType.PublicThread,
    ChannelType.PrivateThread,
    ChannelType.AnnouncementThread,
  ];
  if (!fetchableTypes.includes(channel.type)) return false;
  const c = channel as TextLikeChannel;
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

function channelTypeName(t: ChannelType): string {
  switch (t) {
    case ChannelType.GuildText:
      return "text";
    case ChannelType.GuildAnnouncement:
      return "announcement";
    case ChannelType.GuildForum:
      return "forum";
    case ChannelType.GuildMedia:
      return "media";
    case ChannelType.PublicThread:
      return "public_thread";
    case ChannelType.PrivateThread:
      return "private_thread";
    case ChannelType.AnnouncementThread:
      return "announcement_thread";
    default:
      return `type_${t}`;
  }
}

async function fetchSince(
  channel: TextLikeChannel,
  afterSnowflake: string,
  afterTs: number,
  parent: GuildBasedChannel | null | undefined,
): Promise<MessageRecord[]> {
  const out: MessageRecord[] = [];
  let cursor = afterSnowflake;

  const channelType = channelTypeName(channel.type);
  const parentInfo = parent
    ? {
        id: parent.id,
        name: parent.name,
        type: channelTypeName(parent.type),
      }
    : undefined;

  const parentMessageId =
    channel.isThread() &&
    parent &&
    (parent.type === ChannelType.GuildText ||
      parent.type === ChannelType.GuildAnnouncement)
      ? channel.id
      : undefined;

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
        channelType,
        parentChannelId: parentInfo?.id,
        parentChannelName: parentInfo?.name,
        parentChannelType: parentInfo?.type,
        parentMessageId,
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

function logFetchError(
  logger: { warn: (...a: unknown[]) => void; error: (...a: unknown[]) => void },
  name: string,
  err: unknown,
): void {
  if (err instanceof DiscordAPIError) {
    logger.warn({ channel: name, code: err.code }, "skipping during export");
  } else {
    logger.error({ channel: name, err }, "export fetch error");
  }
}

function formatBytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}
