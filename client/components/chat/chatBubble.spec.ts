import { describe, expect, it } from "vitest";
import { chatGroupPositions, type ChatSide } from "./ChatBubble";
import { messageStage } from "../admin/ConversationMessageStatus";

type M = { side: ChatSide; at: string };
const pos = (list: M[]) => chatGroupPositions(list, (m) => m.side, (m) => m.at);
const t = (min: number) => new Date(Date.UTC(2026, 10, 22, 18, min)).toISOString();

describe("chatGroupPositions", () => {
  it("groups consecutive messages from the same side within 5 minutes", () => {
    expect(pos([{ side: "out", at: t(0) }, { side: "out", at: t(1) }, { side: "out", at: t(2) }, { side: "in", at: t(3) }])).toEqual(["first", "middle", "last", "single"]);
  });
  it("a long pause starts a new group; system messages never group", () => {
    expect(pos([{ side: "in", at: t(0) }, { side: "in", at: t(9) }])).toEqual(["single", "single"]);
    expect(pos([{ side: "system", at: t(0) }, { side: "system", at: t(0) }])).toEqual(["single", "single"]);
  });
  it("missing times still group by side; empty list is fine", () => {
    expect(chatGroupPositions([{ s: "in" }, { s: "in" }] as { s: ChatSide }[], (m) => m.s, () => null)).toEqual(["first", "last"]);
    expect(pos([])).toEqual([]);
  });
});

describe("messageStage", () => {
  it("maps provider statuses to stages", () => {
    expect(messageStage(null)).toBe("sending");
    expect(messageStage("queued")).toBe("sending");
    expect(messageStage("sent")).toBe("sent");
    expect(messageStage("delivered")).toBe("delivered");
    expect(messageStage("read")).toBe("delivered");
    expect(messageStage("undelivered")).toBe("failed");
    expect(messageStage("delivered", "Carrier error")).toBe("failed");
    expect(messageStage("weird")).toBe("unknown");
  });
});
