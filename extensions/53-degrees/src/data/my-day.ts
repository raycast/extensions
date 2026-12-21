/**
 * "My Day" across every organization: today's planned tasks, the next
 * meeting, and what's unread. The command and the widget read the same
 * summary.
 */
import type { Meeting, PlannedTask } from "../api/types"
import { nextMeeting } from "../lib/records"
import { fanOut, type Session } from "../lib/session"
import { keep, part, type Tagged } from "./parts"
import { upcoming } from "./records"
import { plannedToday } from "./tasks"
import { loadUnread, type Unread } from "./unread"

export type MyDay = Unread & {
	tasks: Tagged<PlannedTask>[]
	meeting: Tagged<Meeting> | null
}

/** Everything "My Day" shows, for every organization at once. */
export async function loadMyDay(session: Session, now: Date): Promise<MyDay> {
	const [unread, planned] = await Promise.all([
		loadUnread(session),
		fanOut(session, [], async (client) => {
			const [tasks, meetings] = await Promise.all([
				part(client, "tasks", () => plannedToday(client, now)),
				part(client, "meetings", () => upcoming(client, now)),
			])
			return { tasks, meetings }
		}),
	])

	const notes = [...unread.notes, ...planned.notes]
	const tasks: Tagged<PlannedTask>[] = []
	const meetings: Tagged<Meeting>[] = []
	for (const { org, data } of planned.results) {
		for (const item of keep(org, data.tasks, notes) ?? []) {
			tasks.push({ org, item })
		}
		for (const item of keep(org, data.meetings, notes) ?? []) {
			meetings.push({ org, item })
		}
	}

	const next = nextMeeting(
		meetings.map((tagged) => tagged.item),
		now
	)
	// Not done first, then in the order they're planned.
	tasks.sort(
		(a, b) =>
			Number(a.item.done) - Number(b.item.done) ||
			(a.item.plannedStart ?? "").localeCompare(b.item.plannedStart ?? "")
	)
	return {
		...unread,
		notes,
		tasks,
		meeting: meetings.find((tagged) => tagged.item === next) ?? null,
	}
}
