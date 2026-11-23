import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Which side a bubble sits on: out = us (navy), in = them (cream), note = internal (gold), system = centered. */
export type ChatSide = "out" | "in" | "note" | "system";
/** Position inside a run of messages from the same side: corners tighten inside a group, the tail sits on the last. */
export type ChatGroupPos = "single" | "first" | "middle" | "last";

/**
 * Group positions for a list (pure): consecutive messages on the same side within `gapMs` form a group,
 * like iMessage. System messages never group.
 */
export function chatGroupPositions<T>(items: T[], side: (x: T) => ChatSide, at: (x: T) => string | number | Date | null | undefined, gapMs = 5 * 60_000): ChatGroupPos[] {
  const time = (x: T) => {
    const v = at(x);
    const n = v == null ? NaN : new Date(v).getTime();
    return Number.isFinite(n) ? n : null;
  };
  const joins = (a: T | undefined, b: T | undefined) => {
    if (!a || !b) return false;
    const sa = side(a);
    if (sa === "system" || sa !== side(b)) return false;
    const ta = time(a);
    const tb = time(b);
    return ta == null || tb == null || Math.abs(tb - ta) <= gapMs;
  };
  return items.map((x, i) => {
    const prev = joins(items[i - 1], x);
    const next = joins(x, items[i + 1]);
    return prev && next ? "middle" : prev ? "last" : next ? "first" : "single";
  });
}

/**
 * One message bubble in Groundwork colors (Conversations, affiliate Help chat): navy for us, warm cream for
 * them, gold tint for internal notes. Grouped bubbles tighten their corners; the last of a group gets the tail.
 */
export function ChatBubble({
  side,
  pos = "single",
  meta,
  children,
  className,
  label,
}: {
  side: ChatSide;
  pos?: ChatGroupPos;
  /** Time, delivery ticks, badges: shown at the bottom right inside the bubble. */
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Accessible label (e.g. "Thinking…" on the typing bubble). */
  label?: string;
}) {
  return (
    <div className={cn("gw-chat-bubble", `gw-chat-bubble--${side}`, `is-${pos}`, className)} aria-label={label}>
      <div className="gw-chat-bubble__body">{children}</div>
      {meta ? <div className="gw-chat-bubble__meta">{meta}</div> : null}
    </div>
  );
}
