import { openDeals } from "../data/records"
import { aiFanOut, leftOut } from "../lib/ai"
import { sortByCloseDate } from "../lib/records"

type Input = {
	/** "mine" for the person's own open deals (the default), or "all". */
	scope?: "mine" | "all"
	/** Only deals whose name contains this. */
	search?: string
}

/**
 * Open deals in every organization where Raycast AI is available, closing
 * soonest first, with stage, value and expected close date. Values are
 * amounts in each organization's own currency.
 */
export default async function listDeals(input: Input) {
	const wanted = input.search?.trim().toLowerCase()
	const result = await aiFanOut(["deals"], async (client) =>
		(await openDeals(client, input.scope !== "all"))
			.filter((deal) => !wanted || deal.name.toLowerCase().includes(wanted))
			.map((deal) => ({ ...deal, client }))
	)
	const deals = sortByCloseDate(result.results.flatMap(({ data }) => data))
	return {
		deals: deals.map(({ client, ...deal }) => ({
			id: deal.id,
			name: deal.name,
			stage: deal.stage,
			value: deal.value,
			expectedCloseDate: deal.deadline,
			priority: deal.priority,
			organization: client.org.name,
			url: client.link("deals", deal.id),
		})),
		notIncluded: leftOut(result),
	}
}
