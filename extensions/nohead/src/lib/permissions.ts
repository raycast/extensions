/** A change the extension makes, by the permission Nohead checks for it. */
export type Change = "records:write" | "records:publish" | "assets:write"

/**
 * Whether a sign-in's scopes, as its token names them, allow one. A token
 * that names none (a sign-in from before they were kept) allows all.
 */
export function allows(scopes: string | undefined, wanted: string): boolean {
  if (!scopes) return true
  return scopes.split(/\s+/).includes(wanted)
}

/**
 * Whether a change will succeed, as Nohead allows what both the sign-in's
 * scopes and the person's role allow. Publishing has no scope of its own:
 * records:write covers it. Without the role's permissions, as when they
 * couldn't load, the scopes decide.
 */
export function permits(
  change: Change,
  scopes: string | undefined,
  role: string[] | undefined
): boolean {
  const scope = change === "records:publish" ? "records:write" : change
  return allows(scopes, scope) && roleAllows(role, change)
}

/**
 * Whether a role's permissions include one; without them, as when they
 * couldn't load, it's assumed to, and Nohead decides.
 */
export function roleAllows(
  role: string[] | undefined,
  permission: string
): boolean {
  return !role || role.includes(permission)
}
