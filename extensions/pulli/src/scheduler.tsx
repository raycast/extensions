import { Action, ActionPanel, Color, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { match } from "ts-pattern";
import { getSchedulerSettingsURL } from "./lib/flavor";
import type {
	Scheduler,
	SchedulerMode,
	SchedulerSettings,
	SchedulerStatus,
	UpdateSchedulerConfig,
} from "./lib/generated/v1.generated";
import { OpenPulliAction, openPulliURL } from "./lib/open-pulli-action";
import { schedulerStatus, setSchedulerMode, updateSchedulerConfig } from "./lib/pulli-client";
import { pulliGate } from "./lib/pulli-gate";
import { runAction } from "./lib/run-action";
import {
	cleanScheduleDescription,
	formatBoundaryTime,
	formatHours,
	formatRetry,
	formatWorkDays,
	gateOf,
	hasClearableOverride,
	labelForStatus,
	nextBoundaryOf,
	schedulerTimeZone,
} from "./lib/scheduler-copy";
import { SchedulerEditForm } from "./lib/scheduler-edit-form";
import { usePoller } from "./lib/use-poller";

// Live list view of Pulli's fetch scheduler gate and saved settings. A forced
// mode is a session-scoped override that the next opposite scheduled boundary
// clears automatically.

const POLL_MS = 4_000;

type PrimaryActionKind = "mode" | "scheduledHours" | "edit" | "preventSleep" | "retryFailed" | "preferences";

export default function SchedulerCommand() {
	const {
		data: status,
		error,
		isLoading,
		refresh,
	} = usePoller(schedulerStatus, {
		activeMs: POLL_MS,
		idleMs: POLL_MS,
		failureTitle: "Failed to read scheduler",
	});

	const gate = pulliGate({ error, onRetry: refresh, purpose: "scheduler" });
	if (gate != null) return gate;

	if (status == null) {
		return (
			<List isLoading={isLoading} searchBarPlaceholder="Pulli Scheduler">
				{!isLoading && (
					<List.EmptyView
						icon={Icon.Clock}
						title="No scheduler status"
						description="Pulli did not return a scheduler snapshot."
						actions={
							<ActionPanel>
								<Action title="Try Again" icon={Icon.ArrowClockwise} onAction={refresh} />
							</ActionPanel>
						}
					/>
				)}
			</List>
		);
	}

	const config = status.config ?? null;

	return (
		<List isLoading={false} searchBarPlaceholder="Pulli Scheduler">
			<List.Section title="Current status">
				<StatusRow status={status} onChanged={refresh} />
			</List.Section>

			{config != null ? (
				<SettingsSection status={status} config={config} onChanged={refresh} />
			) : (
				<List.Section title="Schedule">
					<List.Item
						id="schedule-summary"
						title="Schedule"
						keywords={["schedule", "hours", "window", "preferences"]}
						accessories={[{ text: cleanScheduleDescription(status.work_time_description) }]}
						actions={<SchedulerActionPanel status={status} primary="preferences" onChanged={refresh} />}
					/>
				</List.Section>
			)}
		</List>
	);
}

function StatusRow({ status, onChanged }: { status: Scheduler; onChanged: () => void }) {
	const scheduleOff = status.config?.work_hours_enabled === false;
	const accessories = buildStatusAccessories(status, scheduleOff);
	const subtitle = scheduleOff ? "Manual mode" : gateOf(status.status).isForced ? "Manual override" : undefined;

	return (
		<List.Item
			id="status"
			icon={iconForStatus(status.status)}
			title={labelForStatus(status.status)}
			subtitle={subtitle}
			keywords={["status", "gate", "active", "sleep", "force", "override"]}
			accessories={accessories}
			actions={<SchedulerActionPanel status={status} primary="mode" onChanged={onChanged} />}
		/>
	);
}

function buildStatusAccessories(status: Scheduler, scheduleOff: boolean): List.Item.Accessory[] {
	if (scheduleOff) return [];
	const accessories: List.Item.Accessory[] = [];
	const timeZone = schedulerTimeZone(status);
	const boundary = nextBoundaryOf(status);

	if (boundary) {
		const verb = boundary.kind === "closes" ? "Closes" : "Opens";
		accessories.push({
			icon: Icon.Clock,
			text: `${verb} ${formatBoundaryTime(boundary.at, timeZone, new Date())}`,
			tooltip: `${verb} ${formatBoundaryTime(boundary.at, timeZone)}`,
		});
	}
	accessories.push({
		tag: {
			value: status.is_work_time ? "In scheduled hours" : "Outside scheduled hours",
			color: status.is_work_time ? Color.Green : Color.SecondaryText,
		},
	});
	return accessories;
}

function SettingsSection({
	status,
	config,
	onChanged,
}: {
	status: Scheduler;
	config: SchedulerSettings;
	onChanged: () => void;
}) {
	return (
		<List.Section title="Settings">
			<List.Item
				id="scheduled-hours"
				title="Scheduled Hours"
				subtitle={config.work_hours_enabled ? undefined : "Manual mode"}
				keywords={["hours", "window", "manual", "schedule", "toggle"]}
				accessories={[toggleAccessory(config.work_hours_enabled)]}
				actions={<SchedulerActionPanel status={status} primary="scheduledHours" onChanged={onChanged} />}
			/>

			{config.work_hours_enabled && (
				<List.Item
					id="hours-and-days"
					title="Hours & Days"
					keywords={["window", "time", "start", "stop", "days", "timezone", "edit"]}
					accessories={[{ text: formatHours(config) }, { tag: formatWorkDays(config.work_days) }]}
					actions={<SchedulerActionPanel status={status} primary="edit" onChanged={onChanged} />}
				/>
			)}

			<List.Item
				id="prevent-sleep"
				title="Prevent Sleep"
				keywords={["sleep", "awake", "caffeinate", "idle"]}
				accessories={[toggleAccessory(config.prevent_sleep)]}
				actions={<SchedulerActionPanel status={status} primary="preventSleep" onChanged={onChanged} />}
			/>

			<List.Item
				id="retry-failed"
				title="Retry Failed"
				keywords={["retry", "failed", "cycles", "attempts"]}
				accessories={[
					{
						tag: {
							value: formatRetry(config),
							color: config.retry_failed ? Color.Green : Color.SecondaryText,
						},
					},
				]}
				actions={<SchedulerActionPanel status={status} primary="retryFailed" onChanged={onChanged} />}
			/>
		</List.Section>
	);
}

function toggleAccessory(enabled: boolean): List.Item.Accessory {
	return {
		tag: {
			value: enabled ? "On" : "Off",
			color: enabled ? Color.Green : Color.SecondaryText,
		},
	};
}

function SchedulerActionPanel({
	status,
	primary,
	onChanged,
}: {
	status: Scheduler;
	primary: PrimaryActionKind;
	onChanged: () => void;
}) {
	const config = status.config ?? null;
	const actions = buildActions(status, config, onChanged);

	const primaryItems = match(primary)
		.with("mode", () => (
			<>
				{actions.force}
				{actions.followSchedule}
			</>
		))
		.with("scheduledHours", () => (
			<>
				{actions.toggleHours}
				{actions.edit}
			</>
		))
		.with("edit", () => actions.edit)
		.with("preventSleep", () => (
			<>
				{actions.togglePreventSleep}
				{actions.edit}
			</>
		))
		.with("retryFailed", () => (
			<>
				{actions.toggleRetry}
				{actions.edit}
			</>
		))
		.with("preferences", () => actions.preferences)
		.exhaustive();

	return (
		<ActionPanel>
			<ActionPanel.Section>{primaryItems}</ActionPanel.Section>

			<ActionPanel.Section title={primary === "mode" ? "Settings" : "Scheduler"}>
				{primary !== "mode" && (
					<>
						{actions.force}
						{actions.followSchedule}
					</>
				)}
				{primary === "mode" && actions.edit}
				{primary !== "scheduledHours" && actions.toggleHours}
				{primary !== "preventSleep" && actions.togglePreventSleep}
			</ActionPanel.Section>

			<ActionPanel.Section>
				<Action
					title="Refresh"
					icon={Icon.ArrowClockwise}
					shortcut={Keyboard.Shortcut.Common.Refresh}
					onAction={onChanged}
				/>
				{primary !== "preferences" && actions.preferences}
				<OpenPulliAction />
			</ActionPanel.Section>
		</ActionPanel>
	);
}

function buildActions(status: Scheduler, config: SchedulerSettings | null, onChanged: () => void) {
	const { isActive } = gateOf(status.status);
	const force = (mode: SchedulerMode, title: string) =>
		runAction(async () => {
			await setSchedulerMode(mode);
			await showToast({ style: Toast.Style.Success, title });
		}, onChanged);
	const toggleSetting = (patch: UpdateSchedulerConfig, title: string) =>
		runAction(async () => {
			await updateSchedulerConfig(patch);
			await showToast({ style: Toast.Style.Success, title });
		}, onChanged);

	return {
		force: isActive ? (
			<Action
				title="Force Sleep"
				icon={Icon.Moon}
				shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
				onAction={() => force("sleep", "Scheduler forced to sleep")}
			/>
		) : (
			<Action
				title="Force Active"
				icon={Icon.Play}
				shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
				onAction={() => force("active", "Scheduler forced active")}
			/>
		),
		followSchedule: hasClearableOverride(status) ? (
			<Action
				title="Follow Schedule"
				icon={Icon.Calendar}
				shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
				onAction={() => force("auto", "Scheduler follows your schedule")}
			/>
		) : null,
		edit: config ? (
			<Action.Push
				title="Edit Schedule"
				icon={Icon.Pencil}
				shortcut={Keyboard.Shortcut.Common.Edit}
				target={<SchedulerEditForm config={config} onSaved={onChanged} />}
			/>
		) : null,
		toggleHours: config ? (
			<Action
				title={config.work_hours_enabled ? "Disable Scheduled Hours" : "Enable Scheduled Hours"}
				icon={Icon.Clock}
				shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
				onAction={() => {
					const next = !config.work_hours_enabled;
					return toggleSetting(
						{ work_hours_enabled: next },
						next ? "Scheduled hours turned on" : "Scheduled hours turned off",
					);
				}}
			/>
		) : null,
		togglePreventSleep: config ? (
			<Action
				title={config.prevent_sleep ? "Disable Prevent Sleep" : "Enable Prevent Sleep"}
				icon={Icon.Bolt}
				shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
				onAction={() => {
					const next = !config.prevent_sleep;
					return toggleSetting({ prevent_sleep: next }, next ? "Prevent sleep turned on" : "Prevent sleep turned off");
				}}
			/>
		) : null,
		toggleRetry: config ? (
			<Action
				title={config.retry_failed ? "Disable Retry Failed" : "Enable Retry Failed"}
				icon={Icon.ArrowClockwise}
				onAction={() => {
					const next = !config.retry_failed;
					return toggleSetting({ retry_failed: next }, next ? "Retry failed turned on" : "Retry failed turned off");
				}}
			/>
		) : null,
		preferences: (
			<Action
				title="Open Scheduler Preferences"
				icon={Icon.Gear}
				shortcut={config == null ? Keyboard.Shortcut.Common.Edit : { modifiers: ["cmd", "shift"], key: "," }}
				onAction={() => openPulliURL(getSchedulerSettingsURL())}
			/>
		),
	};
}

function iconForStatus(status: SchedulerStatus): { source: Icon; tintColor: Color } {
	return match(status)
		.with("active", () => ({ source: Icon.Play, tintColor: Color.Green }))
		.with("force_active", () => ({ source: Icon.Play, tintColor: Color.Blue }))
		.with("sleep", () => ({ source: Icon.Moon, tintColor: Color.SecondaryText }))
		.with("force_sleep", () => ({ source: Icon.Moon, tintColor: Color.Orange }))
		.exhaustive();
}
