/**
 * The decisions My Day, its widget and the unread menu bar make about the
 * summary they show, kept out of the views so they can be tested without
 * Raycast: what counts as unread, what to say about it, and how a task looks
 * once it's completed.
 */
import type { MyDay } from "../data/my-day"
import type { Unread } from "../data/unread"
import { countLabel, plural } from "./format"

type UnreadParts = Pick<Unread, "notifications" | "rooms" | "moreNotifications">

/** Unread notifications and chats together. */
export function unreadTotal(unread: UnreadParts): number {
	return unread.notifications.length + unread.rooms.length
}

/** "3 notifications", or "50+ notifications" when there were more pages. */
export function notificationsLine(unread: UnreadParts): string {
	const count = unread.notifications.length
	return `${countLabel(count, unread.moreNotifications)} ${count === 1 ? "notification" : "notifications"}`
}

/** "2 notifications · 1 chat": the widget's breakdown of what's unread. */
export function unreadBreakdown(unread: UnreadParts): string {
	return `${plural(unread.notifications.length, "notification")} · ${plural(unread.rooms.length, "chat")}`
}

/** Whether My Day has anything to list, so its notes show under it. */
export function hasMyDayContent(day: MyDay | undefined): boolean {
	if (!day) return false
	return day.tasks.length > 0 || day.meeting !== null || unreadTotal(day) > 0
}

/** The day with one task marked done: the optimistic update on Complete. */
export function withTaskDone(
	day: MyDay | undefined,
	orgId: string,
	taskId: string
): MyDay | undefined {
	if (!day) return day
	return {
		...day,
		tasks: day.tasks.map((task) =>
			task.org.id === orgId && task.item.id === taskId
				? { ...task, item: { ...task.item, done: true } }
				: task
		),
	}
}

/** The tasks planned today that aren't done, at most `max` of them. */
export function openPlanned(
	day: MyDay | undefined,
	max: number
): MyDay["tasks"] {
	return (day?.tasks ?? []).filter(({ item }) => !item.done).slice(0, max)
}

/** The menu bar states that have an unread count to show. */
type MenuBarCounted = "caughtUp" | "unread"

/** What the unread menu bar shows in its menu, besides the lists. */
export type MenuBarState = "signedOut" | "failed" | "loading" | MenuBarCounted

/** Which state the menu bar is in, from its data and its last error. */
export function menuBarState(
	unread: UnreadParts | undefined,
	failed: boolean,
	signedOut: boolean
): MenuBarState {
	if (signedOut) return "signedOut"
	if (!unread) return failed ? "failed" : "loading"
	return unreadTotal(unread) > 0 ? "unread" : "caughtUp"
}

/** The count beside the menu bar icon: nothing when there's nothing unread. */
export function menuBarTitle(
	unread: UnreadParts | undefined,
	state: MenuBarState
): string | undefined {
	if (state !== "unread" || !unread) return undefined
	return countLabel(unreadTotal(unread), unread.moreNotifications)
}
