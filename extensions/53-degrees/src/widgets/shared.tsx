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

/**
 * Loads a widget's data with the stored sign-in, never opening one (see
 * {@link useAccountData}). The last answer is kept, so a cold run shows it at
 * once while the new one loads.
 */
export function useWidgetData<T>(
	key: string,
	load: (session: Session) => Promise<T>
) {
	const state = useAccountData(key, load, [], { interactive: false })
	return {
		...state,
		signedOut: state.error !== undefined && needsSignIn(state.error),
	}
}

export function SignInWidgetAction({ onSignedIn }: { onSignedIn: () => void }) {
	return (
		<Action
			title="Sign in to 53°"
			icon={Icon.Person}
			onAction={async () => {
				try {
					await signIn()
					onSignedIn()
				} catch {
					// Closing the sign-in leaves the card as it was.
				}
			}}
		/>
	)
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
		return (
			<Widget.EmptyState
				title="Signed out of 53°"
				subtitle="Sign in to see your organizations here."
			/>
		)
	}
	if (error) {
		return (
			<Widget.EmptyState title="Couldn't load" subtitle={messageOf(error)} />
		)
	}
	return (
		<Widget.EmptyState
			title={empty}
			subtitle={notes.map((note) => note.message).join(" ") || undefined}
		/>
	)
}
