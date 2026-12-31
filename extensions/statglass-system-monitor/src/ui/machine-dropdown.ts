// What the dropdown beside the search field offers. Pure.
import { SORT_TITLE, type SortKey, isSortKey } from "../core/process-list";
import type { Target } from "../remote/target";

export const LOCAL = "local";
export type Choice = { id: string; name: string };

/**
 * The machines to offer, with the chosen one always among them. Raycast picks the first item by itself, and reports that
 * as the user's choice, whenever a dropdown's value is not in its list, so the list may never lack it, not even while
 * the saved machines are still being read.
 */
export function machineChoices(saved: Target[] | undefined, chosen: string, name?: string): Choice[] {
  const remote: Choice[] = saved?.map(({ id, name }) => ({ id, name })) ?? [];
  if (!saved && chosen !== LOCAL) remote.push({ id: chosen, name: name ?? "Remote machine" });
  return [{ id: LOCAL, name: "This Mac" }, ...remote];
}

export const viewId = (machine: string, sort: SortKey) => `${machine}|${sort}`;

export function parseViewId(value: string): { machine: string; sort: SortKey } | undefined {
  const at = value.lastIndexOf("|");
  const sort = value.slice(at + 1);
  return at > 0 && isSortKey(sort) ? { machine: value.slice(0, at), sort } : undefined;
}

/** "Sort by CPU" for one machine, "build-mac by CPU" once there are several. */
export const viewTitle = (choices: Choice[], c: Choice, sort: SortKey) =>
  choices.length > 1 ? `${c.name} by ${SORT_TITLE[sort]}` : `Sort by ${SORT_TITLE[sort]}`;
