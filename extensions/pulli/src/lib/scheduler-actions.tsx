import { Action, Color, Icon, type Keyboard, showToast, Toast } from "@raycast/api";
import { match } from "ts-pattern";
import { getSchedulerSettingsURL } from "./flavor";
import type { Scheduler, SchedulerMode, SchedulerStatus } from "./generated/v1.generated";
import { openPulliURL } from "./open-pulli-action";
import { setSchedulerMode } from "./pulli-client";
import { runAction } from "./run-action";
import { gateOf, hasClearableOverride } from "./scheduler-copy";

export function schedulerStatusColor(status: SchedulerStatus): Color {
	return match(status)
		.with("active", () => Color.Green)
		.with("force_active", () => Color.Blue)
		.with("sleep", () => Color.SecondaryText)
		.with("force_sleep", () => Color.Orange)
		.exhaustive();
}

function forceMode(mode: SchedulerMode, title: string, onChanged: () => void) {
	return runAction(async () => {
		await setSchedulerMode(mode);
		await showToast({ style: Toast.Style.Success, title });
	}, onChanged);
}

export function ForceSchedulerAction({
	status,
	onChanged,
	shortcut,
}: {
	status: SchedulerStatus;
	onChanged: () => void;
	shortcut?: Keyboard.Shortcut;
}) {
	if (gateOf(status).isActive) {
		return (
			<Action
				title="Force Sleep"
				icon={Icon.Moon}
				shortcut={shortcut}
				onAction={() => forceMode("sleep", "Scheduler forced to sleep", onChanged)}
			/>
		);
	}
	return (
		<Action
			title="Force Active"
			icon={Icon.Play}
			shortcut={shortcut}
			onAction={() => forceMode("active", "Scheduler forced active", onChanged)}
		/>
	);
}

export function FollowScheduleAction({
	status,
	onChanged,
	shortcut,
}: {
	status: Scheduler;
	onChanged: () => void;
	shortcut?: Keyboard.Shortcut;
}) {
	if (!hasClearableOverride(status)) return null;
	return (
		<Action
			title="Follow Schedule"
			icon={Icon.Calendar}
			shortcut={shortcut}
			onAction={() => forceMode("auto", "Scheduler follows your schedule", onChanged)}
		/>
	);
}

export function OpenSchedulerPreferencesAction({ shortcut }: { shortcut?: Keyboard.Shortcut }) {
	return (
		<Action
			title="Open Scheduler Preferences"
			icon={Icon.Gear}
			shortcut={shortcut}
			onAction={() => openPulliURL(getSchedulerSettingsURL())}
		/>
	);
}
