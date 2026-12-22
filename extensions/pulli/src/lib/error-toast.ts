import { open, showToast, Toast } from "@raycast/api";
import { getConnectedAppsURL } from "./flavor";
import { isNotListening, PulliError, type PulliErrorCode } from "./pulli-error";

// Maps a thrown error from any Pulli call site to a Raycast toast. Keep the
// titles short — Raycast crops to ~40 chars at the top of the screen — and
// leave the actionable hint to the error's own message.

const TITLES: Partial<Record<PulliErrorCode, string>> = {
	not_running: "Pulli isn't listening",
	timeout: "Pulli timed out",
	transport: "Couldn't reach Pulli",
	protocol: "Bad response from Pulli",
	capability_unsupported: "Update Pulli",
	api_version_unsupported: "Version mismatch",
};

/// Lands on the switch that makes Pulli listen, opening Pulli if it's closed.
const OPEN_SETTINGS: Toast.ActionOptions = {
	title: "Open Preferences",
	onAction: () => open(getConnectedAppsURL()),
};

export async function showErrorToast(error: unknown): Promise<void> {
	if (error instanceof PulliError) {
		const title = TITLES[error.code] ?? "Pulli rejected the request";
		await showToast({
			style: Toast.Style.Failure,
			title,
			message: error.message,
			...(isNotListening(error) && { primaryAction: OPEN_SETTINGS }),
		});
		return;
	}

	await showToast({
		style: Toast.Style.Failure,
		title: "Unexpected error",
		message: error instanceof Error ? error.message : String(error),
	});
}
