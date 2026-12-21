import { addIdea } from "../data/records"
import { aiOrg } from "../lib/ai"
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
 * Saves an idea to the person's Brain Space. It's private to them until they
 * share it, so it needs no confirmation.
 */
export default async function brainDumpTool(input: Input) {
	const client = await aiOrg("ideas", input.organization)
	await addIdea(client, input.idea, input.description)
	await rememberOrg(client.org)
	return {
		organization: client.org.name,
		url: client.link("brainSpace", client.org.id),
	}
}
