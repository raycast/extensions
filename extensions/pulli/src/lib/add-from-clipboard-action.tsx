import { Action, Clipboard, Icon, launchCommand, LaunchType, showToast, Toast } from "@raycast/api";
import { showErrorToast } from "./error-toast";

/// Hands the clipboard to Add Fetch, which owns validation and every toast
/// after this point.
async function addFromClipboard(): Promise<void> {
	try {
		const source = (await Clipboard.readText())?.trim();
		if (!source) {
			await showToast({
				style: Toast.Style.Failure,
				title: "Nothing to add",
				message: "Copy a URL or magnet link first.",
			});
			return;
		}
		await launchCommand({ name: "add-fetch", type: LaunchType.UserInitiated, arguments: { source } });
	} catch (error) {
		await showErrorToast(error);
	}
}

export function AddFromClipboardAction() {
	return <Action title="Add Fetch from Clipboard" icon={Icon.Clipboard} onAction={addFromClipboard} />;
}
