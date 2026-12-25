import { firstNonblank } from "./display-name";
import type { CollectionSummary } from "./fetch-row-copy";

export function fileListNavigationTitle({ filename }: { filename: string }): string {
	return firstNonblank(filename) ?? "Files";
}

/// A collection's expected count is Pulli's own; the child count stands in when Pulli sent none.
export function emptyCollectionDescription(counts: Pick<CollectionSummary, "expected" | "children">): string {
	return emptyFileListDescription(counts.expected ?? counts.children);
}

/// Pulli's own count is the number a user can check the empty list against.
export function emptyFileListDescription(expected: number | null | undefined): string {
	if (expected != null && expected > 0) {
		return `Pulli lists ${expected} files, but none loaded here`;
	}
	return "No files to show";
}
