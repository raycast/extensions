import { match } from "ts-pattern";
import type { Scheduler, SchedulerSettings, SchedulerStatus, Weekday } from "./generated/v1.generated";

export const WEEKDAYS_ORDERED: readonly { key: Weekday; label: string }[] = [
	{ key: "mon", label: "Mon" },
	{ key: "tue", label: "Tue" },
	{ key: "wed", label: "Wed" },
	{ key: "thu", label: "Thu" },
	{ key: "fri", label: "Fri" },
	{ key: "sat", label: "Sat" },
	{ key: "sun", label: "Sun" },
];

const WORKWEEK: readonly Weekday[] = ["mon", "tue", "wed", "thu", "fri"];

export function gateOf(status: SchedulerStatus): { isForced: boolean; isActive: boolean } {
	return match(status)
		.with("active", () => ({ isForced: false, isActive: true }))
		.with("force_active", () => ({ isForced: true, isActive: true }))
		.with("sleep", () => ({ isForced: false, isActive: false }))
		.with("force_sleep", () => ({ isForced: true, isActive: false }))
		.exhaustive();
}

/// True when the scheduler is forced and Pulli sent `config` with scheduled
/// hours on (older builds omit `config` and cannot accept `auto`).
export function hasClearableOverride(status: Scheduler): boolean {
	return gateOf(status.status).isForced && status.config?.work_hours_enabled === true;
}

export function labelForStatus(status: SchedulerStatus): string {
	return match(status)
		.with("active", () => "Active")
		.with("force_active", () => "Force Active")
		.with("sleep", () => "Sleep")
		.with("force_sleep", () => "Force Sleep")
		.exhaustive();
}

export interface NextBoundary {
	kind: "closes" | "opens";
	at: string;
}

export function nextBoundaryOf(status: Scheduler): NextBoundary | null {
	if (status.config?.work_hours_enabled === false) return null;
	if (status.next_close_at && status.may_run_now) {
		return { kind: "closes", at: status.next_close_at };
	}
	if (status.next_open_at && !status.may_run_now) {
		return { kind: "opens", at: status.next_open_at };
	}
	return null;
}

export function schedulerTimeZone(status: Scheduler): string | undefined {
	return status.config?.timezone ?? status.server_timezone ?? undefined;
}

export function formatHours(config: SchedulerSettings): string {
	const range = `${config.start_time}–${config.end_time}`;
	return config.timezone ? `${range} (${config.timezone})` : range;
}

export function formatWorkDays(days: Weekday[]): string {
	const active = new Set(days);
	if (active.size === 0) return "None";
	if (active.size === WEEKDAYS_ORDERED.length) return "Every day";
	if (active.size === WORKWEEK.length && WORKWEEK.every((day) => active.has(day))) return "Weekdays";
	return WEEKDAYS_ORDERED.filter((day) => active.has(day.key))
		.map((day) => day.label)
		.join(", ");
}

export function formatRetry(config: SchedulerSettings): string {
	if (!config.retry_failed) return "Off";
	if (config.max_retry_cycles != null) {
		return config.max_retry_cycles === 1 ? "Up to 1 time" : `Up to ${config.max_retry_cycles} times`;
	}
	return "On";
}

export function cleanScheduleDescription(description: string): string {
	const stripped = description.replace(/^Work time:\s*/i, "");
	return stripped.length > 0 ? stripped.charAt(0).toUpperCase() + stripped.slice(1) : description;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(
	cacheKey: string,
	locale: string | undefined,
	options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
	const cached = formatterCache.get(cacheKey);
	if (cached) return cached;
	const created = new Intl.DateTimeFormat(locale, options);
	formatterCache.set(cacheKey, created);
	return created;
}

function formatWithSafeTimeZone(date: Date, kind: "time" | "datetime" | "ymd", timeZone: string | undefined): string {
	const build = (tz?: string): string => {
		const key = `${kind}:${tz ?? "local"}`;
		if (kind === "time") {
			return getFormatter(key, undefined, { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(date);
		}
		if (kind === "ymd") {
			return getFormatter(key, "en-CA", {
				timeZone: tz,
				year: "numeric",
				month: "2-digit",
				day: "2-digit",
			}).format(date);
		}
		return getFormatter(key, undefined, {
			timeZone: tz,
			month: "short",
			day: "numeric",
			hour: "numeric",
			minute: "2-digit",
		}).format(date);
	};

	if (!timeZone) return build();
	try {
		return build(timeZone);
	} catch {
		return build();
	}
}

/// Formats an ISO boundary instant in the scheduler's timezone. When `compactNow`
/// is supplied and falls on the same calendar day, returns just the clock time.
export function formatBoundaryTime(value: string, timeZone?: string, compactNow?: Date): string {
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return value;
	if (
		compactNow != null &&
		formatWithSafeTimeZone(date, "ymd", timeZone) === formatWithSafeTimeZone(compactNow, "ymd", timeZone)
	) {
		return formatWithSafeTimeZone(date, "time", timeZone);
	}
	return formatWithSafeTimeZone(date, "datetime", timeZone);
}
