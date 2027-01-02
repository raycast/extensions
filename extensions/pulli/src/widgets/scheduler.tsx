import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import type { Scheduler } from "../lib/generated/v1.generated";
import { OpenPulliAction } from "../lib/open-pulli-action";
import { listFetches, schedulerStatus } from "../lib/pulli-client";
import { needsPulliUpdate } from "../lib/pulli-error";
import { FollowScheduleAction, ForceSchedulerAction, OpenSchedulerPreferencesAction } from "../lib/scheduler-actions";
import { gateOf } from "../lib/scheduler-copy";
import { usePoller } from "../lib/use-poller";
import { LaunchPulliCommandAction, WidgetOfflineActions } from "../lib/widget-actions";
import { hasSchedulerWork, isWidgetBlockingError, schedulerTimerModel, widgetErrorCopy } from "../lib/widget-helpers";

const POLL_MS = 5_000;

interface SchedulerSnapshot {
	status: Scheduler;
	hasWork: boolean;
}

async function readSchedulerSnapshot(): Promise<SchedulerSnapshot> {
	const status = await schedulerStatus();
	if (!gateOf(status.status).isActive) {
		return { status, hasWork: false };
	}
	try {
		const { items, unreadable } = await listFetches();
		return { status, hasWork: unreadable > 0 || hasSchedulerWork(items) };
	} catch (error) {
		if (!needsPulliUpdate(error)) {
			console.error("[SchedulerWidget] Failed to read fetches for idle check", error);
		}
		return { status, hasWork: true };
	}
}

export default function SchedulerWidget() {
	const { data, error, isLoading, refresh } = usePoller(readSchedulerSnapshot, {
		activeMs: POLL_MS,
		idleMs: POLL_MS,
		silent: true,
	});

	const hasError = isWidgetBlockingError(error, data != null);
	const status = !hasError && data != null ? data.status : null;
	const model = !hasError && data != null ? schedulerTimerModel(data.status, { hasWork: data.hasWork }) : null;
	const empty = hasError
		? widgetErrorCopy(error)
		: (model?.empty ?? { title: "Scheduler", subtitle: "Waiting for Pulli" });

	const cardActions =
		status != null ? (
			<SchedulerWidgetActions status={status} onChanged={refresh} />
		) : hasError ? (
			<WidgetOfflineActions error={error} onRefresh={refresh} />
		) : undefined;

	return (
		<Widget.Timer
			isLoading={isLoading}
			title={model?.title ?? "Scheduler"}
			subtitle={model?.subtitle}
			endsAt={model?.endsAt}
			duration={model?.duration}
			color={model?.color}
			actions={cardActions}
		>
			<Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
		</Widget.Timer>
	);
}

function SchedulerWidgetActions({ status, onChanged }: { status: Scheduler; onChanged: () => void }) {
	return (
		<ActionPanel>
			<ForceSchedulerAction status={status.status} onChanged={onChanged} />
			<FollowScheduleAction status={status} onChanged={onChanged} />
			<LaunchPulliCommandAction name="scheduler" />
			<OpenSchedulerPreferencesAction />
			<OpenPulliAction />
			<Action title="Refresh" icon={Icon.ArrowClockwise} onAction={onChanged} />
		</ActionPanel>
	);
}
