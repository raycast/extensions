/**
 * What's unread across every organization: notifications and chats. My Day,
 * the Notifications command and the menu bar all read it from here.
 */
import type { ChatRoom, Notification } from "../api/types"
import type { OrgNote } from "../lib/orgs"
import { fanOut, type Session } from "../lib/session"
import { keep, part, type Tagged } from "./parts"
import { unreadNotifications, unreadRooms } from "./records"

export type Unread = {
	notifications: Tagged<Notification>[]
	/** Whether some organization had more than one page unread. */
	moreNotifications: boolean
	rooms: Tagged<ChatRoom>[]
	notes: OrgNote[]
	multipleOrgs: boolean
}

export async function loadUnread(
	session: Session,
	pageSize = 50
): Promise<Unread> {
	const { results, notes, multipleOrgs } = await fanOut(
		session,
		[],
		async (client) => {
			const [notifications, rooms] = await Promise.all([
				part(client, "notifications", () =>
					unreadNotifications(client, pageSize)
				),
				part(client, "chat", () => unreadRooms(client)),
			])
			return { notifications, rooms }
		}
	)
	const unread: Unread = {
		notifications: [],
		moreNotifications: false,
		rooms: [],
		notes: [...notes],
		multipleOrgs,
	}
	for (const { org, data } of results) {
		const page = keep(org, data.notifications, unread.notes)
		if (page) {
			for (const item of page.data) unread.notifications.push({ org, item })
			unread.moreNotifications ||= page.nextCursor !== null
		}
		for (const item of keep(org, data.rooms, unread.notes) ?? []) {
			unread.rooms.push({ org, item })
		}
	}
	unread.notifications.sort((a, b) => b.item.at.localeCompare(a.item.at))
	return unread
}
