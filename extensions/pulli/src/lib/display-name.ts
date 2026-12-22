export function firstNonblank(...values: Array<string | null | undefined>): string | undefined {
	for (const value of values) {
		const trimmed = value?.trim();
		if (trimmed) return trimmed;
	}
	return undefined;
}

/// The name a fetch's rows and tools show. Pulli sends an empty file name
/// until it has resolved one.
export function fetchName({ filename, url }: { filename: string; url: string }): string {
	return firstNonblank(filename) ?? url;
}
