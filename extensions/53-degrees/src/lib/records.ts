/**
 * What the extension works out from records the API returns: which stage
 * finishes a task, which meeting is next, how a pipeline adds up, how far a
 * Moonshot has come, and where a search result opens. Pure, so the commands,
 * widgets and AI tools share one answer.
 */
import type {
	Deal,
	Meeting,
	MissionDetail,
	Moonshot,
	SearchResult,
	Stage,
} from "../api/types"
import type { GoEntity } from "./urls"

// ── Tasks ──────────────────────────────────────────────────────────────────

/**
 * The stage completing a task moves it to: the first closed stage that isn't
 * a loss, in pipeline order. `null` when the pipeline has none.
 */
export function doneStageId(stages: readonly Stage[]): string | null {
	const closed = [...stages]
		.sort((a, b) => a.order - b.order)
		.filter((stage) => stage.status === "closed")
	return (
		closed.find((stage) => stage.outcome === "won")?.id ??
		closed.find((stage) => stage.outcome !== "lost")?.id ??
		null
	)
}

// ── Meetings ───────────────────────────────────────────────────────────────

/** Confirmed meetings that haven't ended, soonest first. */
export function upcomingMeetings<M extends Meeting>(
	meetings: readonly M[],
	now: Date
): M[] {
	return meetings
		.filter(
			(meeting) =>
				meeting.status === "confirmed" &&
				new Date(meeting.end).getTime() > now.getTime()
		)
		.sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())
}

/** The meeting on now or next, if any. */
export function nextMeeting<M extends Meeting>(
	meetings: readonly M[],
	now: Date
): M | undefined {
	return upcomingMeetings(meetings, now)[0]
}

/** The link that joins a meeting, if it's held online. */
export function joinUrl(meeting: Meeting): string | null {
	if (meeting.location.url) return meeting.location.url
	const value = meeting.location.value?.trim()
	return value && /^https?:\/\//i.test(value) ? value : null
}

// ── Deals ──────────────────────────────────────────────────────────────────

/** The open deals assigned to `memberId`, closing soonest first. */
export function myOpenDeals(
	deals: readonly Deal[],
	memberId: string | null
): Deal[] {
	return sortByCloseDate(
		deals.filter(
			(deal) =>
				deal.outcome === "open" &&
				(memberId === null || deal.assignedTo === memberId)
		)
	)
}

/** Deals by expected close date, those without one last. */
export function sortByCloseDate<D extends Deal>(deals: readonly D[]): D[] {
	const time = (deal: Deal) =>
		deal.deadline ? new Date(deal.deadline).getTime() : Number.POSITIVE_INFINITY
	return [...deals].sort((a, b) => time(a) - time(b))
}

/** One stage of a pipeline, added up. */
type StageTotal = {
	stageId: string
	name: string
	order: number
	value: number
	count: number
}

/**
 * Open deals added up by stage, in pipeline order. Stages with no open deals
 * are left out; a deal in a stage missing from `stages` keeps its own stage
 * name and sorts last.
 */
export function pipelineByStage(
	deals: readonly Deal[],
	stages: readonly Stage[]
): StageTotal[] {
	const byId = new Map(stages.map((stage) => [stage.id, stage]))
	const totals = new Map<string, StageTotal>()
	for (const deal of deals) {
		if (deal.outcome !== "open") continue
		const stage = byId.get(deal.stageId)
		const total = totals.get(deal.stageId) ?? {
			stageId: deal.stageId,
			name: stage?.name ?? deal.stage ?? "No stage",
			order: stage?.order ?? Number.POSITIVE_INFINITY,
			value: 0,
			count: 0,
		}
		total.value += deal.value ?? 0
		total.count += 1
		totals.set(deal.stageId, total)
	}
	return [...totals.values()].sort((a, b) => a.order - b.order)
}

/** Open deals expected to close from now to the end of `weekEnd`. */
export function closingBy<D extends Deal>(
	deals: readonly D[],
	now: Date,
	weekEnd: Date
): D[] {
	const start = new Date(now)
	start.setHours(0, 0, 0, 0)
	return sortByCloseDate(
		deals.filter((deal) => {
			if (deal.outcome !== "open" || !deal.deadline) return false
			const time = new Date(deal.deadline).getTime()
			return time >= start.getTime() && time <= weekEnd.getTime()
		})
	)
}

// ── Mission Control ────────────────────────────────────────────────────────

/**
 * How far a number has come from its baseline to its target, from 0 to 1.
 * Works for numbers meant to fall as well as rise. `null` without a reading
 * or a distance to cover.
 */
export function progress(
	baseline: number,
	target: number,
	current: number | null
): number | null {
	if (current === null || target === baseline) return null
	const fraction = (current - baseline) / (target - baseline)
	return Math.min(1, Math.max(0, fraction))
}

/** How far the Moonshot has come. */
export function moonshotProgress(moonshot: Moonshot): number | null {
	return progress(
		moonshot.baselineValue,
		moonshot.targetValue,
		moonshot.currentValue
	)
}

/** The live Missions on the roadmap, at most three, in roadmap order. */
export function liveMissions<M extends { state: string }>(
	missions: readonly M[]
): M[] {
	return missions.filter((mission) => mission.state === "live").slice(0, 3)
}

/**
 * How far a Mission has come: its first number's progress, or, when it has
 * no reading yet, the share of its projects that are closed.
 */
export function missionProgress(mission: MissionDetail): number | null {
	for (const measure of mission.measures) {
		const fraction = progress(measure.baseline, measure.target, measure.current)
		if (fraction !== null) return fraction
	}
	return mission.projectsTotal > 0
		? mission.projectsClosed / mission.projectsTotal
		: null
}

const MISSION_STATES: Record<string, string> = {
	waiting: "Waiting",
	eligible: "Ready to launch",
	live: "Live",
	achieved: "Achieved",
	aborted: "Aborted",
}

/** A Mission's state in words. */
export function missionStateLabel(state: string): string {
	return MISSION_STATES[state] ?? state
}

// ── Search ─────────────────────────────────────────────────────────────────

const SEARCH_ENTITIES: Record<string, GoEntity> = {
	task: "tasks",
	project: "projects",
	person: "contacts",
	company: "contacts",
	deal: "deals",
	doc: "docs",
	proposal: "proposals",
}

/**
 * Where a search result opens through `/go`: its entity and record id, read
 * from its `kind:id` search id. `null` for a kind `/go` doesn't open, so the
 * caller falls back to the result's own URL.
 */
export function searchTarget(
	result: SearchResult
): { entity: GoEntity; id: string } | null {
	const separator = result.id.indexOf(":")
	const id = separator >= 0 ? result.id.slice(separator + 1) : result.id
	const entity = SEARCH_ENTITIES[result.kind]
	return entity && id ? { entity, id } : null
}

const KIND_NAMES: Record<string, string> = {
	task: "Task",
	project: "Project",
	person: "Person",
	company: "Company",
	deal: "Deal",
	doc: "Doc",
	proposal: "Proposal",
}

/** A search result's kind in words. */
export function kindLabel(kind: string): string {
	return KIND_NAMES[kind] ?? kind
}
