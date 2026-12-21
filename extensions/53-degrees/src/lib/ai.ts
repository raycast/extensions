/**
 * How Raycast AI tools reach 53°: as the person, through every organization
 * where Raycast AI is available (Landing), with `X-53-Via: ai` on each call so
 * the server applies its agent rules. When no organization allows it, the
 * tool fails with the server's own reasons, which Raycast AI passes on.
 */
import type { FeatureKey, Org } from "../api/types"
import { findOrg, partitionOrgs } from "./orgs"
import {
	defaultOrg,
	type FanOut,
	fanOut,
	type OrgClient,
	openSession,
	orgClient,
	type Session,
} from "./session"

// Never interactive: Raycast runs the mention search and the resource
// provider in the background (root search refreshes them), and a sign-in
// started there replaces the one the person is finishing in their browser,
// so it never completes. Signed out, a tool fails with "Sign in to 53° to
// continue." and the person signs in from any 53° command.
function aiSession(): Promise<Session> {
	return openSession({ interactive: false, via: "ai" })
}

function refusal(messages: string[]): Error {
	return new Error(
		messages.join(" ") || "You aren't in any organization on 53° yet."
	)
}

/**
 * Runs a read in every organization where Raycast AI and `features` are
 * available. Fails with the reasons when none could answer.
 */
export async function aiFanOut<T>(
	features: readonly FeatureKey[],
	read: (client: OrgClient) => Promise<T>
): Promise<FanOut<T>> {
	const result = await fanOut(await aiSession(), ["ai", ...features], read)
	if (result.results.length === 0) {
		throw refusal(result.notes.map((note) => note.message))
	}
	return result
}

/**
 * The one organization a write goes to: the one named, or the one used
 * last. Fails with the reasons when none can take it.
 */
export async function aiOrg(
	feature: FeatureKey,
	name: string | undefined
): Promise<OrgClient> {
	const session = await aiSession()
	const { ready, notes } = partitionOrgs(session.orgs, ["ai", feature])
	let org: Org | undefined
	if (name?.trim()) {
		org = findOrg(ready, name)
		if (!org) {
			const named = findOrg(session.orgs, name)
			const reason = notes.find((note) => note.org.id === named?.id)?.message
			throw new Error(
				reason ??
					`There's no organization called "${name}". Yours are: ${ready.map((o) => o.name).join(", ")}.`
			)
		}
	} else {
		org = await defaultOrg(ready)
	}
	if (!org) throw refusal(notes.map((note) => note.message))
	return orgClient(session, org)
}

/**
 * Notes for a tool's answer: what was left out and why, so the AI can say
 * so rather than present a partial answer as the whole.
 */
export function leftOut(result: FanOut<unknown>): string[] {
	return result.notes.map((note) => note.message)
}
