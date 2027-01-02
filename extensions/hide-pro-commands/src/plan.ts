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
  /** Items that are off after a request that only partly matches the export, so the user may have done it by hand. */
  unconfirmed: string[];
};
export const EMPTY_RECORD: Saved = { changes: {}, pending: [], managed: [], unconfirmed: [] };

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
  const managed = new Set(record.managed);
  const unconfirmed = new Set(record.unconfirmed);
  const pending: States[] = [];
  record.pending.forEach((changes, index) => {
    const ids = Object.keys(changes);
    const matching = ids.filter((id) => states[id] === changes[id]);
    // Nothing matches yet: the newest file can still be imported, while older ones were overwritten by it.
    if (matching.length === 0) {
      if (index === record.pending.length - 1) pending.push(changes);
      return;
    }
    // A partial match is either an import the user changed afterwards, or a cancelled one plus changes by hand.
    const found = matching.length === ids.length ? managed : unconfirmed;
    for (const id of matching) found.add(id);
  });
  const stillOff = (id: string) => states[id] === false;
  return {
    ...record,
    pending,
    managed: [...managed].filter(stillOff),
    unconfirmed: [...unconfirmed].filter((id) => stillOff(id) && !managed.has(id)),
  };
}

/** True when the request took effect between the two exports: all of it is in the second one, but not in the first. */
export function wasApplied(requested: States, before: States, after: States): boolean {
  const entries = Object.entries(requested);
  return entries.every(([id, on]) => after[id] === on) && entries.some(([id, on]) => before[id] !== on);
}

/** The last request, if it was made between the two exports. */
export function requestBetween(record: Saved, before: string, after: string): States {
  const at = Date.parse(record.appliedAt ?? "");
  return Date.parse(before) <= at && at <= Date.parse(after) ? record.changes : {};
}

export function isStale(record: Saved, exportedAt: string): boolean {
  return record.appliedAt !== undefined && !(Date.parse(exportedAt) > Date.parse(record.appliedAt));
}
