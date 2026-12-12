/** Default office to use: the saved one if it still exists, else the active one, else the first. */
export function pickDefaultOfficeId(officeIds: string[], savedId?: string, activeId?: string): string | undefined {
  if (savedId !== undefined && officeIds.includes(savedId)) return savedId;
  if (activeId !== undefined && officeIds.includes(activeId)) return activeId;
  return officeIds[0];
}

/**
 * Picks which membership to open for a person: default office, then the active
 * office, then the first. Active memberships win over inactive ones; if none is
 * active the same order applies to all of them.
 */
export function chooseMembership<T extends { officeId: string; active: boolean }>(
  memberships: T[],
  defaultId?: string,
  activeId?: string,
): T {
  const active = memberships.filter((m) => m.active);
  const pool = active.length > 0 ? active : memberships;
  return (
    (defaultId !== undefined ? pool.find((m) => m.officeId === defaultId) : undefined) ??
    (activeId !== undefined ? pool.find((m) => m.officeId === activeId) : undefined) ??
    pool[0]
  );
}
