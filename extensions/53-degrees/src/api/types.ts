/**
 * The 53° API's shapes, written out by hand for only the fields this
 * extension reads. The extension ships on its own in Raycast's public
 * repository, so it can't import the monorepo's contracts;
 * `types.contract.test.ts` holds these to them instead, and fails when a
 * response the server sends no longer fits what is written here.
 */

/** The areas holding records the extension lists and creates. */
type RecordFeature = "tasks" | "ideas" | "contacts" | "deals" | "missions" | "meetings"

/** The areas Raycast can be refused in, one by one, for an organization. */
export type FeatureKey = RecordFeature | "newsletters" | "chat" | "notifications" | "ai"

/** Whether something can be used, and, when it can't, why in words to show. */
type Availability = {
	available: boolean
	message: string | null
}

/**
 * One organization the signed-in person belongs to. `available: false` means
 * Raycast can't be used there at all; `message` says why.
 */
export type Org = {
	id: string
	name: string
	slug: string
	role: string
	available: boolean
	message: string | null
	features: Record<FeatureKey, Availability>
}

/** What every error answers with. `message` is written for people. */
export type ApiErrorCode =
	| "unauthorised"
	| "forbidden"
	| "not_found"
	| "plan_feature"
	| "plan_limit"
	| "rate_limited"
	| "invalid_request"
	| "conflict"
	| "internal"

export type ApiErrorBody = {
	error: { code: ApiErrorCode; message: string }
}

/** A list with no pages. */
export type ListOf<T> = { data: T[] }

/** One page of a list. */
export type Page<T> = { data: T[]; nextCursor: string | null }

/** What a write that makes something returns. */
export type Created = { id: string }

export type Priority = "urgent" | "high" | "medium" | "low" | "none"

/** Who the token acts for in one organization. */
export type Me = {
	organisation: { id: string; name: string; slug: string }
	you: {
		/** Their member id: what tasks and records are assigned to. */
		id: string
		name: string
		email: string
		role: string | null
	} | null
}

export type Member = {
	id: string
	name: string
	email: string
}

export type Stage = {
	id: string
	name: string
	status: "open" | "closed"
	outcome: "open" | "won" | "lost"
	order: number
}

export type Task = {
	id: string
	title: string
	stageId: string
	stage: string | null
	priority: Priority
	assignedTo: string | null
	dueDate: string | null
}

/** A task planned into a slot on the person's Planner. */
export type PlannedTask = {
	id: string
	title: string
	stageId: string
	done: boolean
	plannedStart: string | null
	plannedEnd: string | null
}

export type Project = {
	id: string
	name: string
}

export type Deal = {
	id: string
	name: string
	stageId: string
	stage: string | null
	outcome: "open" | "won" | "lost"
	priority: Priority
	value: number | null
	/** The expected close date. */
	deadline: string | null
	assignedTo: string | null
}

export type Person = {
	id: string
	name: string
	email: string | null
}

export type Idea = {
	id: string
	title: string
}

type Mission = {
	id: string
	title: string
	outcome: string
	state: "waiting" | "eligible" | "live" | "achieved" | "aborted"
	captainId: string | null
	projectsClosed: number
	projectsTotal: number
}

type MissionMeasure = {
	unit: string
	baseline: number
	target: number
	current: number | null
}

export type MissionDetail = Mission & {
	measures: MissionMeasure[]
}

export type Moonshot = {
	id: string
	title: string
	baselineValue: number
	targetValue: number
	currentValue: number | null
	unit: string
	targetDate: string
	missions: Mission[]
}

export type Meeting = {
	id: string
	title: string
	start: string
	end: string
	status: "confirmed" | "canceled"
	guest: { email: string; name: string | null }
	location: { label: string; value: string | null; url: string | null }
	host: { id: string; name: string | null }
}

export type Notification = {
	id: string
	kind: string
	title: string
	body: string | null
	by: { id: string; name: string | null } | null
	/** The record it's about: `type` is the `/go` entity that opens it. */
	record: { type: string; id: string }
	read: boolean
	at: string
}

export type ChatRoom = {
	id: string
	kind: "room" | "dm"
	name: string | null
	unread: boolean
}

export type SearchResult = {
	/** Its kind and id, as `deal:…`. */
	id: string
	title: string
	kind: string
	url: string
}

export type SearchResults = { results: SearchResult[] }

export type FetchedRecord = {
	id: string
	title: string
	/** The record, as JSON. */
	text: string
	url: string
}
