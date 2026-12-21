/**
 * Reads a whole list by following its pages. The deal and task lists can't
 * filter by open or by owner on the server, so a view that wants "my open
 * deals" has to see every deal: stopping after the newest few pages would
 * hide older open work behind newer closed work.
 */
import type { Page } from "../api/types"
import type { OrgClient } from "../lib/session"
import type { Query } from "../lib/urls"

const PAGE_SIZE = 100

// A runaway loop guard, not a limit anyone should meet: 5,000 records.
const MAX_PAGES = 50

/** Every item of the list at `path`, page after page. */
export async function allPages<T>(
	client: Pick<OrgClient, "get">,
	path: string,
	query: Query = {}
): Promise<T[]> {
	const items: T[] = []
	let cursor: string | undefined
	for (let page = 0; page < MAX_PAGES; page++) {
		const result = await client.get<Page<T>>(path, {
			...query,
			limit: PAGE_SIZE,
			cursor,
		})
		items.push(...result.data)
		if (!result.nextCursor) break
		cursor = result.nextCursor
	}
	return items
}
