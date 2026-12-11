/**
 * Pure selection logic for the selective upgrade review.
 *
 * This module is deliberately free of I/O and Raycast imports so it can be
 * tested in isolation and reused by other surfaces.
 *
 * Concepts:
 * - Selection identity is a composite of package kind and name. A formula and
 *   a cask can share a name, so selection keyed on name alone would conflate
 *   them.
 * - The default selection is everything not currently pinned — exactly the set
 *   a plain `brew upgrade` would operate on.
 * - A pin is a lock, matching brew's own semantics (`brew upgrade` refuses a
 *   pinned formula). A pinned package is never selected; to upgrade it, the
 *   user unpins it, which selects it. Selecting and pinning are mutually
 *   exclusive states. The pin-aware functions (defaultSelectionState,
 *   mergeSelectionState, applyPinChange, setAllSelection via `locked`)
 *   enforce that invariant; toggleSelection is pin-blind by design and relies
 *   on callers never offering a toggle on a pinned row — the run skips pinned
 *   formulae regardless, so a violation cannot reach brew.
 * - The run upgrades each package individually by name, so honoring a
 *   selection means nothing more than filtering the run's package list
 *   (selectedPackages). Deselected packages are simply not upgraded — no
 *   state anywhere is touched on their behalf.
 */

/// Types

/** Kind of a Homebrew package. */
export type PackageKind = "formula" | "cask";

/** The minimal shape the selection logic needs to know about a package. */
export interface SelectablePackage {
  kind: PackageKind;
  name: string;
  /**
   * Pin state as reported by `brew outdated --json=v2`.
   * `undefined` means unknown (older Homebrew may not report pin state);
   * unknown is treated as unpinned for selection purposes, matching what a
   * plain `brew upgrade` would do.
   */
  pinned?: boolean;
}

/**
 * Selection state keyed by composite selection key.
 * `true` = included in the upgrade, `false` = excluded.
 */
export type SelectionState = ReadonlyMap<string, boolean>;

/// Selection identity

/**
 * Build the composite selection key for a package.
 */
export function selectionKey(kind: PackageKind, name: string): string {
  return `${kind}:${name}`;
}

/// Selection state

/**
 * Build the default selection: everything not currently pinned is selected —
 * exactly what a plain `brew upgrade` would do.
 */
export function defaultSelectionState(packages: readonly SelectablePackage[]): Map<string, boolean> {
  const state = new Map<string, boolean>();
  for (const pkg of packages) {
    state.set(selectionKey(pkg.kind, pkg.name), pkg.pinned !== true);
  }
  return state;
}

/**
 * Merge an existing selection with a freshly fetched package list.
 *
 * Packages the user has already decided on keep their decision; packages that
 * are new since the last fetch get the default (selected unless pinned);
 * packages that are no longer outdated are dropped. A package that is pinned
 * in the fresh data is always deselected, regardless of any prior decision —
 * the pin is a lock, and a pin applied outside the review (e.g. in a
 * terminal) must win over a stale selection.
 *
 * Known asymmetry: a pin-forced `false` is indistinguishable from a manual
 * deselection, so a package pinned and later unpinned outside the review
 * stays deselected after both refreshes. That errs toward holding back — the
 * row is visibly deselected and one ⌘⇧X re-selects it.
 */
export function mergeSelectionState(
  previous: SelectionState,
  packages: readonly SelectablePackage[],
): Map<string, boolean> {
  const state = new Map<string, boolean>();
  for (const pkg of packages) {
    const key = selectionKey(pkg.kind, pkg.name);
    if (pkg.pinned === true) {
      state.set(key, false);
      continue;
    }
    const prior = previous.get(key);
    state.set(key, prior !== undefined ? prior : true);
  }
  return state;
}

/**
 * Toggle a single package's selection. Returns a new map; unknown keys are
 * ignored.
 */
export function toggleSelection(state: SelectionState, key: string): Map<string, boolean> {
  const next = new Map(state);
  const current = next.get(key);
  if (current !== undefined) {
    next.set(key, !current);
  }
  return next;
}

/**
 * Reconcile a package's selection after its pin state changes: pinning
 * deselects it, unpinning selects it — deliberately overwriting any earlier
 * manual toggle, because the pin action expresses fresh intent (Unpin and
 * Select is one gesture). Returns a new map; unknown keys are ignored.
 */
export function applyPinChange(state: SelectionState, key: string, pinned: boolean): Map<string, boolean> {
  const next = new Map(state);
  if (next.has(key)) {
    next.set(key, !pinned);
  }
  return next;
}

/**
 * Overlay locally made pin changes onto a fetched package list.
 *
 * A pin change made in the review reaches brew immediately, but a fetch that
 * was already in flight can deliver a snapshot taken before the change; its
 * stale pin state would defeat the user's fresh intent (mergeSelectionState
 * deselects whatever the snapshot says is pinned, so an Unpin and Select
 * followed quickly by another lost its selection to the first unpin's
 * refresh). Overrides are keyed by selection key and win over the fetched
 * value until retired (see confirmedPinOverrides).
 */
export function applyPinOverrides(
  packages: readonly SelectablePackage[],
  overrides: ReadonlyMap<string, boolean>,
): SelectablePackage[] {
  if (overrides.size === 0) return [...packages];
  return packages.map((pkg) => {
    const override = overrides.get(selectionKey(pkg.kind, pkg.name));
    return override === undefined ? pkg : { ...pkg, pinned: override };
  });
}

/**
 * The overrides a fetched package list retires: the fetched pin state agrees
 * with the local change (brew has caught up), or the package is no longer in
 * the list at all (nothing left to override — and a stale override must not
 * ambush the package if it becomes outdated again later). Retiring on
 * agreement rather than on any fetch is what lets an override survive the
 * stale in-flight snapshot it exists to defeat.
 */
export function confirmedPinOverrides(
  packages: readonly SelectablePackage[],
  overrides: ReadonlyMap<string, boolean>,
): string[] {
  const fetchedPinned = new Map<string, boolean>();
  for (const pkg of packages) {
    fetchedPinned.set(selectionKey(pkg.kind, pkg.name), pkg.pinned === true);
  }
  const confirmed: string[] = [];
  for (const [key, override] of overrides) {
    const fetched = fetchedPinned.get(key);
    if (fetched === undefined || fetched === override) {
      confirmed.push(key);
    }
  }
  return confirmed;
}

/**
 * Set every package in the state to the given selected value. Keys in
 * `locked` (pinned packages) are never selected — a pin is a lock, so
 * Select All means "select everything upgradable". With `shown`, only those
 * keys change: Select All under a filter leaves the rows it hides as they were.
 */
export function setAllSelection(
  state: SelectionState,
  selected: boolean,
  locked: ReadonlySet<string> = new Set(),
  shown?: ReadonlySet<string>,
): Map<string, boolean> {
  const next = new Map<string, boolean>();
  for (const [key, current] of state) {
    next.set(key, shown && !shown.has(key) ? current : selected && !locked.has(key));
  }
  return next;
}

/**
 * The set of selected keys in a selection state.
 */
export function selectedKeys(state: SelectionState): Set<string> {
  const keys = new Set<string>();
  for (const [key, selected] of state) {
    if (selected) {
      keys.add(key);
    }
  }
  return keys;
}

/**
 * The packages a run should include for the given selection: exactly those
 * with an explicit `true` in the state. A package absent from the state is
 * treated as deselected — an incomplete state fails toward holding packages
 * back rather than upgrading something the user never confirmed.
 */
export function selectedPackages(packages: readonly SelectablePackage[], state: SelectionState): SelectablePackage[] {
  return packages.filter((pkg) => state.get(selectionKey(pkg.kind, pkg.name)) === true);
}

/**
 * Lowercase, without diacritics, and with spaces and separators removed, so
 * "Visual Studio" and "visual-studio-code" compare as "visualstudio" and
 * "visualstudiocode".
 */
function searchForm(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

/**
 * How well a package name matches the review's search text, as close as we can
 * get to Raycast's built-in list filter (which the Upgrade All command still
 * uses, and whose exact rules are not documented): case- and diacritic-insensitive,
 * ignoring spaces and separators, and fuzzy (the search's letters in order,
 * not necessarily together). Higher is a better match: 4 the whole name, 3 a
 * prefix, 2 a run starting a word, 1 a run anywhere, 0 a fuzzy match.
 * `undefined` when the name does not match; blank search text matches every
 * name equally. Search text of only punctuation (`@`, `-`) has nothing left
 * to compare once separators are ignored, so it matches names that contain it
 * as typed.
 */
export function searchRank(name: string, searchText: string): number | undefined {
  const typed = searchText.trim();
  if (typed === "") return 0;
  const query = searchForm(typed);
  if (query === "") return name.toLowerCase().includes(typed.toLowerCase()) ? 1 : undefined;
  // A separator ends a word; the target is the name's words run together.
  const words = name.split(/[^\p{L}\p{N}\p{M}]+/u).map(searchForm);
  const target = words.join("");
  if (target === query) return 4;
  if (target.startsWith(query)) return 3;
  let wordStart = 0;
  for (const word of words) {
    if (wordStart > 0 && target.startsWith(query, wordStart)) return 2;
    wordStart += word.length;
  }
  if (target.includes(query)) return 1;
  let next = 0;
  for (const char of target) {
    if (char === query[next]) next++;
    if (next === query.length) return 0;
  }
  return undefined;
}

/**
 * The items whose name matches the search text, best match first (see
 * `searchRank`); equal matches keep their order.
 */
export function rankBySearchText<T extends { name: string }>(items: readonly T[], searchText: string): T[] {
  return items
    .map((item) => ({ item, rank: searchRank(item.name, searchText) }))
    .filter((entry): entry is { item: T; rank: number } => entry.rank !== undefined)
    .sort((a, b) => b.rank - a.rank)
    .map((entry) => entry.item);
}

/**
 * List sections ordered by their best match for the search text, so the
 * best-matching row is the list's first row. Ties and
 * blank search text keep the given order.
 */
export function orderSectionsBySearchText<S extends { items: readonly { name: string }[] }>(
  sections: readonly S[],
  searchText: string,
): S[] {
  if (searchText.trim() === "") return [...sections];
  const best = (section: S) => Math.max(-1, ...section.items.map((item) => searchRank(item.name, searchText) ?? -1));
  return sections
    .map((section) => ({ section, rank: best(section) }))
    .sort((a, b) => b.rank - a.rank)
    .map((entry) => entry.section);
}

/**
 * What a list doing its own search knows about its highlighted row, from
 * Raycast's selection events (`reportHighlight`).
 */
export interface RowHighlight {
  /** The search text `carried` and `moved` belong to. */
  searchText: string;
  /** The row Raycast reported last, under any search text. */
  reported?: string;
  /**
   * The row Raycast had highlighted when the search text last changed, until
   * Raycast reports a row other than the first.
   */
  carried?: string;
  /** The row the user moved to since that change. */
  moved?: string;
}

/**
 * Record a change of the search text: a row the user moved to belongs to the
 * old text, so it is dropped, also when the text later comes back.
 */
export function changeSearchText(state: RowHighlight, searchText: string): RowHighlight {
  return state.searchText === searchText ? state : { searchText, reported: state.reported, carried: state.reported };
}

/**
 * Record a selection event. Raycast keeps its highlighted row while the rows
 * reorder and reports it again under the new search text, so the first event
 * naming the row highlighted before the change is that kept row, not a move,
 * and is not recorded (unless it is the first row anyway). Any event naming a
 * row other than the first ends that, so later events naming it are moves.
 * `rowIds` are the shown rows' ids in list order.
 */
export function reportHighlight(
  state: RowHighlight,
  searchText: string,
  id: string | undefined,
  rowIds: readonly string[],
): RowHighlight {
  const current = changeSearchText(state, searchText);
  const kept = id !== undefined && id === current.carried && id !== rowIds[0];
  return {
    ...current,
    reported: id,
    carried: id !== rowIds[0] ? undefined : current.carried,
    moved: kept ? current.moved : id,
  };
}

/**
 * The row a list doing its own search should highlight, so ⏎ acts on the best
 * match: the first row after each change of the search text, or a row
 * highlighted since then (see `reportHighlight`) while the list still shows
 * it. `rowIds` are the shown rows' ids in list order; none shown gives
 * `undefined`.
 */
export function highlightedRowId(
  state: RowHighlight,
  searchText: string,
  rowIds: readonly string[],
): string | undefined {
  const moved = state.searchText === searchText ? state.moved : undefined;
  return moved !== undefined && rowIds.includes(moved) ? moved : rowIds[0];
}

/**
 * The packages the review lists under its kind filter (`undefined` for both
 * kinds) and search text. A run takes its packages from these only, so a
 * package the filter hides is never upgraded behind it.
 */
export function shownPackages<T extends SelectablePackage>(
  packages: readonly T[],
  kind: PackageKind | undefined,
  searchText: string,
): T[] {
  return packages.filter(
    (pkg) => (kind === undefined || pkg.kind === kind) && searchRank(pkg.name, searchText) !== undefined,
  );
}

/**
 * Restrict a run's package list to the reviewed selection — the enforcement
 * point that keeps a deselected package out of the run. The run resolves its
 * own outdated list after its own `brew update` and keeps the intersection:
 * a selected package no longer outdated is dropped, one that became outdated
 * during the update is not upgraded unreviewed. Generic over the engine's
 * package shape (`name` + `isCask`) so the engine needs no import from here
 * beyond this function.
 */
export function restrictToSelection<T extends { name: string; isCask: boolean }>(
  packages: readonly T[],
  selection: readonly { name: string; isCask: boolean }[],
): T[] {
  const key = (pkg: { name: string; isCask: boolean }) => selectionKey(pkg.isCask ? "cask" : "formula", pkg.name);
  const included = new Set(selection.map(key));
  return packages.filter((pkg) => included.has(key(pkg)));
}

export type RunActionState =
  | { kind: "run"; title: string }
  | { kind: "none-left"; title: "Nothing Left to Upgrade" }
  | { kind: "none-selected"; title: "Select Packages to Upgrade" };

/**
 * Resolve the primary batch-upgrade slot title and state in Show Upgrades.
 *
 * `pendingSelectedCount` and `pendingUpgradableCount` both exclude packages
 * already upgraded in the current view so "Upgrade All" stays accurate for
 * whatever remains pending. When selected rows all finished upgrading, the slot
 * says "Nothing Left to Upgrade" instead of "Select Packages to Upgrade".
 */
export function resolveRunActionState(
  pendingSelectedCount: number,
  pendingUpgradableCount: number,
  totalSelectedCount: number,
): RunActionState {
  if (pendingSelectedCount > 0) {
    return {
      kind: "run",
      title:
        pendingSelectedCount === pendingUpgradableCount ? "Upgrade All" : `Upgrade ${pendingSelectedCount} Selected`,
    };
  }
  if (totalSelectedCount > 0) {
    return { kind: "none-left", title: "Nothing Left to Upgrade" };
  }
  return { kind: "none-selected", title: "Select Packages to Upgrade" };
}
