/**
 * The pieces every list view shares: the sign-in prompt, the error state, the
 * notes saying why an organization's content isn't shown, the organization
 * tag on each item, and the open and copy actions.
 */
import {
	Action,
	environment,
	Icon,
	Keyboard,
	List,
	showToast,
	Toast,
} from "@raycast/api"
import type { Org } from "../api/types"
import { signIn } from "../lib/auth"
import { messageOf, needsSignIn } from "../lib/errors"
import type { OrgNote } from "../lib/orgs"

// The error and its cause in one line, for a developer: never shown on the
// Store build.
function developerDetail(error: unknown): string {
	if (!(error instanceof Error)) return String(error)
	const cause = error.cause instanceof Error ? error.cause.message : error.cause
	return cause ? `${error.message}: ${String(cause)}` : error.message
}

/** Signs in from a button the person pressed, then reloads the view. */
function SignInAction({ onSignedIn }: { onSignedIn: () => void }) {
	return (
		<Action
			title="Sign in to 53°"
			icon={Icon.Person}
			onAction={async () => {
				try {
					await signIn()
					onSignedIn()
				} catch (error) {
					// While developing, the real cause goes to the `ray develop`
					// terminal and the toast; people on the Store build only ever see
					// our own sentence.
					if (environment.isDevelopment) {
						console.error("Sign-in failed", error)
					}
					await showToast({
						style: Toast.Style.Failure,
						title: "Couldn't sign in",
						message: environment.isDevelopment
							? `${messageOf(error)} (${developerDetail(error)})`
							: messageOf(error),
					})
				}
			}}
		/>
	)
}

/**
 * What a list shows when its load failed: a sign-in prompt when the sign-in
 * ended, otherwise the message and a way to try again.
 */
export function ErrorEmptyView({
	error,
	onRetry,
}: {
	error: unknown
	onRetry: () => void
}) {
	if (needsSignIn(error)) {
		return (
			<List.EmptyView
				icon={Icon.Person}
				title="Sign in to 53°"
				description="Connect your 53° account to see your organizations here."
				actions={<SignInAction onSignedIn={onRetry} />}
			/>
		)
	}
	return (
		<List.EmptyView
			icon={Icon.Warning}
			title="Couldn't load from 53°"
			description={messageOf(error)}
			actions={
				<Action
					title="Try Again"
					icon={Icon.ArrowClockwise}
					onAction={onRetry}
				/>
			}
		/>
	)
}

/**
 * Why some organizations' content isn't in the list, one line each, under
 * the content: the footnote of a view that otherwise has items.
 */
export function NotesSection({ notes }: { notes: readonly OrgNote[] }) {
	if (notes.length === 0) return null
	return (
		<List.Section title="Not shown">
			{notes.map((note) => (
				<List.Item
					key={`${note.org.id}:${note.message}`}
					icon={Icon.Info}
					title={note.message}
					accessories={[{ tag: note.org.name }]}
				/>
			))}
		</List.Section>
	)
}

/**
 * What an empty list says. When organizations were left out, their reasons
 * are the description, so an empty view never hides why it's empty.
 */
export function NotesEmptyView({
	title,
	description,
	notes,
}: {
	title: string
	description?: string
	notes: readonly OrgNote[]
}) {
	const reasons = notes.map((note) => note.message).join("\n")
	return (
		<List.EmptyView
			icon={Icon.Tray}
			title={title}
			description={[description, reasons].filter(Boolean).join("\n\n")}
		/>
	)
}

/** The organization tag on an item, when the person belongs to several. */
export function orgTag(org: Org, multipleOrgs: boolean): List.Item.Accessory[] {
	return multipleOrgs ? [{ tag: org.name }] : []
}

/** Opens a record in the browser, through `/go`, and copies its link. */
export function OpenActions({ url }: { url: string }) {
	return (
		<>
			<Action.OpenInBrowser title="Open in 53°" url={url} />
			<Action.CopyToClipboard
				title="Copy Link"
				content={url}
				shortcut={Keyboard.Shortcut.Common.Copy}
			/>
		</>
	)
}
