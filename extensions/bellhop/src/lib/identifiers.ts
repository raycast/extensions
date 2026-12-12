/**
 * App identifiers are compared case-insensitively everywhere: the usernoted
 * database and the delivered-notification folders do not agree on casing.
 */
export function identifierKey(identifier: string): string {
  return identifier.trim().toLowerCase();
}

/** Trims, drops blanks and unusable entries, and removes duplicates. */
export function normalizeIdentifiers(
  values: Iterable<unknown> | null | undefined,
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values ?? []) {
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    // Control characters can never be part of a real identifier, and a NUL
    // cannot be passed to a subprocess at all.
    if (trimmed.length === 0 || hasControlCharacter(trimmed)) continue;
    const key = identifierKey(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

/** Reject bytes that can disrupt process arguments or the SQLite row protocol. */
function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * Which apps a clear applies to. `only` (an explicit request for specific
 * apps) wins over `keep` (the standing list of apps to leave alone).
 */
export type AppScope =
  | { mode: "all" }
  | { mode: "only"; identifiers: string[] }
  | { mode: "keep"; identifiers: string[] };

/** Preserve the difference between an omitted selection and a deliberately empty one. */
export function resolveScope(options: {
  keep?: Iterable<unknown> | null;
  only?: Iterable<unknown> | null;
}): AppScope {
  if (options.only != null) {
    return { mode: "only", identifiers: normalizeIdentifiers(options.only) };
  }
  const keep = normalizeIdentifiers(options.keep);
  return keep.length > 0
    ? { mode: "keep", identifiers: keep }
    : { mode: "all" };
}

/** Mirror the database scope for an archive whose parent folder supplies its identifier. */
export function scopeSelects(scope: AppScope, identifier: string): boolean {
  if (scope.mode === "all") return true;
  const key = identifierKey(identifier);
  const listed = scope.identifiers.some(
    (entry) => identifierKey(entry) === key,
  );
  return scope.mode === "only" ? listed : !listed;
}

/**
 * Reads the stored keep list. Throws when it is unreadable: treating it as
 * empty would clear exactly the notifications the user asked to keep.
 */
export function parseKeepList(stored: string | undefined): string[] {
  if (stored === undefined) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    parsed = undefined;
  }
  if (
    !Array.isArray(parsed) ||
    parsed.some((item) => !normalizeIdentifiers([item]).length)
  ) {
    throw new Error(
      "The list of kept apps is unreadable. Retry or reset protection in Clear Notifications by App.",
    );
  }
  return normalizeIdentifiers(parsed);
}
