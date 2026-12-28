/**
 * What every widget shares. A widget refreshes in the background, so it never
 * opens a sign-in by itself: it reuses or refreshes the stored tokens, and
 * when there are none it says so with a "Sign In" action the person presses.
 */
import { Action, Icon, Widget } from "@raycast/api"
import { useAccountData } from "../hooks/use-account-data"
import { signIn } from "../lib/auth"
import { messageOf, needsSignIn } from "../lib/errors"
import type { OrgNote } from "../lib/orgs"
import type { Session } from "../lib/session"

// Raycast stops a widget run after 30 seconds. The whole load, every request
// and rate-limit wait in it, shares this budget, so a slow load fails with
// room left to show the error state instead of being cut off.
const WIDGET_BUDGET_MS = 25_000

/**
 * Loads a widget's data with the stored sign-in, never opening one (see
 * {@link useAccountData}), inside one deadline for the whole run. The last
 * answer is kept, so a cold run shows it at once while the new one loads.
 */
export function useWidgetData<T>(key: string, load: (session: Session) => Promise<T>) {
	const state = useAccountData(key, load, [], { interactive: false, budgetMs: WIDGET_BUDGET_MS })
	return {
		...state,
		signedOut: state.error !== undefined && needsSignIn(state.error),
	}
}

/**
 * The action that fixes a card that couldn't load: "Sign in" when the sign-in
 * has ended, "Try Again" for anything else. A failed sign-in throws, so
 * Raycast shows why instead of the card staying as it was.
 */
export function WidgetFixAction({
	error,
	signedOut,
	revalidate,
}: {
	error: unknown
	signedOut: boolean
	revalidate: () => void
}) {
	if (signedOut) {
		return (
			<Action
				title="Sign in to 53°"
				icon={Icon.Person}
				onAction={async () => {
					await signIn()
					revalidate()
				}}
			/>
		)
	}
	if (error) {
		return <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
	}
	return null
}

/**
 * The card's empty state: signed out, failed, or nothing to show, with the
 * reasons organizations were left out when that's why it's empty.
 */
export function WidgetEmptyState({
	error,
	signedOut,
	empty,
	notes,
}: {
	error: unknown
	signedOut: boolean
	empty: string
	notes: readonly OrgNote[]
}) {
	if (signedOut) {
		return <Widget.EmptyState title="Signed out of 53°" subtitle="Sign in to see your organizations here." />
	}
	if (error) {
		return <Widget.EmptyState title="Couldn't load" subtitle={messageOf(error)} />
	}
	return <Widget.EmptyState title={empty} subtitle={notes.map((note) => note.message).join(" ") || undefined} />
}
