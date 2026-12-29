import { Color, type Widget } from "@raycast/api";
import { unreadableCopy } from "./fetch-list-copy";
import { fetchSize, productStatus, progressPercent, type ProductFetchStatus } from "./fetch-projection";
import {
	collectionFailureSummary,
	doneRowWarning,
	fileListCountLabel,
	hasPartialProgress,
	needsPulliHandoff,
} from "./fetch-row-copy";
import { formatDuration, formatSpeed } from "./format";
import type { Scheduler } from "./generated/v1.generated";
import { formatHaltReason, isStoppedHalt, isWaitingHalt } from "./halt-reason";
import {
	hasTimedOut,
	isNotListening,
	isUnreadableError,
	needsPulliUpdate,
	PulliError,
	shouldStopPolling,
} from "./pulli-error";
import { schedulerStatusColor } from "./scheduler-actions";
import {
	cleanScheduleDescription,
	formatBoundaryTime,
	gateOf,
	labelForStatus,
	nextBoundaryOf,
	schedulerTimeZone,
} from "./scheduler-copy";
import { parseClockMinutes } from "./scheduler-settings";
import type { DetailedFetch, FetchList } from "./types";

/// Raycast renders at most 12 items per widget card and warns past that.
export const WIDGET_MAX_ITEMS = 12;

export interface WidgetEmptyCopy {
	title: string;
	subtitle?: string;
}

/// True when a widget must drop into its offline/error empty state instead of
/// keeping stale data (terminal errors like Pulli quitting stop polling, and
/// unreadable snapshots mean this build can't decode what Pulli now returns).
export function isWidgetBlockingError(error: unknown, hasData: boolean): boolean {
	if (error == null) return false;
	return shouldStopPolling(error) || isUnreadableError(error) || !hasData;
}

/// Rejects a snapshot when Pulli returned rows but this build couldn't read any
/// of them, so widgets show an update prompt instead of fake zeros or empty state.
export function requireReadableFetchList(list: FetchList): DetailedFetch[] {
	if (list.items.length === 0 && list.unreadable > 0) {
		throw new PulliError("unreadable", unreadableCopy(list.unreadable));
	}
	return list.items;
}

/// Concise empty-state copy for offline / timeout / capability errors in widgets.
export function widgetErrorCopy(error: unknown): WidgetEmptyCopy {
	if (isNotListening(error)) {
		return {
			title: "Pulli isn't listening",
			subtitle: "Open Pulli and enable CLI & local integrations",
		};
	}
	if (hasTimedOut(error) && error instanceof PulliError) {
		return { title: "Pulli timed out", subtitle: error.message };
	}
	if (needsPulliUpdate(error) && error instanceof PulliError) {
		return { title: "Update Pulli", subtitle: error.message };
	}
	if (isUnreadableError(error) && error instanceof PulliError) {
		return { title: "Needs a newer extension", subtitle: error.message };
	}
	return {
		title: "Couldn't reach Pulli",
		subtitle: "Open Pulli or try refreshing",
	};
}

/// Active downloads first, followed by non-finished items needing attention
/// (loud errors, remedies, or input), capped at Raycast's 12-item widget limit.
export function selectActiveWidgetFetches(items: readonly DetailedFetch[]): DetailedFetch[] {
	const active: DetailedFetch[] = [];
	const attention: DetailedFetch[] = [];

	for (const item of items) {
		if (item.detail.lane === "finished") continue;
		if (item.detail.lifecycle.is_active) {
			active.push(item);
		} else {
			const loudError =
				item.detail.error && !isStoppedHalt(item.detail.halt_kind) && !isWaitingHalt(item.detail.halt_kind);
			if (loudError || item.detail.remedy !== "none" || needsPulliHandoff(item)) {
				attention.push(item);
			}
		}
	}

	return [...active, ...attention].slice(0, WIDGET_MAX_ITEMS);
}

const SIMPLE_STATUS_ACCESSORY: Partial<Record<ProductFetchStatus, string>> = {
	queued: "Queued",
	connecting: "Connecting…",
	retrying: "Connecting…",
	preparing: "Resolving…",
	sealing: "Finishing…",
	"seal-queued": "Finishing…",
	delivering: "Uploading…",
	"deliver-queued": "Uploading…",
	stopping: "Stopping…",
};

/// Compact right-aligned accessories for an active/attention fetch row in a widget.
export function activeWidgetAccessories(item: DetailedFetch): Widget.Accessory[] {
	const { detail } = item;
	const status = productStatus(detail.lifecycle);

	if (detail.remedy === "self_healing") {
		return [{ text: { value: "Reconnecting", color: Color.Orange } }];
	}
	if (status === "fetching") {
		const accessories: Widget.Accessory[] = [];
		if (detail.bytes_per_second !== null) {
			accessories.push({ text: formatSpeed(detail.bytes_per_second) });
		}
		if (detail.remaining_seconds !== null) {
			accessories.push({ text: `${formatDuration(detail.remaining_seconds)} left` });
		}
		accessories.push({ text: { value: `${progressPercent(item)}%`, color: Color.Blue } });
		return accessories;
	}
	if (status === "awaiting-input") {
		return [{ text: { value: "Needs input", color: Color.Orange } }];
	}
	if (detail.remedy === "manual_refresh" || detail.remedy === "refresh_link") {
		return [{ text: { value: "Open Pulli", color: Color.Orange } }];
	}
	if (detail.remedy === "restart") {
		return [{ text: { value: "Start over", color: Color.Red } }];
	}

	const simpleLabel = SIMPLE_STATUS_ACCESSORY[status];
	if (simpleLabel !== undefined) return [{ text: simpleLabel }];

	return haltOrPartialAccessories(item);
}

function haltOrPartialAccessories(item: DetailedFetch): Widget.Accessory[] {
	const { detail } = item;
	if (!isStoppedHalt(detail.halt_kind)) {
		const reason = formatHaltReason(detail.halt_code, detail.halt_message, detail.checksum_verification);
		if (isWaitingHalt(detail.halt_kind)) {
			if (reason) return [{ text: reason }];
		} else if (detail.error) {
			return [{ text: { value: collectionFailureSummary(detail) ?? reason ?? "Failed", color: Color.Red } }];
		}
	}
	if (hasPartialProgress(item)) {
		return [{ text: `${progressPercent(item)}%` }];
	}
	return [];
}

/// Right-aligned accessory for a finished fetch row in a widget. Flags
/// checksum caveats and done-row errors ahead of file count or size, matching
/// Show Finished.
export function finishedWidgetAccessories(item: DetailedFetch): Widget.Accessory[] {
	const warning = doneRowWarning(item.detail);
	if (warning) {
		const color = item.detail.error || item.detail.checksum_verification === "mismatch" ? Color.Red : Color.Orange;
		return [{ text: { value: warning, color } }];
	}
	const countLabel = fileListCountLabel(item);
	if (countLabel !== null) return [{ text: countLabel }];
	const size = fetchSize(item);
	return size ? [{ text: size }] : [];
}

export interface OverviewStats {
	activeCount: number;
	/// Aggregate completion fraction (0..1) across active non-finished items, or
	/// undefined when nothing is active.
	activeFraction?: number;
	totalSpeedBps: number;
	scheduledCount: number;
	finishedCount: number;
}

export function buildOverviewStats(items: readonly DetailedFetch[]): OverviewStats {
	let activeCount = 0;
	let progressSum = 0;
	let totalSpeedBps = 0;
	let scheduledCount = 0;
	let finishedCount = 0;

	for (const item of items) {
		const { lane, lifecycle, bytes_per_second: bps, progress_basis_points: progress } = item.detail;
		if (lane === "finished") {
			finishedCount++;
			continue;
		}
		if (lane === "scheduled") {
			scheduledCount++;
		}
		if (lifecycle.is_active) {
			activeCount++;
			progressSum += Math.max(0, Math.min(10_000, progress)) / 10_000;
			if (bps !== null && bps > 0) {
				totalSpeedBps += bps;
			}
		}
	}

	return {
		activeCount,
		activeFraction: activeCount > 0 ? progressSum / activeCount : undefined,
		totalSpeedBps,
		scheduledCount,
		finishedCount,
	};
}

export interface SchedulerTimerModel {
	title: string;
	subtitle?: string;
	endsAt?: Date;
	duration?: number;
	color: Color;
	empty: WidgetEmptyCopy;
}

const MS_PER_MINUTE = 60_000;
const DAY_MINUTES = 24 * 60;

/// Duration in milliseconds of a configured scheduled-hours window (handles overnight windows).
function windowDurationMs(startTime: string, endTime: string): number | undefined {
	const start = parseClockMinutes(startTime);
	const end = parseClockMinutes(endTime);
	if (start === null || end === null) return undefined;
	const minutes = end > start ? end - start : DAY_MINUTES - start + end;
	return minutes > 0 ? minutes * MS_PER_MINUTE : undefined;
}

/// True when Pulli has active work or scheduled fetches waiting on the scheduler.
export function hasSchedulerWork(items: readonly DetailedFetch[]): boolean {
	return items.some(
		(item) => item.detail.lane !== "finished" && (item.detail.lifecycle.is_active || item.detail.lane === "scheduled"),
	);
}

function activeWindowDuration(
	kind: "closes" | "opens",
	config: Scheduler["config"],
	remainingMs: number,
): number | undefined {
	if (kind !== "closes" || config == null) return undefined;
	const candidate = windowDurationMs(config.start_time, config.end_time);
	return candidate !== undefined && remainingMs <= candidate ? candidate : undefined;
}

/// Maps Pulli's live Scheduler snapshot to `Widget.Timer` props. When active
/// with nothing queued, omits `endsAt` so the card stays calm instead of
/// ticking a countdown for idle hours. Otherwise, when a future scheduled
/// boundary exists, returns `endsAt` (and `duration` for an open window) so
/// Raycast ticks natively.
export function schedulerTimerModel(
	status: Scheduler,
	options: { hasWork?: boolean; now?: Date } = {},
): SchedulerTimerModel {
	const { hasWork = true, now = new Date() } = options;
	const stateLabel = labelForStatus(status.status);
	// Running Widget.Timer cards show no app icon or header in Root Search, so
	// prefix Pulli to keep the countdown identifiable next to other widgets.
	const title = `Pulli · ${stateLabel}`;
	const color = schedulerStatusColor(status.status);
	const config = status.config ?? null;
	const scheduleOff = config?.work_hours_enabled === false;
	const boundary = nextBoundaryOf(status);
	const { isActive, isForced } = gateOf(status.status);
	const idleTitle = isActive && !hasWork ? `${stateLabel} · nothing queued` : stateLabel;

	if (boundary) {
		const endsAt = new Date(boundary.at);
		const remainingMs = endsAt.getTime() - now.getTime();
		if (!Number.isNaN(endsAt.getTime()) && remainingMs > 0) {
			const verb = boundary.kind === "closes" ? "Closes" : "Opens";
			const when = `${verb} ${formatBoundaryTime(boundary.at, schedulerTimeZone(status), now)}`;
			const subtitle = isForced ? `${when} · Manual override` : when;

			if (isActive && !hasWork) {
				return { title, subtitle, color, empty: { title: idleTitle, subtitle } };
			}

			return {
				title,
				subtitle,
				endsAt,
				duration: activeWindowDuration(boundary.kind, config, remainingMs),
				color,
				empty: { title: stateLabel, subtitle },
			};
		}
	}

	const fallbackSubtitle = scheduleOff ? "Manual mode" : cleanScheduleDescription(status.work_time_description);
	return {
		title,
		subtitle: fallbackSubtitle,
		color,
		empty: { title: idleTitle, subtitle: fallbackSubtitle },
	};
}
