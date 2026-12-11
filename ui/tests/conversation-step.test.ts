import { describe, expect, test } from "bun:test";
import { adjacentLocalSessions, nextPromptRow, promptShortcut } from "../src/renderer-react/lib/conversation-step";
import type { SessionSummary } from "../src/renderer-react/types";

describe("prompt navigation", () => {
  const items = [0, 2, 4, 6].map(renderIndex => ({ renderIndex, id: String(renderIndex) }));
  test("uses strict thresholds above and below the viewport top", () => {
    const offsets = new Map([[0, -2], [2, -1], [4, 24], [6, 25]]);
    expect(nextPromptRow(items, -1, null, offsets, 0, 6)?.id).toBe("0");
    expect(nextPromptRow(items, 1, null, offsets, 0, 6)?.id).toBe("6");
  });
  test("finds unmounted prompts even when only an assistant row is mounted", () => {
    const offsets = new Map([[3, -100]]);
    expect(nextPromptRow(items, 1, null, offsets, 3, 3)?.id).toBe("4");
    expect(nextPromptRow(items, -1, null, offsets, 3, 3)?.id).toBe("2");
  });
  test("reverses direction one prompt at a time and does not wrap", () => {
    const offsets = new Map<number, number>();
    expect(nextPromptRow(items, 1, "2", offsets, 6, 6)?.id).toBe("4");
    expect(nextPromptRow(items, -1, "4", offsets, 6, 6)?.id).toBe("2");
    expect(nextPromptRow(items, -1, "0", offsets, 6, 6)).toBeUndefined();
    expect(nextPromptRow(items, 1, "6", offsets, 0, 0)).toBeUndefined();
    expect(nextPromptRow([], 1, null, offsets, 0, 0)).toBeUndefined();
  });
  test("matches platform bindings and leaves IME and handled events alone", () => {
    const key = (overrides: Partial<KeyboardEvent>) => ({ key: "ArrowUp", altKey: true, metaKey: true, ...overrides } as KeyboardEvent);
    expect(promptShortcut(key({}), true)).toBe(-1);
    expect(promptShortcut(key({}), false)).toBeUndefined();
    expect(promptShortcut(key({ key: "ArrowDown", ctrlKey: true, metaKey: false }), false)).toBe(1);
    for (const overrides of [{ shiftKey: true }, { ctrlKey: true }, { altKey: false }, { key: "f" },
      { defaultPrevented: true }, { keyCode: 229 }, { isComposing: true }]) {
      expect(promptShortcut(key(overrides), true)).toBeUndefined();
    }
  });
});

describe("session navigation", () => {
  const session = (id: string, fields: Partial<SessionSummary> = {}) => ({ id, ...fields } as SessionSummary);
  const sessions = [session("older"), session("archived", { archivedAt: 9 }), session("child", { isSubAgent: true }),
    session("remote", { agentMode: "remote-direct" }), session("newer")];
  test("keeps listed local order and stops at both ends", () => {
    expect(adjacentLocalSessions(sessions, "older")).toEqual({ previous: undefined, next: "newer" });
    expect(adjacentLocalSessions(sessions, "newer")).toEqual({ previous: "older", next: undefined });
    expect(adjacentLocalSessions(sessions, "missing")).toBeUndefined();
    expect(adjacentLocalSessions(sessions, "remote")).toBeUndefined();
    expect(adjacentLocalSessions(sessions, null)).toBeUndefined();
  });
  test("can leave the current archived session in either direction", () => {
    expect(adjacentLocalSessions(sessions, "archived")).toEqual({ previous: "older", next: "newer" });
  });
});
