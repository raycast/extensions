// Works out what to change, without touching files or Raycast.
import type { Group } from "./catalog.ts";
import type { Settings } from "./rayconfig.ts";

/** Whether each catalog item's own switch is on. */
export type States = Record<string, boolean>;
/** What the last settings file asked for, and which items this extension has turned off. */
export type Saved = { appliedAt?: string; changes: States; managed: string[] };
export const EMPTY_RECORD: Saved = { changes: {}, managed: [] };

export function readStates(catalog: Group[], settings: Settings): States {
  const saved = new Map<string, boolean>();
  for (const entry of [...settings.commands, ...settings.internalExtensions]) {
    if (typeof entry.enabled === "boolean") saved.set(entry.id, entry.enabled);
  }
  // Raycast stores an entry only once something was customized; every catalog item is on by default.
  return Object.fromEntries(
    catalog.flatMap((group) => group.items.map((item) => [item.id, saved.get(item.id) ?? true])),
  );
}

export function hasExtensionSwitch(group: Group): boolean {
  return group.items[0].kind === "extension";
}

/** True when the group's extension switch is off, which hides all of its commands. */
export function groupIsOff(group: Group, states: States): boolean {
  return hasExtensionSwitch(group) && !states[group.extensionId];
}

/** Turns everything off. One extension switch covers its commands, so those keep their own state. */
export function allOff(catalog: Group[], states: States): States {
  const next = { ...states };
  for (const group of catalog) {
    if (hasExtensionSwitch(group)) next[group.extensionId] = false;
    else for (const item of group.items) next[item.id] = false;
  }
  return next;
}

export function restored(states: States, managed: string[]): States {
  const next = { ...states };
  for (const id of managed) if (id in next) next[id] = true;
  return next;
}

export function diff(from: States, to: States): States {
  return Object.fromEntries(Object.entries(to).filter(([id, on]) => from[id] !== on));
}

/** Items stay managed until an export shows them on again, so an unconfirmed import loses nothing. */
export function recordApply(record: Saved, changes: States, appliedAt: string): Saved {
  const off = Object.keys(changes).filter((id) => !changes[id]);
  return { appliedAt, changes, managed: [...new Set([...record.managed, ...off])] };
}

/** Drops items that are on in an export made after the last change. */
export function reconcile(record: Saved, states: States, exportedAt: string): Saved {
  if (isStale(record, exportedAt)) return record;
  return { ...record, managed: record.managed.filter((id) => states[id] === false) };
}

export function isStale(record: Saved, exportedAt: string): boolean {
  return record.appliedAt !== undefined && !(Date.parse(exportedAt) > Date.parse(record.appliedAt));
}
