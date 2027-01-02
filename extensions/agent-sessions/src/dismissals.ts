import { hasUnreadResult, resultTimestamp } from "./unread.ts";
import type { Session } from "./status";

export const dismissalPrefix = "cleared-session:";

export function canClearSession({ status, workers }: Session) {
  return !workers?.length && (status === "completed" || status === "idle");
}

export function sessionResumed(item: Session, clearedAt: number) {
  return (
    !!item.workers?.length ||
    item.status === "working" ||
    item.status === "attention" ||
    item.status === "error" ||
    (item.lastWorkAt || resultTimestamp(item) || 0) > clearedAt
  );
}

export function clearableReadSessions(
  items: Session[],
  stored: Record<string, number>,
) {
  return items.filter(
    (item) => canClearSession(item) && !hasUnreadResult(item, stored),
  );
}
