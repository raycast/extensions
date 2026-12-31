// Works out what to change, without touching files or Raycast.
import type { Group } from "./catalog.ts";
import type { Settings } from "./rayconfig.ts";

/** Whether each catalog item's own switch is on. */
export type States = Record<string, boolean>;
export type Saved = {
  /** When the last settings file was made, and what it asked for. */
  appliedAt?: string;
  changes: States;
  /** Requests that no export has confirmed yet, because the import may have been cancelled. */
  pending: States[];
  /** Items this extension has turned off, confirmed by an export. */
  managed: string[];
};
export const EMPTY_RECORD: Saved = { changes: {}, pending: [], managed: [] };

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

export function recordApply(record: Saved, changes: States, appliedAt: string): Saved {
  return { ...record, appliedAt, changes, pending: [...record.pending, changes] };
}

/** Uses an export made after the last change to see which requests went through and what is still off. */
export function reconcile(record: Saved, states: States, exportedAt: string): Saved {
  if (isStale(record, exportedAt)) return record;
  // Raycast applies a settings file as a whole, so a request counts only if all of it is in the export.
  const applied = record.pending.filter((changes) => Object.entries(changes).every(([id, on]) => states[id] === on));
  const managed = new Set([...record.managed, ...applied.flatMap((changes) => Object.keys(changes))]);
  return { ...record, pending: [], managed: [...managed].filter((id) => states[id] === false) };
}

/** The last request, if it was made between the two exports. */
export function requestBetween(record: Saved, before: string, after: string): States {
  const at = Date.parse(record.appliedAt ?? "");
  return Date.parse(before) <= at && at <= Date.parse(after) ? record.changes : {};
}

export function isStale(record: Saved, exportedAt: string): boolean {
  return record.appliedAt !== undefined && !(Date.parse(exportedAt) > Date.parse(record.appliedAt));
}
