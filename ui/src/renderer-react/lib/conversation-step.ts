import type { SessionSummary } from "../types";

export function adjacentLocalSessions(sessions: readonly SessionSummary[], currentId: string | null) {
  const listed = sessions.filter(session => !session.isSubAgent && session.agentMode !== "remote-direct"
    && (!session.archivedAt || session.id === currentId));
  const index = listed.findIndex(session => session.id === currentId);
  return index === -1 ? undefined : { previous: listed[index - 1]?.id, next: listed[index + 1]?.id };
}

type PromptRow = { id: string; renderIndex: number };

export function nextPromptRow<T extends PromptRow>(
  items: readonly T[], direction: -1 | 1, cursor: string | null,
  offsets: ReadonlyMap<number, number>, firstMounted: number, lastMounted: number,
): T | undefined {
  const selected = cursor ? items.findIndex(item => item.id === cursor) : -1;
  if (selected >= 0) return items[selected + direction];
  // The official chat view steps past a prompt within 24px of the top.
  // Rows outside Virtuoso's mounted window still have a known direction.
  const ordered = direction === 1 ? items : [...items].reverse();
  return ordered.find(({ renderIndex }) => {
    const y = offsets.get(renderIndex);
    if (y !== undefined) return direction === 1 ? y > 24 : y < -1;
    return direction === 1 ? renderIndex > lastMounted : renderIndex < firstMounted;
  });
}

export function promptShortcut(event: KeyboardEvent, mac: boolean): -1 | 1 | undefined {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.shiftKey || !event.altKey
    || (mac ? !event.metaKey || event.ctrlKey : !event.ctrlKey || event.metaKey)) return;
  if (typeof Element !== "undefined" && event.target instanceof Element && event.target.closest('textarea,input,select,[contenteditable]:not([contenteditable=false]),[role=dialog],[role=menu],[role=search],[role=listbox],[role=combobox]')) return;
  if (event.key === "ArrowUp") return -1;
  if (event.key === "ArrowDown") return 1;
}
