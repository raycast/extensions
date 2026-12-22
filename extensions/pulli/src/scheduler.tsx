import { Action, ActionPanel, Color, Detail, environment, Icon, Keyboard, showToast, Toast } from "@raycast/api";
import { useEffect, useMemo, useState } from "react";
import { match } from "ts-pattern";
import { getSchedulerSettingsURL } from "./lib/flavor";
import type { Scheduler, SchedulerMode, SchedulerStatus } from "./lib/generated/v1.generated";
import { OpenPulliAction, openPulliURL } from "./lib/open-pulli-action";
import { schedulerStatus, setSchedulerMode } from "./lib/pulli-client";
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
import { schedulerCardMarkdown } from "./lib/scheduler-svg";
import { usePoller } from "./lib/use-poller";

// Live view of Pulli's fetch scheduler gate. A forced mode is a session-scoped
// override that the next opposite scheduled boundary clears automatically.

const POLL_MS = 4_000;

/// Fires once per minute boundary so the timeline's `Now` marker keeps moving
/// even while `/v1/scheduler` returns identical JSON between scheduled changes.
function useMinuteTick(): number {
	const [minute, setMinute] = useState(() => Math.floor(Date.now() / 60_000));

	useEffect(() => {
		let timeout: ReturnType<typeof setTimeout> | undefined;
		const schedule = () => {
			const delayMs = 60_000 - (Date.now() % 60_000) + 50;
			timeout = setTimeout(() => {
				setMinute(Math.floor(Date.now() / 60_000));
				schedule();
			}, delayMs);
		};
		schedule();
		return () => {
			if (timeout !== undefined) clearTimeout(timeout);
		};
	}, []);

	return minute;
}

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
	const minuteTick = useMinuteTick();
	const { appearance } = environment;
	const markdown = useMemo(
		() => (status != null ? schedulerCardMarkdown(status, new Date(minuteTick * 60_000)) : ""),
		[status, minuteTick, appearance],
	);

	const gate = pulliGate({ error, onRetry: refresh, purpose: "scheduler" });
	if (gate != null) return gate;

	if (status == null) {
		return (
			<Detail
				isLoading={isLoading}
				navigationTitle="Scheduler"
				markdown={isLoading ? "" : "# No scheduler status\n\nPulli did not return a scheduler snapshot."}
				actions={
					isLoading ? undefined : (
						<ActionPanel>
							<Action title="Try Again" icon={Icon.ArrowClockwise} onAction={refresh} />
						</ActionPanel>
					)
				}
			/>
		);
	}

	return (
		<Detail
			navigationTitle="Scheduler"
			markdown={markdown}
			metadata={<SchedulerMetadata status={status} />}
			actions={
				<ActionPanel>
					<ActionPanel.Section>
						<ModeActions status={status} onChanged={refresh} />
						<Action
							title="Refresh"
							icon={Icon.ArrowClockwise}
							shortcut={Keyboard.Shortcut.Common.Refresh}
							onAction={refresh}
						/>
					</ActionPanel.Section>
					<ActionPanel.Section>
						<Action
							title="Open Scheduler Preferences"
							icon={Icon.Gear}
							shortcut={Keyboard.Shortcut.Common.Edit}
							onAction={() => openPulliURL(getSchedulerSettingsURL())}
						/>
						<OpenPulliAction />
					</ActionPanel.Section>
				</ActionPanel>
			}
		/>
	);
}

function SchedulerMetadata({ status }: { status: Scheduler }) {
	const { source: statusIcon, tintColor: statusColor } = iconForStatus(status.status);
	const config = status.config ?? null;
	const scheduleOff = config?.work_hours_enabled === false;
	const timeZone = schedulerTimeZone(status);
	const boundary = nextBoundaryOf(status);

	return (
		<Detail.Metadata>
			<Detail.Metadata.TagList title="Status">
				<Detail.Metadata.TagList.Item text={labelForStatus(status.status)} icon={statusIcon} color={statusColor} />
			</Detail.Metadata.TagList>

			{scheduleOff ? (
				<Detail.Metadata.Label title="Scheduled Hours" text="Off (manual)" />
			) : (
				<>
					<Detail.Metadata.TagList title="Window">
						<Detail.Metadata.TagList.Item
							text={status.is_work_time ? "In scheduled hours" : "Outside scheduled hours"}
							color={status.is_work_time ? Color.Green : Color.SecondaryText}
						/>
					</Detail.Metadata.TagList>
					{boundary && (
						<Detail.Metadata.Label
							title={boundary.kind === "closes" ? "Closes" : "Opens"}
							text={formatBoundaryTime(boundary.at, timeZone)}
							icon={Icon.Clock}
						/>
					)}
				</>
			)}

			<Detail.Metadata.Separator />

			{config != null ? (
				<>
					{config.work_hours_enabled && (
						<Detail.Metadata.Label
							title="Schedule"
							text={`${formatWorkDays(config.work_days)} · ${formatHours(config)}`}
						/>
					)}
					<Detail.Metadata.Label title="Prevent Sleep" text={config.prevent_sleep ? "On" : "Off"} />
					<Detail.Metadata.Label title="Retry Failed" text={formatRetry(config)} />
				</>
			) : (
				<Detail.Metadata.Label title="Schedule" text={cleanScheduleDescription(status.work_time_description)} />
			)}
		</Detail.Metadata>
	);
}

/// Enter flips the gate to its other side. Follow Schedule hands a forced gate
/// back to the scheduled hours, so it shows only while there are some to follow.
function ModeActions({ status, onChanged }: { status: Scheduler; onChanged: () => void }) {
	const { isActive } = gateOf(status.status);
	const force = (mode: SchedulerMode, title: string) =>
		runAction(async () => {
			await setSchedulerMode(mode);
			await showToast({ style: Toast.Style.Success, title });
		}, onChanged);

	return (
		<>
			{isActive ? (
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
			)}
			{hasClearableOverride(status) && (
				<Action
					title="Follow Schedule"
					icon={Icon.Calendar}
					shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
					onAction={() => force("auto", "Scheduler follows your schedule")}
				/>
			)}
		</>
	);
}

function iconForStatus(status: SchedulerStatus): { source: Icon; tintColor: Color } {
	return match(status)
		.with("active", () => ({ source: Icon.Play, tintColor: Color.Green }))
		.with("force_active", () => ({ source: Icon.Play, tintColor: Color.Blue }))
		.with("sleep", () => ({ source: Icon.Moon, tintColor: Color.SecondaryText }))
		.with("force_sleep", () => ({ source: Icon.Moon, tintColor: Color.Orange }))
		.exhaustive();
}
