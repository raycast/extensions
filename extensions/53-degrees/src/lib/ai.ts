/**
 * How Raycast AI tools reach 53°: as the person, through every organization
 * where Raycast AI is available (Landing), with `X-53-Via: ai` on each call so
 * the server applies its agent rules. When no organization allows it, the
 * tool fails with the server's own reasons, which Raycast AI passes on.
 */
import { LocalStorage } from "@raycast/api"
import type { FeatureKey, Org } from "../api/types"
import { addConfirmation, findOrg, partitionOrgs, takeConfirmation } from "./orgs"
import { defaultOrg, type FanOut, fanOut, type OrgClient, openSession, orgClient, type Session } from "./session"

// Never interactive: Raycast runs the mention search and the resource
// provider in the background (root search refreshes them), and a sign-in
// started there replaces the one the person is finishing in their browser,
// so it never completes. Signed out, a tool fails with "Sign in to 53° to
// continue." and the person signs in from any 53° command.
function aiSession(): Promise<Session> {
	return openSession({ interactive: false, via: "ai" })
}

function refusal(messages: string[]): Error {
	return new Error(messages.join(" ") || "You aren't in any organization on 53° yet.")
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
export async function aiOrg(feature: FeatureKey, name: string | undefined): Promise<OrgClient> {
	const session = await aiSession()
	const { ready, notes } = partitionOrgs(session.orgs, ["ai", feature])
	let org: Org | undefined
	if (name?.trim()) {
		org = findOrg(ready, name)
		if (!org) {
			const named = findOrg(session.orgs, name)
			const reason = notes.find((note) => note.org.id === named?.id)?.message
			throw new Error(
				reason ?? `There's no organization called "${name}". Yours are: ${ready.map((o) => o.name).join(", ")}.`
			)
		}
	} else {
		org = await defaultOrg(ready)
	}
	if (!org) throw refusal(notes.map((note) => note.message))
	return orgClient(session, org)
}

// The organizations write confirmations showed, one entry per write (see
// `addConfirmation`), until each write's tool takes its own.
const CONFIRMED_ORGS_KEY = "ai-confirmed-orgs"

// Reading and rewriting the list one call at a time, so two confirmations
// shown together don't each write back a list without the other.
let confirmations: Promise<unknown> = Promise.resolve()
function serially<T>(step: () => Promise<T>): Promise<T> {
	const next = confirmations.then(step, step)
	confirmations = next.catch(() => undefined)
	return next
}

/**
 * For a write tool's confirmation: the organization the write will go to,
 * kept so the tool writes there and nowhere else ({@link aiConfirmedOrg}).
 */
export async function aiConfirmOrg(feature: FeatureKey, input: { organization?: string }): Promise<Org> {
	const { org } = await aiOrg(feature, input.organization)
	await serially(async () => {
		const stored = await LocalStorage.getItem<string>(CONFIRMED_ORGS_KEY)
		const entry = { feature, input: JSON.stringify(input), orgId: org.id, at: Date.now() }
		await LocalStorage.setItem(CONFIRMED_ORGS_KEY, addConfirmation(stored, entry))
	})
	return org
}

/**
 * For a write tool: the organization its own confirmation showed, however
 * long the person took to approve it. When that
 * one can no longer take the write, or a confirmation for this tool is
 * waiting but none matches this write, it fails rather than pick another, so
 * nothing lands where the person didn't confirm. Only when no confirmation
 * was shown at all (the person lets the tool run without asking) does it
 * resolve the organization as {@link aiOrg} does.
 */
export async function aiConfirmedOrg(feature: FeatureKey, input: { organization?: string }): Promise<OrgClient> {
	const { orgId, pending } = await serially(async () => {
		const stored = await LocalStorage.getItem<string>(CONFIRMED_ORGS_KEY)
		const taken = takeConfirmation(stored, feature, input, Date.now())
		await LocalStorage.setItem(CONFIRMED_ORGS_KEY, taken.rest)
		return taken
	})
	if (orgId) return aiOrg(feature, orgId)
	if (pending) {
		throw new Error(
			"This doesn't match what you confirmed, so nothing was saved. Ask again to see it before it's saved."
		)
	}
	return aiOrg(feature, input.organization)
}

/**
 * Notes for a tool's answer: what was left out and why, so the AI can say
 * so rather than present a partial answer as the whole.
 */
export function leftOut(result: FanOut<unknown>): string[] {
	return result.notes.map((note) => note.message)
}
