import {
	Action,
	ActionPanel,
	Color,
	Icon,
	Keyboard,
	List,
	showToast,
	Toast,
} from "@raycast/api"
import type { Org, PlannedTask } from "./api/types"
import { MeetingActions } from "./components/meeting-actions"
import {
	ErrorEmptyView,
	NotesEmptyView,
	NotesSection,
	OpenActions,
	orgTag,
} from "./components/shared"
import { UnreadList } from "./components/unread-list"
import { type MyDay as Day, loadMyDay } from "./data/my-day"
import type { Tagged } from "./data/parts"
import { completeTask } from "./data/tasks"
import { useOrgData } from "./hooks/use-org-data"
import { formatTime, formatWhen } from "./lib/dates"
import { messageOf } from "./lib/errors"
import { plural } from "./lib/format"
import { actIn, linkTo } from "./lib/session"
import {
	hasMyDayContent,
	notificationsLine,
	unreadTotal,
	withTaskDone,
} from "./lib/today"

type Mutate = ReturnType<typeof useOrgData<Day, []>>["mutate"]

/** Today across every organization: tasks, the next meeting, what's unread. */
export default function MyDay() {
	const { data, isLoading, error, revalidate, mutate } = useOrgData(
		"my-day",
		(session) => loadMyDay(session, new Date()),
		[]
	)
	const multiple = data?.multipleOrgs ?? false
	const notes = data?.notes ?? []

	return (
		<List isLoading={isLoading}>
			{error && !data ? (
				<ErrorEmptyView error={error} onRetry={revalidate} />
			) : (
				<NotesEmptyView
					title="Nothing planned today"
					description="Plan tasks into today on your Planner in 53° and they'll show here."
					notes={notes}
				/>
			)}
			<NextMeetingSection day={data} multiple={multiple} />
			<List.Section title="Planned Today">
				{(data?.tasks ?? []).map((task) => (
					<PlannedTaskItem
						key={`${task.org.id}:${task.item.id}`}
						task={task}
						multiple={multiple}
						mutate={mutate}
						onRefresh={revalidate}
					/>
				))}
			</List.Section>
			<UnreadSection day={data} />
			{hasMyDayContent(data) ? <NotesSection notes={notes} /> : null}
		</List>
	)
}

/** The next meeting, when there is one. */
function NextMeetingSection({
	day,
	multiple,
}: {
	day: Day | undefined
	multiple: boolean
}) {
	if (!day?.meeting) return null
	const { org, item } = day.meeting
	return (
		<List.Section title="Next Meeting">
			<List.Item
				icon={{ source: Icon.Calendar, tintColor: Color.Blue }}
				title={item.title}
				subtitle={item.guest.name ?? item.guest.email}
				accessories={[
					...orgTag(org, multiple),
					{ text: formatWhen(item.start, new Date()) },
				]}
				actions={
					<ActionPanel>
						<MeetingActions org={org} meeting={item} />
					</ActionPanel>
				}
			/>
		</List.Section>
	)
}

/** One task planned today, with Complete while it's open. */
function PlannedTaskItem({
	task,
	multiple,
	mutate,
	onRefresh,
}: {
	task: Tagged<PlannedTask>
	multiple: boolean
	mutate: Mutate
	onRefresh: () => void
}) {
	const { org, item } = task
	const time = item.plannedStart
		? [{ text: formatTime(item.plannedStart) }]
		: []
	return (
		<List.Item
			icon={
				item.done
					? { source: Icon.CheckCircle, tintColor: Color.Green }
					: Icon.Circle
			}
			title={item.title}
			accessories={[...orgTag(org, multiple), ...time]}
			actions={
				<ActionPanel>
					{item.done ? null : (
						<CompleteTaskAction org={org} taskId={item.id} mutate={mutate} />
					)}
					<OpenActions url={linkTo(org, "tasks", item.id)} />
					<Action
						title="Refresh"
						icon={Icon.ArrowClockwise}
						shortcut={Keyboard.Shortcut.Common.Refresh}
						onAction={onRefresh}
					/>
				</ActionPanel>
			}
		/>
	)
}

/** Completes a task, ticking it straight away and undoing that on failure. */
function CompleteTaskAction({
	org,
	taskId,
	mutate,
}: {
	org: Org
	taskId: string
	mutate: Mutate
}) {
	async function complete() {
		const toast = await showToast({
			style: Toast.Style.Animated,
			title: "Completing task",
		})
		try {
			await mutate(
				actIn(org).then((client) => completeTask(client, taskId)),
				{ optimisticUpdate: (day) => withTaskDone(day, org.id, taskId) }
			)
			toast.style = Toast.Style.Success
			toast.title = "Task completed"
		} catch (failure) {
			toast.style = Toast.Style.Failure
			toast.title = "Couldn't complete the task"
			toast.message = messageOf(failure)
		}
	}
	return (
		<Action title="Complete Task" icon={Icon.CheckCircle} onAction={complete} />
	)
}

/** One line for everything unread, opening the full list. */
function UnreadSection({ day }: { day: Day | undefined }) {
	if (!day || unreadTotal(day) === 0) return null
	return (
		<List.Section title="Unread">
			<List.Item
				icon={Icon.Bell}
				title={notificationsLine(day)}
				subtitle={plural(day.rooms.length, "chat")}
				actions={
					<ActionPanel>
						<Action.Push
							title="Show Unread"
							icon={Icon.Bell}
							target={<UnreadList />}
						/>
					</ActionPanel>
				}
			/>
		</List.Section>
	)
}
