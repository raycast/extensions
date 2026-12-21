import { useCachedPromise } from "@raycast/utils"
import { currentAccount } from "../lib/account"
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
 * background.
 */
export function useAccountData<T, A extends unknown[]>(
	key: string,
	load: (session: Session, ...args: A) => Promise<T>,
	args: A,
	options: { interactive: boolean; execute?: boolean }
) {
	const state = useCachedPromise(
		async (_key: string, ...current: A): Promise<ForAccount<T>> => {
			const session = await openSession({ interactive: options.interactive })
			const value = await load(session, ...current)
			return { account: currentAccount(), value }
		},
		[key, ...args] as [string, ...A],
		{ execute: options.execute, keepPreviousData: true, onError: () => {} }
	)
	const mutate: Mutate<T> = (write, mutateOptions) => {
		const update = mutateOptions?.optimisticUpdate
		return state.mutate(
			write,
			update
				? { optimisticUpdate: (tagged) => updateTagged(tagged, update) }
				: undefined
		)
	}
	return {
		...state,
		data: ownResult(state.data, currentAccount()),
		mutate,
	}
}
