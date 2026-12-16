import { randomUUID } from "node:crypto";

export type AppItem = {
  id: string;
  type: "app";
  name: string;
  path: string;
  bundleId?: string;
};
export type SeparatorItem = { id: string; type: "separator"; title?: string };
export type DockItem = AppItem | SeparatorItem;

export type Section = { key: string; separator?: SeparatorItem; apps: AppItem[] };

/**
 * Drops separators that separate nothing. A separator belongs to the apps after it, so of several in a row the
 * last one stays: when a group loses its last app, the next group keeps its own name. For the same reason a
 * named separator may stay first in the list; an unnamed one there, or any at the end, heads nothing.
 */
export function normalize(items: DockItem[]): DockItem[] {
  const result: DockItem[] = [];
  for (const item of items) {
    const previous = result[result.length - 1];
    if (item.type === "separator" && previous?.type === "separator") result.pop();
    result.push(item);
  }
  if (result[result.length - 1]?.type === "separator") result.pop();
  if (result[0]?.type === "separator" && !result[0].title) result.shift();
  return result;
}

/** Splits the flat list into the groups shown in the UI; each separator starts a new group. */
export function toSections(items: DockItem[]): Section[] {
  const sections: Section[] = [{ key: "top", apps: [] }];
  for (const item of items) {
    if (item.type === "separator") sections.push({ key: item.id, separator: item, apps: [] });
    else sections[sections.length - 1].apps.push(item);
  }
  return sections.filter((section) => section.apps.length > 0);
}

/**
 * Takes the item out and puts it right above or below the target, wherever the target is.
 * Dropping next to an app in another group moves the item into that group.
 */
export function moveTo(items: DockItem[], id: string, targetId: string, where: "above" | "below"): DockItem[] {
  const item = items.find((candidate) => candidate.id === id);
  if (!item || id === targetId) return items;
  const next = items.filter((candidate) => candidate.id !== id);
  const target = next.findIndex((candidate) => candidate.id === targetId);
  if (target < 0) return items;
  next.splice(where === "above" ? target : target + 1, 0, item);
  return next;
}

/**
 * Moves the item one place up (-1) or down (1), past whatever is next to it now. Moving past a separator
 * takes the item into the neighboring group.
 */
export function moveBy(items: DockItem[], id: string, step: -1 | 1): DockItem[] {
  const index = items.findIndex((candidate) => candidate.id === id);
  const neighbor = items[index + step];
  if (index < 0 || !neighbor) return items;
  return moveTo(items, id, neighbor.id, step < 0 ? "above" : "below");
}

export function remove(items: DockItem[], id: string): DockItem[] {
  return items.filter((item) => item.id !== id);
}

export function insertSeparator(items: DockItem[], id: string, where: "above" | "below"): DockItem[] {
  const index = items.findIndex((item) => item.id === id);
  if (index < 0) return items;
  const next = [...items];
  next.splice(where === "above" ? index : index + 1, 0, { id: randomUUID(), type: "separator" });
  return next;
}

export function insertAfter(items: DockItem[], id: string | undefined, added: DockItem[]): DockItem[] {
  const index = id ? items.findIndex((item) => item.id === id) : -1;
  if (index < 0) return [...items, ...added];
  return [...items.slice(0, index + 1), ...added, ...items.slice(index + 1)];
}

export function renameSeparator(items: DockItem[], id: string, title: string): DockItem[] {
  return items.map((item) =>
    item.id === id && item.type === "separator" ? { ...item, title: title.trim() || undefined } : item,
  );
}

/** True when the list already has this app, matched by bundle id or by path. */
export function hasApp(items: DockItem[], app: { path: string; bundleId?: string }): boolean {
  return items.some(
    (item) => item.type === "app" && (item.path === app.path || (!!app.bundleId && item.bundleId === app.bundleId)),
  );
}
