import { search } from "../data/records"
import { aiFanOut } from "../lib/ai"
import { mentionUri } from "../lib/mentions"
import { kindLabel } from "../lib/records"

type Input = {
	/** What the person typed after @. */
	query: string
}

type MentionItem = {
	title: string
	uri: string
	description: string
}

// The kinds worth mentioning in a chat about one's work.
const MENTIONABLE = new Set(["person", "company", "deal", "task"])

/** Contacts, deals and tasks to @-mention in Raycast AI. */
export default async function mentionSearch(
	input: Input
): Promise<MentionItem[]> {
	const query = input.query.trim()
	if (!query) return []
	const result = await aiFanOut([], (client) =>
		search(client, query).then((rows) =>
			rows
				.filter((row) => MENTIONABLE.has(row.kind))
				.map((row) => ({
					title: row.title,
					uri: mentionUri(client.org.id, row.id),
					description: `${kindLabel(row.kind)} in ${client.org.name}`,
				}))
		)
	)
	return result.results.flatMap(({ data }) => data)
}
