import {
	Action,
	ActionPanel,
	Color,
	Icon,
	LaunchType,
	launchCommand,
	Widget,
} from "@raycast/api"
import type { Meeting, PlannedTask } from "../api/types"
import { loadMyDay } from "../data/my-day"
import type { Tagged } from "../data/parts"
import type { Unread } from "../data/unread"
import { formatTime, formatWhen } from "../lib/dates"
import { countLabel } from "../lib/format"
import type { OrgNote } from "../lib/orgs"
import { joinUrl } from "../lib/records"
import { linkTo } from "../lib/session"
import { openPlanned, unreadBreakdown, unreadTotal } from "../lib/today"
import { SignInWidgetAction, useWidgetData, WidgetEmptyState } from "./shared"

// A card shows twelve items at most: the meeting, the unread line and the
// tasks share them, with room left for a note.
const MAX_TASKS = 8

function openCommand(name: string) {
	return launchCommand({ name, type: LaunchType.UserInitiated })
}

/**
 * Today at a glance: the next meeting, the tasks planned today that aren't
 * done, and what's unread, across every organization.
 */
export default function MyDayWidget() {
	const { data, isLoading, error, signedOut, revalidate } = useWidgetData(
		"widget:my-day",
		(session) => loadMyDay(session, new Date())
	)
	const multiple = data?.multipleOrgs ?? false
	const tasks = openPlanned(data, MAX_TASKS)
	const unread = data && unreadTotal(data) > 0 ? data : undefined
	// Notes go last, and only under content, so they never push it off the card.
	const shown = Boolean(data?.meeting) || tasks.length > 0 || Boolean(unread)
	const notes = shown ? (data?.notes ?? []) : []

	return (
		<Widget.List
			isLoading={isLoading}
			layout={Widget.List.Layout.Rows}
			actions={
				<ActionPanel>
					{signedOut ? <SignInWidgetAction onSignedIn={revalidate} /> : null}
					<OpenMyDayAction />
				</ActionPanel>
			}
		>
			{data?.meeting ? (
				<MeetingRow meeting={data.meeting} multiple={multiple} />
			) : null}
			{tasks.map((task) => (
				<TaskRow
					key={`${task.org.id}:${task.item.id}`}
					task={task}
					multiple={multiple}
				/>
			))}
			{unread ? <UnreadRow unread={unread} /> : null}
			{notes.map((note) => (
				<NoteRow key={`note:${note.org.id}:${note.message}`} note={note} />
			))}
			<WidgetEmptyState
				error={error}
				signedOut={signedOut}
				empty="Nothing planned today"
				notes={data?.notes ?? []}
			/>
		</Widget.List>
	)
}

// The organization's name on a row, when the person is in more than one.
function orgName(name: string, multiple: boolean) {
	return multiple ? [{ text: name }] : []
}

function OpenMyDayAction() {
	return (
		<Action
			title="Open My Day"
			icon={Icon.List}
			onAction={() => openCommand("my-day")}
		/>
	)
}

/** The next meeting, with Join and Copy Link when it has a call link. */
function MeetingRow({
	meeting,
	multiple,
}: {
	meeting: Tagged<Meeting>
	multiple: boolean
}) {
	const { org, item } = meeting
	const join = joinUrl(item)
	return (
		<Widget.List.Item
			id="meeting"
			icon={{ source: Icon.Calendar, tintColor: Color.Blue }}
			title={item.title}
			subtitle={formatWhen(item.start, new Date())}
			accessories={orgName(org.name, multiple)}
			actions={
				<ActionPanel>
					{join ? (
						<Action.OpenInBrowser
							title="Join Meeting"
							icon={Icon.Video}
							url={join}
						/>
					) : null}
					<Action.OpenInBrowser
						title="Open in 53°"
						url={linkTo(org, "meetingBookings", item.id)}
					/>
					{join ? (
						<Action.CopyToClipboard title="Copy Meeting Link" content={join} />
					) : null}
				</ActionPanel>
			}
		/>
	)
}

function TaskRow({
	task,
	multiple,
}: {
	task: Tagged<PlannedTask>
	multiple: boolean
}) {
	const { org, item } = task
	return (
		<Widget.List.Item
			id={`task:${org.id}:${item.id}`}
			icon={Icon.Circle}
			title={item.title}
			subtitle={item.plannedStart ? formatTime(item.plannedStart) : undefined}
			accessories={orgName(org.name, multiple)}
			actions={
				<ActionPanel>
					<Action.OpenInBrowser
						title="Open in 53°"
						url={linkTo(org, "tasks", item.id)}
					/>
					<OpenMyDayAction />
				</ActionPanel>
			}
		/>
	)
}

function UnreadRow({ unread }: { unread: Unread }) {
	return (
		<Widget.List.Item
			id="unread"
			icon={{ source: Icon.Bell, tintColor: Color.Orange }}
			title={`${countLabel(unreadTotal(unread), unread.moreNotifications)} unread`}
			subtitle={unreadBreakdown(unread)}
			actions={
				<ActionPanel>
					<Action
						title="Open Notifications"
						icon={Icon.Bell}
						onAction={() => openCommand("notifications")}
					/>
				</ActionPanel>
			}
		/>
	)
}

function NoteRow({ note }: { note: OrgNote }) {
	return <Widget.List.Item icon={Icon.Info} title={note.message} />
}
