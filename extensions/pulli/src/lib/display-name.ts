export function firstNonblank(...values: Array<string | null | undefined>): string | undefined {
	for (const value of values) {
		const trimmed = value?.trim();
		if (trimmed) return trimmed;
	}
	return undefined;
}

/// Strips credentials, query parameters, fragments, and magnet tracker passkeys
/// so unresolved fetch URLs never leak signed tokens or secrets into rows or AI tools.
function sanitizeUrlFallback(raw: string): string {
	const trimmed = raw.trim();
	if (!trimmed) return raw;
	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol === "magnet:") {
			return firstNonblank(parsed.searchParams.get("dn")) ?? "Magnet link";
		}
		if (parsed.host) {
			return parsed.pathname === "/" ? parsed.host : `${parsed.host}${parsed.pathname}`;
		}
		return firstNonblank(parsed.pathname) ?? parsed.protocol.replace(/:$/, "");
	} catch {
		return trimmed.replace(/[?#].*$/, "");
	}
}

/// The name a fetch's rows and tools show. Pulli sends an empty file name
/// until it has resolved one.
export function fetchName({ filename, url }: { filename: string; url: string }): string {
	return firstNonblank(filename) ?? sanitizeUrlFallback(url);
}
