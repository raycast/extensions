import { Action, Icon, open } from "@raycast/api";
import { showErrorToast } from "./error-toast";
import { getWakeURL } from "./flavor";

/// Opens a Pulli deep-link. A launch that fails says so instead of rejecting
/// into Raycast's `onAction`, which has nowhere to report it.
export async function openPulliURL(url: string): Promise<void> {
	try {
		await open(url);
	} catch (error) {
		await showErrorToast(error);
	}
}

export function OpenPulliAction({ shortcut }: Pick<Action.Props, "shortcut">) {
	return (
		<Action title="Open Pulli" icon={Icon.AppWindow} shortcut={shortcut} onAction={() => openPulliURL(getWakeURL())} />
	);
}
