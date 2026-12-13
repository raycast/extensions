export function compareByName<T extends { name: string }>(
  left: T,
  right: T,
): number {
  return left.name.localeCompare(right.name);
}

export function sortByName<T extends { name: string }>(
  items: readonly T[],
): T[] {
  return items.toSorted(compareByName);
}
