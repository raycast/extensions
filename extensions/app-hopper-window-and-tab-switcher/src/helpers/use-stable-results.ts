import { useLayoutEffect, useState } from "react";

export type ResultGroup<T> = { id: string; title?: string; items: T[] };
export type StableResult<T> = { item: T };

/** Hold browsing positions or apply explicit ranking, removing vanished targets immediately. */
export function useStableResults<T extends { id: string }>(
  groups: ResultGroup<T>[],
  context: string,
  resolveItem: (item: T) => T | undefined,
  selectedItemId: string | undefined,
  compareItems?: (a: T, b: T) => number,
  resolveReplacement?: (vanished: T, candidates: readonly T[]) => T | undefined,
  onSelectedItemChange?: (id: string | undefined) => void,
) {
  const [held, setHeld] = useState<{ context: string; groups: ResultGroup<T>[] }>();
  const used = new Set<string>();
  const visible: ResultGroup<StableResult<T>>[] = [];
  const isHeld = held?.context === context;
  let hasChangedRows = false;
  let vanishedSelected: T | undefined;
  if (isHeld) {
    for (const group of held.groups) {
      const items = group.items.flatMap((item) => {
        const current = resolveItem(item);
        if (current === undefined) {
          hasChangedRows = true;
          if (item.id === selectedItemId) vanishedSelected = item;
          return [];
        }
        used.add(item.id);
        return [{ item: current }];
      });
      if (items.length) visible.push({ ...group, items });
    }
  }
  for (const group of groups) {
    const added = group.items.filter((item) => !used.has(item.id));
    if (!added.length) continue;
    hasChangedRows = true;
    const wrapped = added.map((item) => ({ item }));
    const existing = visible.find((candidate) => candidate.id === group.id);
    if (existing) existing.items.push(...wrapped);
    else visible.push({ ...group, items: wrapped });
  }
  if (compareItems) {
    const groupOrder = new Map(groups.map((group, index) => [group.id, index]));
    visible.sort((a, b) => (groupOrder.get(a.id) ?? Infinity) - (groupOrder.get(b.id) ?? Infinity));
    for (const group of visible) group.items.sort((a, b) => compareItems(a.item, b.item));
  }
  let resolvedSelectedItemId = selectedItemId;
  if (selectedItemId !== undefined) {
    const stillVisible = visible.some((group) => group.items.some((row) => row.item.id === selectedItemId));
    if (!stillVisible) {
      resolvedSelectedItemId =
        vanishedSelected && resolveReplacement
          ? resolveReplacement(
              vanishedSelected,
              groups.flatMap((group) => group.items),
            )?.id
          : undefined;
    }
  }
  const nextGroups = visible.map((group) => ({ ...group, items: group.items.map((row) => row.item) }));
  useLayoutEffect(() => {
    if (isHeld && hasChangedRows) {
      // Commit additions and removals before the next enrichment or selection.
      setHeld({ context, groups: nextGroups });
    }
    if (resolvedSelectedItemId !== selectedItemId) {
      onSelectedItemChange?.(resolvedSelectedItemId);
    }
  }, [isHeld, hasChangedRows, context, nextGroups, resolvedSelectedItemId, selectedItemId, onSelectedItemChange]);
  return {
    groups: visible,
    selectedItemId: resolvedSelectedItemId,
    hold(next = nextGroups, key = context) {
      setHeld({ context: key, groups: next });
    },
    release() {
      setHeld(undefined);
    },
  };
}
