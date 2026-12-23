import type { Tool } from "@raycast/api"
import { addIdea } from "../data/records"
import { aiConfirmedOrg, aiConfirmOrg } from "../lib/ai"
import { rememberOrg } from "../lib/session"

type Input = {
	/** The idea, in a few words. */
	idea: string
	/** More detail, as plain text. */
	description?: string
	/**
	 * The organization's name, when the person has more than one and said
	 * which. Leave it out to use the one they used last.
	 */
	organization?: string
}

/**
 * Asks before adding the idea. The organization is resolved here and kept, so
 * the idea goes to the one the confirmation names, or nowhere.
 */
export const confirmation: Tool.Confirmation<Input> = async (input) => ({
	message: "Add this idea to your Brain Space in 53°?",
	info: [
		{ name: "Idea", value: input.idea },
		{ name: "Organization", value: (await aiConfirmOrg("ideas", input)).name },
		{ name: "Description", value: input.description },
	],
})

/**
 * Saves an idea to the person's Brain Space, private to them until they share
 * it, after they confirm it.
 */
export default async function brainDumpTool(input: Input) {
	const client = await aiConfirmedOrg("ideas", input)
	await addIdea(client, input.idea, input.description)
	await rememberOrg(client.org)
	return {
		organization: client.org.name,
		url: client.link("brainSpace", client.org.id),
	}
}
