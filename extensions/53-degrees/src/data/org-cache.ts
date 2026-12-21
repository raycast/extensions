/**
 * Facts about the person in an organization that rarely change (their member
 * id, the task and deal stages), kept between runs so a widget refresh
 * doesn't spend its share of the rate limit reading them again.
 */
import { Cache } from "@raycast/api"
import type { Me, Stage } from "../api/types"
import type { Query } from "../lib/urls"

// The part of an organization's client this needs. Written out rather than
// imported, as signing in clears this cache and the client depends on it.
type OrgReader = {
	org: { id: string }
	get<T>(path: string, query?: Query): Promise<T>
}

const cache = new Cache({ namespace: "org-facts" })
const ONE_HOUR = 60 * 60 * 1000

type Entry<T> = { at: number; value: T }

async function remembered<T>(key: string, read: () => Promise<T>): Promise<T> {
	const raw = cache.get(key)
	if (raw) {
		try {
			const entry = JSON.parse(raw) as Entry<T>
			if (Date.now() - entry.at < ONE_HOUR) return entry.value
		} catch {
			// A corrupt entry is read again below.
		}
	}
	const value = await read()
	cache.set(key, JSON.stringify({ at: Date.now(), value } satisfies Entry<T>))
	return value
}

/**
 * The person's member id in the organization: what tasks and deals are
 * assigned to. `null` if the server didn't say who they are.
 */
export function myMemberId(client: OrgReader): Promise<string | null> {
	return remembered(`me:${client.org.id}`, async () => {
		const me = await client.get<Me>("/me")
		return me.you?.id ?? null
	})
}

/** A pipeline's stages, in order. */
export function stages(
	client: OrgReader,
	type: "tasks" | "deals"
): Promise<Stage[]> {
	return remembered(`stages:${type}:${client.org.id}`, async () => {
		const { data } = await client.get<{ data: Stage[] }>("/stages", { type })
		return data
	})
}

/** Forgets everything cached, for when the person signs out or in again. */
export function clearOrgCache(): void {
	cache.clear()
}
