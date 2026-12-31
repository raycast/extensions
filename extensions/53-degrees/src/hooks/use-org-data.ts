import type { Session } from "../lib/session"
import { useAccountData } from "./use-account-data"

/**
 * Loads a view's data across the person's organizations (see
 * {@link useAccountData}). A view is launched by the person, so a missing
 * sign-in opens Raycast's authorization view. Errors are left for the view to
 * show in place (a sign-in prompt, or the server's message) rather than as a
 * toast.
 */
export function useOrgData<T, A extends unknown[]>(
	key: string,
	load: (session: Session, ...args: A) => Promise<T>,
	args: A,
	options: { execute?: boolean } = {}
) {
	return useAccountData(key, load, args, { ...options, interactive: true })
}
