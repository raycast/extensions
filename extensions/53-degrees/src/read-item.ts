import { fetchRecord } from "./data/records"
import { aiOrg } from "./lib/ai"
import { parseMentionUri } from "./lib/mentions"
import { searchTarget } from "./lib/records"

type Input = {
	/** A record's address, as Mention Search gave it. */
	uri: string
}

/**
 * Reads a mentioned record whole for Raycast AI: its fields as JSON, and the
 * link that opens it in 53°.
 */
export default async function readItem(input: Input) {
	const parsed = parseMentionUri(input.uri)
	if (!parsed) throw new Error("That isn't a 53° record.")
	const client = await aiOrg("ai", parsed.orgId)
	const record = await fetchRecord(client, parsed.searchId)
	const kind = parsed.searchId.split(":")[0] ?? ""
	const target = searchTarget({ ...record, id: parsed.searchId, kind })
	const url = target ? client.link(target.entity, target.id) : record.url
	return {
		mimeType: "text/markdown",
		text: [
			`# ${record.title}`,
			`${client.org.name} · [Open in 53°](${url})`,
			"```json",
			record.text,
			"```",
		].join("\n\n"),
	}
}
