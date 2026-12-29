/**
 * Days and times as the person sees them: in their own time zone, since a
 * planner's "today" and a task's due date are local days.
 */

/** A local day as `YYYY-MM-DD`. */
export function isoDay(date: Date): string {
	const month = String(date.getMonth() + 1).padStart(2, "0")
	const day = String(date.getDate()).padStart(2, "0")
	return `${date.getFullYear()}-${month}-${day}`
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * A date or timestamp from the API as a `Date`. A bare `YYYY-MM-DD` (a close
 * date, a Moonshot's target date) is a calendar day, so it's read as local
 * midnight: `new Date` would read it as UTC midnight, which is the day before
 * for anyone west of UTC. A full timestamp keeps its own time zone.
 */
export function parseDay(value: string): Date {
	const match = DATE_ONLY.exec(value)
	if (!match) return new Date(value)
	return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
}

/** The start and end of the local day `now` falls in, as ISO 8601. */
export function dayRange(now: Date): { from: string; to: string } {
	const start = new Date(now)
	start.setHours(0, 0, 0, 0)
	const end = new Date(now)
	end.setHours(23, 59, 59, 999)
	return { from: start.toISOString(), to: end.toISOString() }
}

/** The end of the local week `now` falls in: Sunday, just before midnight. */
export function endOfWeek(now: Date): Date {
	const end = new Date(now)
	end.setDate(end.getDate() + ((7 - end.getDay()) % 7))
	end.setHours(23, 59, 59, 999)
	return end
}

/** The quick due dates the Create Task command offers as an argument. */
export type DueChoice = "today" | "tomorrow" | "next-week"

/** A quick due date as a day: next week means next Monday. */
export function dueDateFor(choice: DueChoice, now: Date): Date {
	const due = new Date(now)
	due.setHours(0, 0, 0, 0)
	if (choice === "tomorrow") {
		due.setDate(due.getDate() + 1)
	} else if (choice === "next-week") {
		due.setDate(due.getDate() + ((8 - due.getDay()) % 7 || 7))
	}
	return due
}

function sameDay(a: Date, b: Date): boolean {
	return isoDay(a) === isoDay(b)
}

const TIME = new Intl.DateTimeFormat("en-US", {
	hour: "numeric",
	minute: "2-digit",
})
const DAY = new Intl.DateTimeFormat("en-US", {
	weekday: "short",
	month: "short",
	day: "numeric",
})

/**
 * A day relative to today: "Today", "Tomorrow" or "Mon, Mar 3". Takes a
 * timestamp or a bare date ({@link parseDay}).
 */
export function formatDay(iso: string, now: Date): string {
	const date = parseDay(iso)
	const tomorrow = new Date(now)
	tomorrow.setDate(tomorrow.getDate() + 1)
	if (sameDay(date, now)) return "Today"
	if (sameDay(date, tomorrow)) return "Tomorrow"
	return DAY.format(date)
}

/** When something starts: "Today at 2:30 PM". */
export function formatWhen(iso: string, now: Date): string {
	return `${formatDay(iso, now)} at ${TIME.format(new Date(iso))}`
}

/** A time of day alone: "2:30 PM". */
export function formatTime(iso: string): string {
	return TIME.format(new Date(iso))
}
