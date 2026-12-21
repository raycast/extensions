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
export function unavailableMessage(
	org: Org,
	features: readonly FeatureKey[] = []
): string | null {
	if (!org.available) {
		return org.message ?? `Raycast isn't available in ${org.name}.`
	}
	for (const feature of features) {
		const state = org.features[feature]
		if (!state?.available) {
			return (
				state?.message ??
				`${FEATURE_NAMES[feature]} isn't available in ${org.name}.`
			)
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
export function pickDefaultOrg(
	orgs: readonly Org[],
	lastUsedId: string | null | undefined
): Org | undefined {
	return orgs.find((org) => org.id === lastUsedId) ?? orgs[0]
}

/**
 * Finds an organization by what a person (or Raycast AI) called it: its id,
 * slug or name, ignoring case.
 */
export function findOrg(
	orgs: readonly Org[],
	name: string | undefined
): Org | undefined {
	const wanted = name?.trim().toLowerCase()
	if (!wanted) return undefined
	return (
		orgs.find((org) => org.id === name?.trim()) ??
		orgs.find((org) => org.slug.toLowerCase() === wanted) ??
		orgs.find((org) => org.name.toLowerCase() === wanted) ??
		orgs.find((org) => org.name.toLowerCase().includes(wanted))
	)
}
