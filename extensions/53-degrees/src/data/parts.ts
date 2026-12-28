/**
 * Reads that combine several features per organization. Each part is gated by
 * its own feature and fails on its own, so one organization can show its
 * tasks while saying why its meetings aren't there.
 */
import type { FeatureKey, Org } from "../api/types"
import { messageOf, needsSignIn } from "../lib/errors"
import { type OrgNote, unavailableMessage } from "../lib/orgs"
import type { OrgClient } from "../lib/session"

/** An item with the organization it came from. */
export type Tagged<T> = { org: Org; item: T }

/** One feature's answer in one organization, or why there isn't one. */
type Part<T> = { value: T } | { note: string }

export async function part<T>(client: OrgClient, feature: FeatureKey, read: () => Promise<T>): Promise<Part<T>> {
	const message = unavailableMessage(client.org, [feature])
	if (message) return { note: message }
	try {
		return { value: await read() }
	} catch (error) {
		// An ended sign-in ends the whole load, so the view asks to sign in
		// instead of showing the other parts' records under a note.
		if (needsSignIn(error)) throw error
		return { note: messageOf(error) }
	}
}

/** A part's value, or `null` after adding its reason to `notes`. */
export function keep<T>(org: Org, value: Part<T>, notes: OrgNote[]): T | null {
	if ("note" in value) {
		notes.push({ org, message: value.note })
		return null
	}
	return value.value
}
