import {
	Action,
	ActionPanel,
	Icon,
	Keyboard,
	List,
	showToast,
	Toast,
} from "@raycast/api"
import {
	markNotificationRead,
	markRoomRead,
	roomName,
	roomTarget,
} from "../data/records"
import { loadUnread, type Unread } from "../data/unread"
import { useOrgData } from "../hooks/use-org-data"
import { formatWhen } from "../lib/dates"
import { messageOf } from "../lib/errors"
import { countLabel } from "../lib/format"
import { actIn, linkTo } from "../lib/session"
import {
	ErrorEmptyView,
	NotesEmptyView,
	NotesSection,
	OpenActions,
	orgTag,
} from "./shared"

/**
 * Unread notifications and chats across every organization, with mark as
 * read. Opening one in 53° marks it read there too.
 */
export function UnreadList() {
	const { data, isLoading, error, revalidate, mutate } = useOrgData(
		"unread",
		(session) => loadUnread(session, 100),
		[]
	)
	const now = new Date()

	async function markRead(
		label: string,
		write: () => Promise<unknown>,
		update: (current: Unread) => Unread
	) {
		const toast = await showToast({ style: Toast.Style.Animated, title: label })
		try {
			await mutate(write(), {
				optimisticUpdate: (current) => (current ? update(current) : current),
			})
			toast.style = Toast.Style.Success
			toast.title = "Marked as read"
		} catch (failure) {
			toast.style = Toast.Style.Failure
			toast.title = "Couldn't mark as read"
			toast.message = messageOf(failure)
		}
	}

	const notifications = data?.notifications ?? []
	const rooms = data?.rooms ?? []
	const multiple = data?.multipleOrgs ?? false

	return (
		<List isLoading={isLoading} searchBarPlaceholder="Filter unread">
			{error && !data ? (
				<ErrorEmptyView error={error} onRetry={revalidate} />
			) : (
				<NotesEmptyView
					title="You're all caught up"
					notes={data?.notes ?? []}
				/>
			)}
			<List.Section
				title="Notifications"
				subtitle={countLabel(
					notifications.length,
					data?.moreNotifications ?? false
				)}
			>
				{notifications.map(({ org, item }) => {
					const url = linkTo(org, item.record.type, item.record.id)
					return (
						<List.Item
							key={`${org.id}:${item.id}`}
							icon={Icon.Bell}
							title={item.title}
							subtitle={item.body ?? item.by?.name ?? undefined}
							accessories={[
								...orgTag(org, multiple),
								{ text: formatWhen(item.at, now), tooltip: item.at },
							]}
							actions={
								<ActionPanel>
									<OpenActions url={url} />
									<Action
										title="Mark as Read"
										icon={Icon.CheckCircle}
										shortcut={{
											macOS: { modifiers: ["cmd", "shift"], key: "r" },
											Windows: { modifiers: ["ctrl", "shift"], key: "r" },
										}}
										onAction={() =>
											markRead(
												"Marking as read",
												async () =>
													markNotificationRead(await actIn(org), item.id),
												(current) => ({
													...current,
													notifications: current.notifications.filter(
														(n) => n.item.id !== item.id
													),
												})
											)
										}
									/>
									<Action
										title="Mark All as Read"
										icon={Icon.CheckList}
										onAction={() =>
											markRead(
												"Marking all as read",
												() =>
													Promise.all(
														notifications.map(async (n) =>
															markNotificationRead(
																await actIn(n.org),
																n.item.id
															)
														)
													),
												(current) => ({ ...current, notifications: [] })
											)
										}
									/>
									<Action
										title="Refresh"
										icon={Icon.ArrowClockwise}
										shortcut={Keyboard.Shortcut.Common.Refresh}
										onAction={revalidate}
									/>
								</ActionPanel>
							}
						/>
					)
				})}
			</List.Section>
			<List.Section title="Chats" subtitle={String(rooms.length)}>
				{rooms.map(({ org, item }) => {
					const target = roomTarget(org, item)
					return (
						<List.Item
							key={`${org.id}:${item.id}`}
							icon={item.kind === "dm" ? Icon.Person : Icon.Bubble}
							title={roomName(org, item)}
							accessories={orgTag(org, multiple)}
							actions={
								<ActionPanel>
									<OpenActions url={linkTo(org, target.entity, target.id)} />
									<Action
										title="Mark as Read"
										icon={Icon.CheckCircle}
										shortcut={{
											macOS: { modifiers: ["cmd", "shift"], key: "r" },
											Windows: { modifiers: ["ctrl", "shift"], key: "r" },
										}}
										onAction={() =>
											markRead(
												"Marking as read",
												async () => markRoomRead(await actIn(org), item),
												(current) => ({
													...current,
													rooms: current.rooms.filter(
														(r) =>
															!(r.org.id === org.id && r.item.id === item.id)
													),
												})
											)
										}
									/>
								</ActionPanel>
							}
						/>
					)
				})}
			</List.Section>
			{notifications.length + rooms.length > 0 ? (
				<NotesSection notes={data?.notes ?? []} />
			) : null}
		</List>
	)
}
