/**
 * A cached result with the sign-in it was loaded under (see `./account`),
 * and the rule for showing it. Kept apart from Raycast's cache so it can be
 * tested on its own.
 */

/** A result and the sign-in marker it was loaded under. */
export type ForAccount<T> = { account: string; value: T }

/**
 * The result when it was loaded under `account`, else nothing. A result with
 * no marker was loaded by an ended sign-in, so it never shows, even while
 * signed out.
 */
export function ownResult<T>(tagged: ForAccount<T> | undefined, account: string): T | undefined {
	return tagged && tagged.account !== "" && tagged.account === account ? tagged.value : undefined
}

/** An optimistic update on the result, keeping its tag. */
export function updateTagged<T>(
	tagged: ForAccount<T> | undefined,
	update: (value: T | undefined) => T | undefined
): ForAccount<T> | undefined {
	if (!tagged) return tagged
	const value = update(tagged.value)
	return value === undefined ? undefined : { ...tagged, value }
}
