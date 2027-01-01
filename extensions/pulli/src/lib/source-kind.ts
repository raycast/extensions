export type SourceKind = "http" | "magnet" | "torrent";

export function classifySource(value: string): SourceKind | null {
	if (looksLikeMagnet(value)) return "magnet";
	if (isTorrentPath(value) || isTorrentUrl(value)) return "torrent";
	if (looksLikeHttpUrl(value)) return "http";
	return null;
}

export function isTorrentPath(path: string): boolean {
	if (!path.startsWith("/")) return false;
	return path.toLowerCase().endsWith(".torrent");
}

/** http(s) URL whose last path segment ends in `.torrent` (query ignored). */
export function isTorrentUrl(value: string): boolean {
	try {
		const parsed = new URL(value);
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
		const segments = parsed.pathname.split("/").filter(Boolean);
		const last = segments.at(-1) ?? "";
		return last.toLowerCase().endsWith(".torrent");
	} catch {
		return false;
	}
}

function looksLikeHttpUrl(value: string): boolean {
	try {
		const parsed = new URL(value);
		return parsed.protocol === "http:" || parsed.protocol === "https:";
	} catch {
		return false;
	}
}

function looksLikeMagnet(value: string): boolean {
	return value.length >= 7 && value.slice(0, 7).toLowerCase() === "magnet:";
}
