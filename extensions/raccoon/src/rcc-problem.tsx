import { Action, ActionPanel, Detail, Icon, openExtensionPreferences } from "@raycast/api";
import { RccPathError } from "./find-rcc";

export const REPO_URL = "https://github.com/thousandflowers/Raccoon";

/** Shown when the path chosen in preferences cannot be used: says why, and where to change it. */
export function RccProblem({ error }: { error: RccPathError }) {
	const markdown = [
		"# This Raccoon CLI path does not work",
		"",
		error.message,
		"",
		"Correct the **Raccoon CLI** preference, or clear it: Raccoon then uses the `rcc` you installed, or the copy included in this extension.",
	].join("\n");

	return (
		<Detail
			markdown={markdown}
			actions={
				<ActionPanel>
					<Action title="Set Raccoon CLI Path" icon={Icon.Gear} onAction={openExtensionPreferences} />
					<Action.OpenInBrowser title="Open Raccoon on GitHub" url={REPO_URL} />
				</ActionPanel>
			}
		/>
	);
}
