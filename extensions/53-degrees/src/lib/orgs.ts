/**
 * Which of the person's organizations a view can read, and why the rest
 * can't. The server says why in words to show (an organization with no plan,
 * a guest, a feature their role or plan doesn't include); views show those
 * words where the content would have been, and never hide an organization
 * without saying so.
 */
import type { FeatureKey, Org } from "../api/types"

/** Why one organization's content isn't shown. */
export type OrgNote = { org: Org; message: string }

const FEATURE_NAMES: Record<FeatureKey, string> = {
	tasks: "Tasks",
	ideas: "Brain Space",
	contacts: "Contacts",
	deals: "Deals",
	missions: "Mission Control",
	meetings: "Meetings",
	newsletters: "Newsletters",
	chat: "Chat",
	notifications: "Notifications",
	ai: "Raycast AI",
}

/**
 * Why `org` can't be used for every one of `features`, or `null` when it
 * can. The server's own message comes first; the fallback is for an older
 * server that leaves it out.
 */
export function unavailableMessage(org: Org, features: readonly FeatureKey[] = []): string | null {
	if (!org.available) {
		return org.message ?? `Raycast isn't available in ${org.name}.`
	}
	for (const feature of features) {
		const state = org.features[feature]
		if (!state?.available) {
			return state?.message ?? `${FEATURE_NAMES[feature]} isn't available in ${org.name}.`
		}
	}
	return null
}

/**
 * Splits the organizations into those a view can read for `features` and a
 * note for each of the others, in the order the server listed them.
 */
export function partitionOrgs(
	orgs: readonly Org[],
	features: readonly FeatureKey[] = []
): { ready: Org[]; notes: OrgNote[] } {
	const ready: Org[] = []
	const notes: OrgNote[] = []
	for (const org of orgs) {
		const message = unavailableMessage(org, features)
		if (message) {
			notes.push({ org, message })
		} else {
			ready.push(org)
		}
	}
	return { ready, notes }
}

/**
 * The organization a form starts on: the one used last if it's still among
 * `orgs`, otherwise the first.
 */
export function pickDefaultOrg(orgs: readonly Org[], lastUsedId: string | null | undefined): Org | undefined {
	return orgs.find((org) => org.id === lastUsedId) ?? orgs[0]
}

/**
 * Finds an organization by what a person (or Raycast AI) called it: its id,
 * slug or name, ignoring case. Only an exact match counts, so "Acme" never
 * picks "Acme Consulting".
 */
export function findOrg(orgs: readonly Org[], name: string | undefined): Org | undefined {
	const wanted = name?.trim().toLowerCase()
	if (!wanted) return undefined
	return (
		orgs.find((org) => org.id === name?.trim()) ??
		orgs.find((org) => org.slug.toLowerCase() === wanted) ??
		orgs.find((org) => org.name.toLowerCase() === wanted)
	)
}

/** What a write confirmation kept: the organization it showed, for which write, and when. */
export type ConfirmedOrg = { feature: FeatureKey; input: string; orgId: string; at: number }

// How long a confirmation keeps its organization. An approval can come long
// after the confirmation was shown, and it must still write where that
// confirmation said: never fall back to whatever the default is by then.
// Declined confirmations never reach their tool, so the list is pruned by age
// and size rather than kept forever.
const KEEP_MS = 7 * 24 * 60 * 60_000
const MAX_KEPT = 50

// How long an unanswered confirmation makes its tool refuse a write that
// doesn't match it. Past this, a write with no match is taken as one the
// person lets run without asking.
const PENDING_MS = 10 * 60_000

function keptConfirmations(stored: string | null | undefined, now: number): ConfirmedOrg[] {
	if (!stored) return []
	try {
		const parsed: unknown = JSON.parse(stored)
		if (!Array.isArray(parsed)) return []
		return (parsed as ConfirmedOrg[]).filter(
			(entry) => typeof entry?.orgId === "string" && typeof entry.at === "number" && now - entry.at < KEEP_MS
		)
	} catch {
		return []
	}
}

/**
 * The stored confirmations with `entry` added. Each write keeps its own
 * entry, keyed by feature and exact input, so a second confirmation shown
 * before the first tool runs doesn't replace the first one's organization.
 */
export function addConfirmation(stored: string | null | undefined, entry: ConfirmedOrg): string {
	const rest = keptConfirmations(stored, entry.at).filter(
		(other) => !(other.feature === entry.feature && other.input === entry.input)
	)
	return JSON.stringify([...rest, entry].slice(-MAX_KEPT))
}

/** What a write tool finds among the stored confirmations. */
export type TakenConfirmation = {
	/** The organization its confirmation showed, when there is one for this write. */
	orgId: string | undefined
	/** Whether a confirmation for this feature was shown in the last ten minutes, matched or not. */
	pending: boolean
	/** The confirmations to keep, without this write's. */
	rest: string
}

/**
 * Takes this write's confirmation: the one for the same feature and exactly
 * the same input, however long ago it was shown. `pending` without `orgId` means a confirmation was shown
 * for this feature but not for this input, which the tool must refuse
 * rather than resolve an organization the person never saw.
 */
export function takeConfirmation(
	stored: string | null | undefined,
	feature: FeatureKey,
	input: object,
	now: number
): TakenConfirmation {
	const kept = keptConfirmations(stored, now)
	const key = JSON.stringify(input)
	const match = kept.find((entry) => entry.feature === feature && entry.input === key)
	return {
		orgId: match?.orgId,
		pending: kept.some((entry) => entry.feature === feature && now - entry.at < PENDING_MS),
		rest: JSON.stringify(kept.filter((entry) => entry !== match)),
	}
}
