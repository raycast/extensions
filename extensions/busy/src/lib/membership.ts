/** Default office to use: the saved one if it still exists, else the active one, else the first. */
export function pickDefaultOfficeId(officeIds: string[], savedId?: string, activeId?: string): string | undefined {
  if (savedId !== undefined && officeIds.includes(savedId)) return savedId;
  if (activeId !== undefined && officeIds.includes(activeId)) return activeId;
  return officeIds[0];
}

/**
 * Picks which membership to open for a person: default office, then the active
 * office, then the first. Active memberships win over inactive ones; if none is
 * active the same order applies to all of them. Your own users (`mine`) win over
 * other accounts merged into you, so your bookings are read for the right user.
 * Among active ones, accounts that are not hidden (by you or with the "z " prefix) win, so an
 * extra account is used only when the person has no normal active account.
 */
export function chooseMembership<T extends { officeId: string; active: boolean; mine?: boolean; hidden?: boolean }>(
  memberships: T[],
  defaultId?: string,
  activeId?: string,
): T {
  const mine = memberships.filter((m) => m.mine);
  const candidates = mine.length > 0 ? mine : memberships;
  const active = candidates.filter((m) => m.active);
  const shown = active.filter((m) => !m.hidden);
  const pool = shown.length > 0 ? shown : active.length > 0 ? active : candidates;
  return (
    (defaultId !== undefined ? pool.find((m) => m.officeId === defaultId) : undefined) ??
    (activeId !== undefined ? pool.find((m) => m.officeId === activeId) : undefined) ??
    pool[0]
  );
}
