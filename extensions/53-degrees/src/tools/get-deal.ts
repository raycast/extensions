import { getDeal } from "../data/records"
import { aiFanOut } from "../lib/ai"
import { ApiError } from "../lib/errors"

type Input = {
	/** The deal's id, as List Deals or Search Records gave it. */
	id: string
}

/**
 * One deal by its id, with its stage, value and expected close date. Ids are
 * unique across organizations, so it looks in each one where Raycast AI is
 * available.
 */
export default async function getDealTool(input: Input) {
	const result = await aiFanOut(["deals"], async (client) => {
		try {
			const deal = await getDeal(client, input.id)
			return {
				id: deal.id,
				name: deal.name,
				stage: deal.stage,
				outcome: deal.outcome,
				value: deal.value,
				expectedCloseDate: deal.deadline,
				priority: deal.priority,
				organization: client.org.name,
				url: client.link("deals", deal.id),
			}
		} catch (error) {
			if (error instanceof ApiError && error.code === "not_found") return null
			throw error
		}
	})
	const found = result.results.find(({ data }) => data !== null)?.data
	if (!found) {
		throw new Error(
			`There's no deal with the id "${input.id}" that you can see.`
		)
	}
	return found
}
