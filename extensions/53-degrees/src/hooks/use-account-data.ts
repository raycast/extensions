import { useCachedPromise } from "@raycast/utils"
import { currentAccount } from "../lib/account"
import { hasSignIn } from "../lib/auth"
import { needsSignIn, SignedOutError } from "../lib/errors"
import { openSession, type Session } from "../lib/session"
import { type ForAccount, ownResult, updateTagged } from "../lib/tagged"

/** Changes the shown result now, while the write it stands for runs. */
type Mutate<T> = (
	write: Promise<unknown>,
	options?: { optimisticUpdate?: (value: T | undefined) => T | undefined }
) => Promise<unknown>

/**
 * Loads data for a view, widget or menu bar, keeping the last answer between
 * launches so it opens with it at once. The answer is tagged with the sign-in
 * it was loaded under and shown only to that sign-in, so the next person on
 * this Mac never sees the last one's records (see `../lib/account`).
 *
 * `key` names the cache entry. `useCachedPromise` keys its cache on the
 * function's source and its arguments, and the function here is the same
 * everywhere, so without a key each caller would open on another's data.
 * `interactive` says whether a missing sign-in may open Raycast's sign-in:
 * yes for a view the person launched, never for one running in the
 * background. `budgetMs` is how long the whole load may take, from sign-in to
 * the last request, for a run Raycast stops after a fixed time.
 */
export function useAccountData<T, A extends unknown[]>(
	key: string,
	load: (session: Session, ...args: A) => Promise<T>,
	args: A,
	options: { interactive: boolean; execute?: boolean; budgetMs?: number }
) {
	const state = useCachedPromise(
		async (_key: string, ...current: A): Promise<ForAccount<T>> => {
			const deadline = options.budgetMs === undefined ? undefined : Date.now() + options.budgetMs
			// Logging out from Raycast's settings leaves the marker behind; this
			// drops it, so the cached answer stops showing (see `ownResult`).
			await hasSignIn()
			const session = await openSession({ interactive: options.interactive, deadline })
			// The sign-in this load runs as. If it ends while the load runs (a
			// 401 signs out), the answer belongs to nobody: fail instead of
			// tagging it with whatever marker is left.
			const account = currentAccount()
			const value = await load(session, ...current)
			if (!account || currentAccount() !== account) {
				throw new SignedOutError()
			}
			return { account, value }
		},
		[key, ...args] as [string, ...A],
		{ execute: options.execute, keepPreviousData: true, onError: () => {} }
	)
	const mutate: Mutate<T> = (write, mutateOptions) => {
		const update = mutateOptions?.optimisticUpdate
		return state.mutate(write, update ? { optimisticUpdate: (tagged) => updateTagged(tagged, update) } : undefined)
	}
	return {
		...state,
		// Signed out: show nothing cached, whoever loaded it.
		data: state.error && needsSignIn(state.error) ? undefined : ownResult(state.data, currentAccount()),
		mutate,
	}
}
