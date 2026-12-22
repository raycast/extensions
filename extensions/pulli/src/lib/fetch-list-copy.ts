import type { PulliGatePurpose } from "./pulli-gate";

/// Fetches or files this build of the extension can't read, from a newer Pulli.
export function unreadableCopy(count: number, what: "fetch" | "file" = "fetch"): string {
	const rows = count === 1 ? `1 ${what}` : `${count} ${what === "fetch" ? "fetches" : "files"}`;
	return `${rows} can't be shown. Update the Pulli extension in Raycast.`;
}

/// The failure title for a list of files, on the screen and in the poll toast.
export const FILES_LOAD_FAILED_TITLE = "Couldn't load files";

export function listErrorCopy(purpose: PulliGatePurpose): { title: string; fallback: string } {
	if (purpose === "fileList") {
		return { title: FILES_LOAD_FAILED_TITLE, fallback: "Pulli did not return the files" };
	}
	return { title: "Couldn't load fetches", fallback: "Pulli did not return fetches." };
}
