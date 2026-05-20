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
    expect(general.messages[0]).not.toHaveProperty("channelId");
    expect(general.messages[0]).not.toHaveProperty("channelName");

    const random = parsed.channels.find((c: any) => c.channelName === "random");
    expect(random.messageCount).toBe(1);
    expect(random.messages[0].content).toBe("lone");
  });

  test("threads are flagged with isThread", () => {
    const records = [
      record({ channelId: "t1", channelName: "thread-a", threadId: "t1" }),
    ];
    const parsed = JSON.parse(MessageExporter.toJson(records));
    expect(parsed.channels[0].isThread).toBe(true);
  });

  test("empty input yields a valid document with no channels", () => {
    const parsed = JSON.parse(MessageExporter.toJson([]));
    expect(parsed.channelCount).toBe(0);
    expect(parsed.messageCount).toBe(0);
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
      record({ id: "a", channelName: "general", createdAt: "2026-05-19T14:33:00.000Z", content: "second" }),
      record({ id: "b", channelName: "random", createdAt: "2026-05-19T10:00:00.000Z", content: "in random" }),
      record({ id: "c", channelName: "general", createdAt: "2026-05-19T14:32:00.000Z", content: "first" }),
    ];
    const md = MessageExporter.toMarkdown(records);

    expect(md).toContain("## #general");
    expect(md).toContain("## #random");

    const firstIdx = md.indexOf("first");
    const secondIdx = md.indexOf("second");
    expect(firstIdx).toBeGreaterThan(-1);
    expect(secondIdx).toBeGreaterThan(firstIdx);

    const generalIdx = md.indexOf("## #general");
    const randomIdx = md.indexOf("## #random");
    expect(generalIdx).toBeLessThan(randomIdx);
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
