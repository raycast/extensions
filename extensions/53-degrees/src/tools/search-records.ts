import { search } from "../data/records"
import { aiFanOut, leftOut } from "../lib/ai"
import { kindLabel, searchTarget } from "../lib/records"

type Input = {
	/** Words from what the record is called, such as a person's or deal's name. */
	query: string
}

/**
 * Searches records by name in every organization where Raycast AI is
 * available: tasks, projects, people, companies, deals, proposals and docs.
 */
export default async function searchRecords(input: Input) {
	const result = await aiFanOut([], (client) =>
		search(client, input.query).then((rows) =>
			rows.map((row) => {
				const target = searchTarget(row)
				return {
					title: row.title,
					kind: kindLabel(row.kind),
					organization: client.org.name,
					url: target ? client.link(target.entity, target.id) : row.url,
				}
			})
		)
	)
	return {
		results: result.results.flatMap(({ data }) => data),
		notSearched: leftOut(result),
	}
}
