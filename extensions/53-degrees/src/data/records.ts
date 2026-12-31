/**
 * The reads and quick writes behind the commands, widgets and AI tools, each
 * for one organization. {@link fanOut} runs them across all of them.
 */
import type {
	ChatRoom,
	Created,
	Deal,
	FetchedRecord,
	ListOf,
	Meeting,
	Member,
	MissionDetail,
	Moonshot,
	Notification,
	Org,
	Page,
	Project,
	SearchResult,
	SearchResults,
	Stage,
} from "../api/types"
import { ApiError } from "../lib/errors"
import type { OrgNote } from "../lib/orgs"
import { liveMissions, missionProgress, moonshotProgress, myOpenDeals, upcomingMeetings } from "../lib/records"
import type { FanOut, OrgClient } from "../lib/session"
import { myMemberId, stages } from "./org-cache"
import { allPages } from "./pages"

// ── Meetings ───────────────────────────────────────────────────────────────

/** The person's meetings that haven't ended, soonest first. */
export async function upcoming(client: OrgClient, now: Date): Promise<Meeting[]> {
	const { data } = await client.get<ListOf<Meeting>>("/meetings", {
		view: "upcoming",
	})
	return upcomingMeetings(data, now)
}

// ── Unread ─────────────────────────────────────────────────────────────────

/** The person's unread notifications, newest first: one page. */
export function unreadNotifications(client: OrgClient, limit = 100): Promise<Page<Notification>> {
	return client.get<Page<Notification>>("/notifications", {
		read: false,
		limit,
	})
}

export function markNotificationRead(client: OrgClient, id: string): Promise<unknown> {
	return client.patch(`/notifications/${encodeURIComponent(id)}`, {
		read: true,
	})
}

/**
 * Marks every unread notification in the organization read, not only the
 * ones on screen. One request: the server sweeps them in batches, so a long
 * backlog doesn't spend the person's request allowance.
 */
export function markAllNotificationsRead(client: OrgClient): Promise<unknown> {
	return client.post("/notifications/read-all")
}

/** The rooms and DMs with messages the person hasn't read. */
export async function unreadRooms(client: OrgClient): Promise<ChatRoom[]> {
	const { data } = await client.get<ListOf<ChatRoom>>("/chat/rooms")
	return data.filter((room) => room.unread)
}

/** The general room's id is the organization's own. */
function isGeneral(org: Org, room: ChatRoom): boolean {
	return room.id === org.id
}

export function roomName(org: Org, room: ChatRoom): string {
	if (room.name) return room.name
	return isGeneral(org, room) ? "General" : "Direct message"
}

/** Where a room opens through `/go`: the general room is the organization's. */
export function roomTarget(org: Org, room: ChatRoom): { entity: "org" | "room"; id: string } {
	return { entity: isGeneral(org, room) ? "org" : "room", id: room.id }
}

export function markRoomRead(client: OrgClient, room: ChatRoom): Promise<unknown> {
	return client.post("/chat/read", {
		channelType: roomTarget(client.org, room).entity,
		channelId: room.id,
	})
}

// ── Deals ──────────────────────────────────────────────────────────────────

/** Open deals, only the person's own with `mine`, closing soonest first. */
export async function openDeals(client: OrgClient, mine: boolean): Promise<Deal[]> {
	const [deals, memberId] = await Promise.all([
		allPages<Deal>(client, "/deals"),
		mine ? myMemberId(client) : Promise.resolve(null),
	])
	if (mine && !memberId) return []
	return myOpenDeals(deals, mine ? memberId : null)
}

export function dealStages(client: OrgClient): Promise<Stage[]> {
	return stages(client, "deals")
}

export function getDeal(client: OrgClient, id: string): Promise<Deal> {
	return client.get<Deal>(`/deals/${encodeURIComponent(id)}`)
}

// ── Mission Control ────────────────────────────────────────────────────────

type MissionSummary = {
	mission: MissionDetail
	captain: string | null
	progress: number | null
}

type MissionControl = {
	moonshot: Moonshot
	progress: number | null
	missions: MissionSummary[]
}

/**
 * The Moonshot and up to three live Missions with their captains. `null` when
 * the organization has no Moonshot, or the person has no access to it.
 */
export async function missionControl(client: OrgClient): Promise<MissionControl | null> {
	let moonshot: Moonshot
	try {
		moonshot = await client.get<Moonshot>("/moonshot")
	} catch (error) {
		if (error instanceof ApiError && error.code === "not_found") return null
		throw error
	}
	const live = liveMissions(moonshot.missions)
	const [details, members] = await Promise.all([
		Promise.all(live.map((mission) => client.get<MissionDetail>(`/missions/${encodeURIComponent(mission.id)}`))),
		live.some((mission) => mission.captainId)
			? client.get<ListOf<Member>>("/members").then(({ data }) => data)
			: Promise.resolve([]),
	])
	const names = new Map(members.map((member) => [member.id, member.name]))
	return {
		moonshot,
		progress: moonshotProgress(moonshot),
		missions: details.map((mission) => ({
			mission,
			captain: mission.captainId ? (names.get(mission.captainId) ?? null) : null,
			progress: missionProgress(mission),
		})),
	}
}

/**
 * Splits Mission Control's answers into the organizations with a Moonshot to
 * show and a note for each without one, alongside the fan-out's own notes.
 */
export function withMoonshots(result: FanOut<MissionControl | null>): {
	controls: { org: Org; control: MissionControl }[]
	notes: OrgNote[]
} {
	const controls: { org: Org; control: MissionControl }[] = []
	const notes = [...result.notes]
	for (const { org, data } of result.results) {
		if (data) {
			controls.push({ org, control: data })
		} else {
			notes.push({
				org,
				message: `${org.name} has no Moonshot you can see yet.`,
			})
		}
	}
	return { controls, notes }
}

// ── Capture ────────────────────────────────────────────────────────────────

export function addIdea(client: OrgClient, title: string, description?: string): Promise<Created> {
	return client.post<Created>("/ideas", {
		title: title.trim(),
		description: description?.trim() || undefined,
	})
}

type NewPerson = {
	firstName: string
	lastName: string
	email: string
	title?: string
	phone?: string
	link?: { type: string; url: string } | null
	notes?: string
}

export function savePerson(client: OrgClient, person: NewPerson): Promise<Created> {
	return client.post<Created>("/people", {
		firstName: person.firstName.trim(),
		lastName: person.lastName.trim(),
		email: person.email.trim(),
		title: person.title?.trim() || undefined,
		phone: person.phone?.trim() || undefined,
		links: person.link ? [person.link] : undefined,
		notes: person.notes?.trim() || undefined,
		source: "Raycast",
	})
}

/** The projects a task can be added to. */
export function projects(client: OrgClient): Promise<Project[]> {
	return allPages<Project>(client, "/projects")
}

// ── Search ─────────────────────────────────────────────────────────────────

export async function search(client: OrgClient, query: string): Promise<SearchResult[]> {
	const { results } = await client.get<SearchResults>("/search", { query })
	return results
}

/** One search result whole, by its `kind:id`. */
export function fetchRecord(client: OrgClient, searchId: string): Promise<FetchedRecord> {
	return client.get<FetchedRecord>(`/fetch/${encodeURIComponent(searchId)}`)
}
