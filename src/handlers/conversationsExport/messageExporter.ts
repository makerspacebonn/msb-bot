export interface AttachmentRecord {
  name: string;
  url: string;
  size: number;
  contentType: string | null;
}

export interface ReactionRecord {
  emoji: string;
  count: number;
}

export interface MessageRecord {
  id: string;
  channelId: string;
  channelName: string;
  threadId?: string;
  authorId: string;
  authorTag: string;
  createdAt: string;
  editedAt?: string;
  content: string;
  attachments: AttachmentRecord[];
  embeds: unknown[];
  reactions: ReactionRecord[];
  replyToMessageId?: string;
}

export interface ChannelGroup {
  channelId: string;
  channelName: string;
  isThread: boolean;
  messageCount: number;
  messages: ChannelGroupMessage[];
}

export interface ChannelGroupMessage {
  id: string;
  authorId: string;
  authorTag: string;
  createdAt: string;
  editedAt?: string;
  content: string;
  attachments: AttachmentRecord[];
  embeds: unknown[];
  reactions: ReactionRecord[];
  replyToMessageId?: string;
}

export interface ExportDocument {
  exportedAt: string;
  channelCount: number;
  messageCount: number;
  channels: ChannelGroup[];
}

export class MessageExporter {
  static toDocument(records: MessageRecord[]): ExportDocument {
    const byChannel = new Map<string, ChannelGroup>();

    for (const r of records) {
      let group = byChannel.get(r.channelId);
      if (!group) {
        group = {
          channelId: r.channelId,
          channelName: r.channelName,
          isThread: r.threadId !== undefined,
          messageCount: 0,
          messages: [],
        };
        byChannel.set(r.channelId, group);
      }
      group.messages.push({
        id: r.id,
        authorId: r.authorId,
        authorTag: r.authorTag,
        createdAt: r.createdAt,
        editedAt: r.editedAt,
        content: r.content,
        attachments: r.attachments,
        embeds: r.embeds,
        reactions: r.reactions,
        replyToMessageId: r.replyToMessageId,
      });
    }

    const channels = [...byChannel.values()]
      .map((g) => ({
        ...g,
        messages: g.messages
          .slice()
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
        messageCount: g.messages.length,
      }))
      .sort((a, b) => a.channelName.localeCompare(b.channelName));

    return {
      exportedAt: new Date().toISOString(),
      channelCount: channels.length,
      messageCount: records.length,
      channels,
    };
  }

  static toJson(records: MessageRecord[]): string {
    return JSON.stringify(MessageExporter.toDocument(records), null, 2);
  }

  static toMarkdown(records: MessageRecord[]): string {
    if (records.length === 0) {
      return "_No messages in the selected timeframe._\n";
    }

    const byChannel = new Map<string, MessageRecord[]>();
    for (const r of records) {
      const list = byChannel.get(r.channelName) ?? [];
      list.push(r);
      byChannel.set(r.channelName, list);
    }

    const channelNames = [...byChannel.keys()].sort((a, b) => a.localeCompare(b));
    const sections: string[] = [];

    for (const channelName of channelNames) {
      const messages = byChannel.get(channelName)!.slice().sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt),
      );
      const lines: string[] = [`## #${channelName}`, ""];
      for (const m of messages) {
        const ts = formatTimestamp(m.createdAt);
        const content = m.content.length > 0 ? m.content : "_(no text content)_";
        lines.push(`**[${ts}] @${m.authorTag}**: ${content}`);
        for (const att of m.attachments) {
          lines.push(`  ↳ attachment: ${att.name} (${att.url})`);
        }
        if (m.reactions.length > 0) {
          const r = m.reactions
            .map((x) => `${x.emoji}×${x.count}`)
            .join(" ");
          lines.push(`  ↳ reactions: ${r}`);
        }
      }
      lines.push("");
      sections.push(lines.join("\n"));
    }

    return sections.join("\n");
  }
}

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ` +
    `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
  );
}
