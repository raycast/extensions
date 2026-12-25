import type { SchedulerSettings, UpdateSchedulerConfig, Weekday } from "./generated/v1.generated";
import { formatWorkDays, WEEKDAYS_ORDERED } from "./scheduler-copy";

export const SCHEDULER_RETRY_MIN = 1;
export const SCHEDULER_RETRY_MAX = 100;

const CLOCK_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const INTEGER_PATTERN = /^\d+$/;

export interface TimeSlotOption {
	value: string;
	title: string;
}

export interface SchedulerEditValues {
	workHoursEnabled: boolean;
	startTime: string;
	endTime: string;
	workDays: string[];
	preventSleep: boolean;
	retryFailed: boolean;
	maxRetryCycles: string;
	useLocalTimezone: boolean;
}

/// Parses strict 24-hour `HH:MM` (`00:00`–`23:59`) into minutes since midnight.
export function parseClockMinutes(value: string): number | null {
	const matched = CLOCK_PATTERN.exec(value.trim());
	if (!matched) return null;
	return Number(matched[1]) * 60 + Number(matched[2]);
}

/// True for strict 24-hour `HH:MM` (`00:00`–`23:59`), matching Pulli's API parser.
export function isValidClockTime(value: string): boolean {
	return parseClockMinutes(value) !== null;
}

/// Formats `HH:MM` with a 12-hour hint so Raycast's dropdown search matches
/// both `23:30` and `11:30 PM`.
export function formatTimeSlotLabel(hhmm: string): string {
	const matched = CLOCK_PATTERN.exec(hhmm.trim());
	if (!matched) return hhmm;
	const hour24 = Number(matched[1]);
	const minute = matched[2];
	const period = hour24 >= 12 ? "PM" : "AM";
	const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
	return `${matched[1]}:${minute} (${hour12}:${minute} ${period})`;
}

/// Builds the 48 half-hour slots (`00:00`–`23:30`). If the user already saved
/// an off-grid minute (such as `23:15`), inserts it in chronological order so
/// editing another field never silently snaps it away.
export function buildTimeSlotOptions(savedTime?: string): TimeSlotOption[] {
	const values: string[] = [];
	for (let hour = 0; hour < 24; hour++) {
		const hh = String(hour).padStart(2, "0");
		values.push(`${hh}:00`, `${hh}:30`);
	}
	const trimmed = savedTime?.trim();
	if (trimmed && isValidClockTime(trimmed) && !values.includes(trimmed)) {
		values.push(trimmed);
		values.sort();
	}
	return values.map((value) => ({ value, title: formatTimeSlotLabel(value) }));
}

/// Strict integer parser for `max_retry_cycles` (`1..=100`).
export function parseRetryCycles(raw: string): number | null {
	const trimmed = raw.trim();
	if (!INTEGER_PATTERN.test(trimmed)) return null;
	const parsed = Number(trimmed);
	if (!Number.isSafeInteger(parsed) || parsed < SCHEDULER_RETRY_MIN || parsed > SCHEDULER_RETRY_MAX) {
		return null;
	}
	return parsed;
}

/// Filters any string array down to unique canonical `Weekday`s in Mon–Sun order.
export function canonicalWorkDays(days: readonly string[]): Weekday[] {
	const selected = new Set(days);
	return WEEKDAYS_ORDERED.filter((day) => selected.has(day.key)).map((day) => day.key);
}

export function initialEditValues(config: SchedulerSettings): SchedulerEditValues {
	return {
		workHoursEnabled: config.work_hours_enabled,
		startTime: config.start_time,
		endTime: config.end_time,
		workDays: canonicalWorkDays(config.work_days),
		preventSleep: config.prevent_sleep,
		retryFailed: config.retry_failed,
		maxRetryCycles: config.max_retry_cycles != null ? String(config.max_retry_cycles) : "",
		useLocalTimezone: false,
	};
}

function sameWeekdays(left: readonly Weekday[], right: readonly Weekday[]): boolean {
	return left.length === right.length && left.every((day, index) => day === right[index]);
}

/// Computes the minimal `PATCH /v1/scheduler` payload for fields that changed.
export function buildSchedulerPatch(current: SchedulerSettings, values: SchedulerEditValues): UpdateSchedulerConfig {
	const patch: UpdateSchedulerConfig = {};

	if (values.workHoursEnabled !== current.work_hours_enabled) {
		patch.work_hours_enabled = values.workHoursEnabled;
	}
	if (values.workHoursEnabled) {
		if (values.startTime !== current.start_time) patch.start_time = values.startTime;
		if (values.endTime !== current.end_time) patch.end_time = values.endTime;
		const nextDays = canonicalWorkDays(values.workDays);
		const currentDays = canonicalWorkDays(current.work_days);
		if (nextDays.length > 0 && !sameWeekdays(nextDays, currentDays)) {
			patch.work_days = nextDays;
		}
	}
	if (values.preventSleep !== current.prevent_sleep) {
		patch.prevent_sleep = values.preventSleep;
	}
	if (values.retryFailed !== current.retry_failed) {
		patch.retry_failed = values.retryFailed;
	}
	if (values.retryFailed && values.maxRetryCycles.trim() !== "") {
		const cycles = parseRetryCycles(values.maxRetryCycles);
		if (cycles != null && cycles !== current.max_retry_cycles) {
			patch.max_retry_cycles = cycles;
		}
	}
	if (current.timezone != null && values.useLocalTimezone) {
		patch.timezone = null;
	}

	return patch;
}

export function isEmptyPatch(patch: UpdateSchedulerConfig): boolean {
	return Object.keys(patch).length === 0;
}

export interface PatchSummaryRow {
	name: string;
	value: string;
}

/// Human-readable rows for confirmation dialogs showing only changed settings.
export function summarizeSchedulerPatch(patch: UpdateSchedulerConfig): PatchSummaryRow[] {
	const rows: PatchSummaryRow[] = [];
	if (patch.work_hours_enabled != null) {
		rows.push({ name: "Scheduled Hours", value: patch.work_hours_enabled ? "On" : "Off" });
	}
	if (patch.start_time != null && patch.end_time != null) {
		rows.push({ name: "Window", value: `${patch.start_time}–${patch.end_time}` });
	} else {
		if (patch.start_time != null) rows.push({ name: "Start Time", value: patch.start_time });
		if (patch.end_time != null) rows.push({ name: "Stop Time", value: patch.end_time });
	}
	if (patch.work_days != null) {
		rows.push({ name: "Active Days", value: formatWorkDays(patch.work_days) });
	}
	if (patch.prevent_sleep != null) {
		rows.push({ name: "Prevent Sleep", value: patch.prevent_sleep ? "On" : "Off" });
	}
	if (patch.retry_failed != null) {
		rows.push({ name: "Retry Failed", value: patch.retry_failed ? "On" : "Off" });
	}
	if (patch.max_retry_cycles != null) {
		rows.push({ name: "Max Retry Cycles", value: String(patch.max_retry_cycles) });
	}
	if (patch.timezone === null) {
		rows.push({ name: "Timezone", value: "Mac local time" });
	} else if (patch.timezone != null) {
		rows.push({ name: "Timezone", value: patch.timezone });
	}
	return rows;
}
