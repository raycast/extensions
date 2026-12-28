import { Icon, LaunchType, launchCommand, MenuBarExtra, open, showHUD } from "@raycast/api"
import type { ChatRoom, Notification } from "./api/types"
import type { Tagged } from "./data/parts"
import { roomName, roomTarget } from "./data/records"
import { loadUnread, type Unread } from "./data/unread"
import { useAccountData } from "./hooks/use-account-data"
import { signIn } from "./lib/auth"
import { messageOf, needsSignIn } from "./lib/errors"
import type { OrgNote } from "./lib/orgs"
import { linkTo } from "./lib/session"
import { menuBarState, menuBarTitle } from "./lib/today"

// The menu lists the newest few; the Notifications command has the rest.
const SHOWN = 8

/**
 * The unread count in the macOS menu bar, refreshed in the background. It
 * never opens a sign-in by itself; "Sign In to 53°" in its menu does.
 */
export default function UnreadMenuBar() {
	const { data, isLoading, error, revalidate } = useAccountData(
		"menu-bar:unread",
		(session) => loadUnread(session, 50),
		[],
		{ interactive: false }
	)
	const signedOut = error !== undefined && needsSignIn(error)
	const state = menuBarState(data, error !== undefined, signedOut)

	return (
		<MenuBarExtra
			icon={{ source: "icon.png" }}
			title={menuBarTitle(data, state)}
			tooltip="53° unread"
			isLoading={isLoading}
		>
			<StatusItem state={state} error={error} reload={revalidate} />
			{data ? <UnreadSections unread={data} /> : null}
			<MenuBarExtra.Section>
				<MenuBarExtra.Item title="Open Notifications" icon={Icon.List} onAction={openNotifications} />
			</MenuBarExtra.Section>
		</MenuBarExtra>
	)
}

// Launching fails when the Notifications command is turned off in Raycast's
// settings; say so instead of doing nothing.
async function openNotifications() {
	try {
		await launchCommand({
			name: "notifications",
			type: LaunchType.UserInitiated,
		})
	} catch {
		await showHUD("Couldn't open Notifications. Check it's turned on in Raycast's settings.")
	}
}

/** The line above the lists: sign in, what went wrong, or all caught up. */
function StatusItem({
	state,
	error,
	reload,
}: {
	state: ReturnType<typeof menuBarState>
	error: unknown
	reload: () => void
}) {
	if (state === "signedOut") {
		return (
			<MenuBarExtra.Item
				title="Sign in to 53°"
				icon={Icon.Person}
				onAction={async () => {
					try {
						await signIn()
						reload()
					} catch (error) {
						await showHUD(`Couldn't sign in. ${messageOf(error)}`)
					}
				}}
			/>
		)
	}
	if (state === "failed") {
		return <MenuBarExtra.Item icon={Icon.Warning} title={messageOf(error)} subtitle="Try again" onAction={reload} />
	}
	if (state === "caughtUp") {
		return <MenuBarExtra.Item title="You're all caught up" />
	}
	return null
}

/** The newest unread notifications and chats, and why any are missing. */
function UnreadSections({ unread }: { unread: Unread }) {
	const subtitle = (name: string) => (unread.multipleOrgs ? name : undefined)
	return (
		<>
			{unread.notifications.length > 0 ? (
				<MenuBarExtra.Section title="Notifications">
					{unread.notifications.slice(0, SHOWN).map((notification) => (
						<NotificationItem
							key={`${notification.org.id}:${notification.item.id}`}
							notification={notification}
							subtitle={subtitle(notification.org.name)}
						/>
					))}
				</MenuBarExtra.Section>
			) : null}
			{unread.rooms.length > 0 ? (
				<MenuBarExtra.Section title="Chats">
					{unread.rooms.slice(0, SHOWN).map((room) => (
						<RoomItem key={`${room.org.id}:${room.item.id}`} room={room} subtitle={subtitle(room.org.name)} />
					))}
				</MenuBarExtra.Section>
			) : null}
			{unread.notes.length > 0 ? (
				<MenuBarExtra.Section title="Not shown">
					{unread.notes.map((note) => (
						<NoteItem key={`${note.org.id}:${note.message}`} note={note} />
					))}
				</MenuBarExtra.Section>
			) : null}
		</>
	)
}

function NotificationItem({
	notification: { org, item },
	subtitle,
}: {
	notification: Tagged<Notification>
	subtitle: string | undefined
}) {
	return (
		<MenuBarExtra.Item
			icon={Icon.Bell}
			title={item.title}
			subtitle={subtitle}
			onAction={() => open(linkTo(org, item.record.type, item.record.id))}
		/>
	)
}

function RoomItem({ room: { org, item }, subtitle }: { room: Tagged<ChatRoom>; subtitle: string | undefined }) {
	const target = roomTarget(org, item)
	return (
		<MenuBarExtra.Item
			icon={item.kind === "dm" ? Icon.Person : Icon.Bubble}
			title={roomName(org, item)}
			subtitle={subtitle}
			onAction={() => open(linkTo(org, target.entity, target.id))}
		/>
	)
}

function NoteItem({ note }: { note: OrgNote }) {
	return <MenuBarExtra.Item icon={Icon.Info} title={note.message} />
}
