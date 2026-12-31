import { Process } from "../types";

export type SortBy = "cpu" | "memory" | "gpu";

export function isSortBy(value: unknown): value is SortBy {
  return value === "cpu" || value === "memory" || value === "gpu";
}

export type ProcessSelection = {
  query: string;
  sortBy: SortBy;
  searchInPaths: boolean;
  searchInPid: boolean;
  prioritizeApps: boolean;
};

/**
 * Geometry of Raycast's list, in pixels, measured in Raycast for Windows 0.59 (window
 * 750 x 475: search bar 66, action bar 42). macOS rows are within a couple of pixels.
 */
export const LIST_LAYOUT = {
  /** Height left for the list between the search bar and the action bar. */
  viewportHeight: 367,
  rowHeight: 38,
  sectionHeaderHeight: 32,
  /** Raycast asks for the next page once the end of the list is this close to the viewport. */
  loadMoreThreshold: 80,
};

/** Rows on screen below one section header; the last one is cut off by the action bar. */
export const VISIBLE_ROWS = Math.ceil(
  (LIST_LAYOUT.viewportHeight - LIST_LAYOUT.sectionHeaderHeight) / LIST_LAYOUT.rowHeight,
);

/**
 * Rows rendered per page. Raycast serializes the whole list on every render, so only what
 * fits in the window is rendered and the list grows as the user scrolls. The few rows on
 * top of a screenful keep the end of the list outside the load-more threshold; with exactly
 * one screenful Raycast would ask for the second page the moment the first one appears.
 */
export const PAGE_SIZE = VISIBLE_ROWS + Math.ceil(LIST_LAYOUT.loadMoreThreshold / LIST_LAYOUT.rowHeight);

const APP_TYPES: Process["type"][] = ["app", "aggregatedApp"];

function isApp(process: Process): boolean {
  return APP_TYPES.includes(process.type);
}

/**
 * Usage first, then a fixed tiebreak. Most processes sit at 0% CPU, and without the
 * tiebreak their order follows whatever order the OS listed them in, which changes on
 * every refresh and reshuffles the list under the selection.
 */
function compareProcesses(sortBy: SortBy): (a: Process, b: Process) => number {
  return (a, b) => {
    const byCpu = b.cpu - a.cpu || b.mem - a.mem;
    const usage =
      sortBy === "memory"
        ? b.mem - a.mem || b.cpu - a.cpu
        : sortBy === "gpu"
          ? (b.gpu ?? 0) - (a.gpu ?? 0) || byCpu
          : byCpu;
    return usage || a.processName.localeCompare(b.processName) || a.id - b.id;
  };
}

function matchesQuery(process: Process, query: string, selection: ProcessSelection): boolean {
  if (process.processName.toLowerCase().includes(query)) {
    return true;
  }
  if (selection.searchInPaths && process.path.toLowerCase().includes(query)) {
    return true;
  }
  if (selection.searchInPid && process.id.toString().includes(query)) {
    return true;
  }
  return process.type === "aggregatedApp" && (process.appName?.toLowerCase().includes(query) ?? false);
}

/**
 * The rows a search shows for one row. A grouped row that matches stands for its whole group;
 * one that does not still shows each grouped process that matches, as a row of its own, so a
 * command inside a terminal's group can be found and ended by itself.
 */
function matchingRows(process: Process, query: string, selection: ProcessSelection): Process[] {
  if (matchesQuery(process, query, selection)) {
    return [process];
  }
  return (process.childProcesses ?? []).filter((child) => matchesQuery(child, query, selection));
}

/**
 * The processes to show for the current search and sort order, in display order.
 */
export function selectProcesses(processes: Process[], selection: ProcessSelection): Process[] {
  const query = selection.query.toLowerCase();
  const matching = query === "" ? [...processes] : processes.flatMap((item) => matchingRows(item, query, selection));
  const compare = compareProcesses(selection.sortBy);

  return matching.sort((a, b) => {
    if (selection.prioritizeApps && isApp(a) !== isApp(b)) {
      return isApp(a) ? -1 : 1;
    }
    return compare(a, b);
  });
}

/**
 * The first `count` rows. A refresh sorts the list again, and the selected row can land
 * below the cutoff while its process is still running; `isSelected` keeps that one row,
 * placed after the page, so the selection does not vanish under the user.
 */
export function takePage<T>(
  items: T[],
  count: number,
  isSelected?: (item: T) => boolean,
): { items: T[]; hasMore: boolean } {
  const page = items.slice(0, count);
  const selected = isSelected ? items.slice(count).find(isSelected) : undefined;
  return { items: selected === undefined ? page : [...page, selected], hasMore: items.length > count };
}

/**
 * Frozen apps are what people open this command for, so they are listed in a section of
 * their own above everything else, whatever the sort order. Both parts keep that order.
 */
export function splitNotResponding(processes: Process[]): { notResponding: Process[]; others: Process[] } {
  const notResponding = processes.filter((item) => item.isNotResponding);
  if (notResponding.length === 0) {
    return { notResponding, others: processes };
  }
  return { notResponding, others: processes.filter((item) => !item.isNotResponding) };
}
