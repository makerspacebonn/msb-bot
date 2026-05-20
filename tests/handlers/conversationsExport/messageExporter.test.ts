import { describe, expect, test } from "bun:test";
import {
  MessageExporter,
  type MessageRecord,
} from "../../../src/handlers/conversationsExport/messageExporter";

function record(over: Partial<MessageRecord> = {}): MessageRecord {
  return {
    id: "1",
    channelId: "c1",
    channelName: "general",
    channelType: "text",
    authorId: "u1",
    authorTag: "alice",
    createdAt: "2026-05-19T14:32:00.000Z",
    content: "hello",
    attachments: [],
    embeds: [],
    reactions: [],
    ...over,
  };
}

describe("MessageExporter.toJson", () => {
  test("produces a hierarchical document grouped by channel", () => {
    const records = [
      record({ id: "1", channelId: "c1", channelName: "general", content: "hi", createdAt: "2026-05-19T14:32:00.000Z" }),
      record({ id: "2", channelId: "c1", channelName: "general", content: "world", createdAt: "2026-05-19T14:33:00.000Z" }),
      record({ id: "3", channelId: "c2", channelName: "random", content: "lone", createdAt: "2026-05-19T10:00:00.000Z" }),
    ];
    const parsed = JSON.parse(MessageExporter.toJson(records));

    expect(parsed.channelCount).toBe(2);
    expect(parsed.messageCount).toBe(3);
    expect(parsed.channels).toHaveLength(2);

    const general = parsed.channels.find((c: any) => c.channelName === "general");
    expect(general.messageCount).toBe(2);
    expect(general.messages.map((m: any) => m.id)).toEqual(["1", "2"]);
    expect(general.threads).toEqual([]);
    expect(general.messages[0]).not.toHaveProperty("channelId");
    expect(general.messages[0]).not.toHaveProperty("channelName");
  });

  test("threads nest under the message they originate from", () => {
    const records: MessageRecord[] = [
      record({
        id: "msg-100",
        channelId: "c1",
        channelName: "general",
        channelType: "text",
        content: "spinning up a thread on this",
        createdAt: "2026-05-19T14:32:00.000Z",
      }),
      record({
        id: "thread-msg-1",
        channelId: "msg-100",
        channelName: "discussion",
        channelType: "public_thread",
        parentChannelId: "c1",
        parentChannelName: "general",
        parentChannelType: "text",
        parentMessageId: "msg-100",
        content: "first reply in thread",
        createdAt: "2026-05-19T14:35:00.000Z",
      }),
      record({
        id: "thread-msg-2",
        channelId: "msg-100",
        channelName: "discussion",
        channelType: "public_thread",
        parentChannelId: "c1",
        parentChannelName: "general",
        parentChannelType: "text",
        parentMessageId: "msg-100",
        content: "second reply",
        createdAt: "2026-05-19T14:36:00.000Z",
      }),
    ];

    const parsed = JSON.parse(MessageExporter.toJson(records));
    const general = parsed.channels.find((c: any) => c.channelName === "general");
    expect(general.threads).toEqual([]);
    expect(general.messages).toHaveLength(1);
    const origin = general.messages[0];
    expect(origin.id).toBe("msg-100");
    expect(origin.thread).toBeDefined();
    expect(origin.thread.channelName).toBe("discussion");
    expect(origin.thread.isThread).toBe(true);
    expect(origin.thread.messages.map((m: any) => m.id)).toEqual([
      "thread-msg-1",
      "thread-msg-2",
    ]);
  });

  test("forum posts stay at channel level (no originating message)", () => {
    const records: MessageRecord[] = [
      record({
        id: "post-msg-1",
        channelId: "post-thread-1",
        channelName: "How to solder",
        channelType: "public_thread",
        parentChannelId: "forum-1",
        parentChannelName: "help-forum",
        parentChannelType: "forum",
        content: "Anyone got a tip?",
        createdAt: "2026-05-19T10:00:00.000Z",
      }),
    ];
    const parsed = JSON.parse(MessageExporter.toJson(records));
    const forum = parsed.channels.find((c: any) => c.channelName === "help-forum");
    expect(forum).toBeDefined();
    expect(forum.channelType).toBe("forum");
    expect(forum.messages).toEqual([]);
    expect(forum.threads).toHaveLength(1);
    expect(forum.threads[0].channelName).toBe("How to solder");
    expect(forum.threads[0].channelType).toBe("public_thread");
  });

  test("orphan thread (starter outside window) stays at channel level", () => {
    const records: MessageRecord[] = [
      record({
        id: "thread-msg-only",
        channelId: "orphan-thread",
        channelName: "old-discussion",
        channelType: "public_thread",
        parentChannelId: "c1",
        parentChannelName: "general",
        parentChannelType: "text",
        parentMessageId: "msg-from-last-year",
        content: "still chatting",
        createdAt: "2026-05-19T14:35:00.000Z",
      }),
    ];
    const parsed = JSON.parse(MessageExporter.toJson(records));
    const general = parsed.channels.find((c: any) => c.channelName === "general");
    expect(general.messages).toEqual([]);
    expect(general.threads).toHaveLength(1);
    expect(general.threads[0].originMessageId).toBe("msg-from-last-year");
  });

  test("empty input yields a valid document with no channels", () => {
    const parsed = JSON.parse(MessageExporter.toJson([]));
    expect(parsed.channelCount).toBe(0);
    expect(parsed.messageCount).toBe(0);
    expect(parsed.threadCount).toBe(0);
    expect(parsed.channels).toEqual([]);
    expect(typeof parsed.exportedAt).toBe("string");
  });
});

describe("MessageExporter.toMarkdown", () => {
  test("empty input yields a placeholder line", () => {
    expect(MessageExporter.toMarkdown([])).toContain("No messages");
  });

  test("groups by channel and orders chronologically", () => {
    const records: MessageRecord[] = [
      record({ id: "a", channelName: "general", channelId: "c1", createdAt: "2026-05-19T14:33:00.000Z", content: "second" }),
      record({ id: "b", channelName: "random", channelId: "c2", createdAt: "2026-05-19T10:00:00.000Z", content: "in random" }),
      record({ id: "c", channelName: "general", channelId: "c1", createdAt: "2026-05-19T14:32:00.000Z", content: "first" }),
    ];
    const md = MessageExporter.toMarkdown(records);

    expect(md).toContain("## #general");
    expect(md).toContain("## #random");

    const firstIdx = md.indexOf("first");
    const secondIdx = md.indexOf("second");
    expect(firstIdx).toBeGreaterThan(-1);
    expect(secondIdx).toBeGreaterThan(firstIdx);
  });

  test("renders nested thread inline under its originating message", () => {
    const records: MessageRecord[] = [
      record({
        id: "msg-100",
        channelId: "c1",
        channelName: "general",
        content: "topic seed",
        createdAt: "2026-05-19T14:32:00.000Z",
      }),
      record({
        id: "tm-1",
        channelId: "msg-100",
        channelName: "deep-dive",
        channelType: "public_thread",
        parentChannelId: "c1",
        parentChannelName: "general",
        parentChannelType: "text",
        parentMessageId: "msg-100",
        content: "thread reply",
        createdAt: "2026-05-19T14:35:00.000Z",
      }),
    ];
    const md = MessageExporter.toMarkdown(records);
    expect(md).toContain("topic seed");
    expect(md).toContain("↳ thread: deep-dive");
    expect(md).toContain("thread reply");
    const seedIdx = md.indexOf("topic seed");
    const replyIdx = md.indexOf("thread reply");
    expect(replyIdx).toBeGreaterThan(seedIdx);
  });

  test("renders attachments and reactions under their message", () => {
    const r = record({
      content: "look",
      attachments: [
        { name: "photo.png", url: "https://cdn/x.png", size: 1024, contentType: "image/png" },
      ],
      reactions: [
        { emoji: "👍", count: 3 },
        { emoji: "🎉", count: 1 },
      ],
    });
    const md = MessageExporter.toMarkdown([r]);
    expect(md).toContain("attachment: photo.png");
    expect(md).toContain("👍×3");
    expect(md).toContain("🎉×1");
  });

  test("messages with empty content show placeholder", () => {
    const md = MessageExporter.toMarkdown([record({ content: "" })]);
    expect(md).toContain("(no text content)");
  });
});
