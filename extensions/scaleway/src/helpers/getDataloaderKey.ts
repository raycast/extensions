type PrimitiveValue = string | number | boolean | null | undefined | string[]

/**
 * Builds a stable, flat dataloader cache key for a query and its params.
 *
 * `useDataLoader` keys must be arrays of primitives (`KeyType`), so the prefix
 * (which may contain region/zone lists) and the entries are flattened the same
 * way the previous `Object.entries(params).sort().flat(3)` keys were.
 */
export const getDataloaderKey = (prefix: (string | string[])[], params: Record<string, PrimitiveValue>) => {
  const key: (string | number | boolean | null | undefined)[] = prefix.flat()

  for (const [name, value] of Object.entries(params).toSorted(([a], [b]) => a.localeCompare(b))) {
    key.push(name)
    if (Array.isArray(value)) {
      key.push(...value)
    } else {
      key.push(value)
    }
  }

  return key
}
