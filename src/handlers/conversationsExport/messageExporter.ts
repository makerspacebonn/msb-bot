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
  channelType: string;
  parentChannelId?: string;
  parentChannelName?: string;
  parentChannelType?: string;
  parentMessageId?: string;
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
  thread?: ChannelGroup;
}

export interface ChannelGroup {
  channelId: string;
  channelName: string;
  channelType: string;
  isThread: boolean;
  originMessageId?: string;
  messageCount: number;
  messages: ChannelGroupMessage[];
  threads: ChannelGroup[];
}

export interface ExportDocument {
  exportedAt: string;
  channelCount: number;
  threadCount: number;
  messageCount: number;
  channels: ChannelGroup[];
}

export class MessageExporter {
  static toDocument(records: MessageRecord[]): ExportDocument {
    const topLevel = new Map<string, ChannelGroup>();

    const ensureTop = (
      id: string,
      name: string,
      type: string,
    ): ChannelGroup => {
      let g = topLevel.get(id);
      if (!g) {
        g = {
          channelId: id,
          channelName: name,
          channelType: type,
          isThread: false,
          messageCount: 0,
          messages: [],
          threads: [],
        };
        topLevel.set(id, g);
      }
      return g;
    };

    const ensureThread = (
      parent: ChannelGroup,
      id: string,
      name: string,
      type: string,
      originMessageId: string | undefined,
    ): ChannelGroup => {
      let t = parent.threads.find((x) => x.channelId === id);
      if (!t) {
        t = {
          channelId: id,
          channelName: name,
          channelType: type,
          isThread: true,
          originMessageId,
          messageCount: 0,
          messages: [],
          threads: [],
        };
        parent.threads.push(t);
      } else if (!t.originMessageId && originMessageId) {
        t.originMessageId = originMessageId;
      }
      return t;
    };

    for (const r of records) {
      const msg: ChannelGroupMessage = {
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
      };

      if (r.parentChannelId) {
        const parent = ensureTop(
          r.parentChannelId,
          r.parentChannelName ?? r.parentChannelId,
          r.parentChannelType ?? "unknown",
        );
        const thread = ensureThread(
          parent,
          r.channelId,
          r.channelName,
          r.channelType,
          r.parentMessageId,
        );
        thread.messages.push(msg);
      } else {
        const group = ensureTop(r.channelId, r.channelName, r.channelType);
        group.messages.push(msg);
      }
    }

    const finalize = (g: ChannelGroup): void => {
      g.messages.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      g.messageCount = g.messages.length;
      g.threads.sort((a, b) => a.channelName.localeCompare(b.channelName));
      g.threads.forEach(finalize);
    };

    const channels = [...topLevel.values()].sort((a, b) =>
      a.channelName.localeCompare(b.channelName),
    );
    channels.forEach(finalize);

    for (const channel of channels) {
      const remaining: ChannelGroup[] = [];
      for (const thread of channel.threads) {
        if (thread.originMessageId) {
          const origin = channel.messages.find(
            (m) => m.id === thread.originMessageId,
          );
          if (origin) {
            origin.thread = thread;
            continue;
          }
        }
        remaining.push(thread);
      }
      channel.threads = remaining;
    }

    const threadCount = channels.reduce(
      (sum, c) =>
        sum +
        c.threads.length +
        c.messages.reduce((s, m) => s + (m.thread ? 1 : 0), 0),
      0,
    );

    return {
      exportedAt: new Date().toISOString(),
      channelCount: channels.length,
      threadCount,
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

    const doc = MessageExporter.toDocument(records);
    const sections: string[] = [];

    for (const channel of doc.channels) {
      const lines: string[] = [`## #${channel.channelName}`, ""];
      renderMessages(lines, channel.messages, "");
      for (const thread of channel.threads) {
        lines.push("", `### ↳ ${thread.channelName} _(forum post / orphan thread)_`, "");
        renderMessages(lines, thread.messages, "");
      }
      lines.push("");
      sections.push(lines.join("\n"));
    }

    return sections.join("\n");
  }
}

function renderMessages(
  lines: string[],
  messages: ChannelGroupMessage[],
  indent: string,
): void {
  for (const m of messages) {
    const ts = formatTimestamp(m.createdAt);
    const content = m.content.length > 0 ? m.content : "_(no text content)_";
    lines.push(`${indent}**[${ts}] @${m.authorTag}**: ${content}`);
    for (const att of m.attachments) {
      lines.push(`${indent}  ↳ attachment: ${att.name} (${att.url})`);
    }
    if (m.reactions.length > 0) {
      const r = m.reactions.map((x) => `${x.emoji}×${x.count}`).join(" ");
      lines.push(`${indent}  ↳ reactions: ${r}`);
    }
    if (m.thread) {
      lines.push(`${indent}  ↳ thread: ${m.thread.channelName}`);
      renderMessages(lines, m.thread.messages, `${indent}    `);
    }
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
