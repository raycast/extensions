import type { Session, Status } from "./status";

// Keep the parent's completion timestamp and read state separate from its workers.
export function displayStatus(item: Session): Status {
  if (item.status === "attention" || item.status === "error")
    return item.status;
  return item.workers?.some((worker) => worker.status === "working")
    ? "working"
    : item.status;
}

export function groupSessions(
  items: Session[],
  workbenchParents: Record<string, string> = {},
) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const byWorkbench = new Map<string, Session>();
  for (const item of items) {
    // Claude workers inherit their parent's Workbench link.
    if (item.linearSessionId && !item.parentSessionId)
      byWorkbench.set(item.linearSessionId, item);
  }
  function root(item: Session) {
    let current = item;
    const seen = new Set<string>();
    while (!seen.has(current.id)) {
      seen.add(current.id);
      const parent =
        (current.parentId && byId.get(current.parentId)) ||
        (current.linearSessionId &&
          byWorkbench.get(workbenchParents[current.linearSessionId]));
      if (!parent) return current;
      current = parent;
    }
    return item;
  }

  const workers = new Map<string, Session[]>();
  const visible = items.filter((item) => {
    if (!["working", "attention", "error"].includes(item.status)) return true;
    const parent = root(item);
    if (parent === item) return true;
    const siblings = workers.get(parent.id) ?? [];
    siblings.push(item);
    workers.set(parent.id, siblings);
    return item.status !== "working";
  });
  return visible.map((item) =>
    workers.has(item.id) ? { ...item, workers: workers.get(item.id) } : item,
  );
}
