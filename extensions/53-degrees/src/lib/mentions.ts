/**
 * The address of a record Raycast AI can mention: which organization it's in
 * and its search id (`deal:…`). The resource provider reads it back to fetch
 * the record, so the two sides share this one format.
 */
const SCHEME = "fifty-three:"

export function mentionUri(orgId: string, searchId: string): string {
	return `${SCHEME}//${encodeURIComponent(orgId)}/${encodeURIComponent(searchId)}`
}

export function parseMentionUri(
	uri: string
): { orgId: string; searchId: string } | null {
	if (!uri.startsWith(`${SCHEME}//`)) return null
	const [orgId, searchId, ...rest] = uri.slice(SCHEME.length + 2).split("/")
	if (!orgId || !searchId || rest.length > 0) return null
	return {
		orgId: decodeURIComponent(orgId),
		searchId: decodeURIComponent(searchId),
	}
}
