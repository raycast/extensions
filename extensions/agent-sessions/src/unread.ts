import type { Session } from "./status";

export const unreadSinceKey = "unread-results-since";
export const readResultPrefix = "read-result:";

export function resultTimestamp(item: Session) {
  if (item.status !== "completed") return;
  return item.lastWorkAt || item.updatedAt;
}

export function hasUnreadResult(item: Session, stored: Record<string, number>) {
  const finishedAt = resultTimestamp(item);
  const enabledAt = stored[unreadSinceKey];
  return (
    finishedAt !== undefined &&
    enabledAt !== undefined &&
    finishedAt > Math.max(enabledAt, stored[readResultPrefix + item.id] ?? 0)
  );
}

export function schedulePreviewRead(
  sessions: Session[],
  previewId: string | null,
  markRead: (item: Session) => Promise<void>,
) {
  const item = sessions.find((session) => session.id === previewId);
  if (!item || resultTimestamp(item) === undefined) return;

  // Arrowing past an item should leave its dot intact.
  const timer = setTimeout(() => void markRead(item), 650);
  return () => clearTimeout(timer);
}
