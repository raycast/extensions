import { Action, ActionPanel, Icon, launchCommand, LaunchType } from "@raycast/api";
import { showErrorToast } from "./error-toast";
import { getConnectedAppsURL } from "./flavor";
import { OpenPulliAction, openPulliURL } from "./open-pulli-action";
import { isNotListening } from "./pulli-error";

export type PulliCommandName = "show-fetches" | "show-finished" | "scheduler";

const COMMAND_ACTION_META: Record<PulliCommandName, { title: string; icon: Icon }> = {
	"show-fetches": { title: "Show Fetches", icon: Icon.List },
	"show-finished": { title: "Show Finished", icon: Icon.CheckCircle },
	scheduler: { title: "Open Scheduler", icon: Icon.Clock },
};

export function LaunchPulliCommandAction({ name }: { name: PulliCommandName }) {
	const { title, icon } = COMMAND_ACTION_META[name];
	return (
		<Action
			title={title}
			icon={icon}
			onAction={async () => {
				try {
					await launchCommand({ name, type: LaunchType.UserInitiated });
				} catch (error) {
					await showErrorToast(error);
				}
			}}
		/>
	);
}

export function WidgetOfflineActions({ error, onRefresh }: { error: unknown; onRefresh: () => void }) {
	return (
		<ActionPanel>
			{isNotListening(error) && (
				<Action title="Open Preferences" icon={Icon.Gear} onAction={() => openPulliURL(getConnectedAppsURL())} />
			)}
			<OpenPulliAction />
			<Action title="Refresh" icon={Icon.ArrowClockwise} onAction={onRefresh} />
		</ActionPanel>
	);
}
