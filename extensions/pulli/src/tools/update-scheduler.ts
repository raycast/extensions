import type { Tool } from "@raycast/api";
import type { UpdateSchedulerConfig, Weekday } from "../lib/generated/v1.generated";
import { updateSchedulerConfig } from "../lib/pulli-client";
import { WEEKDAYS_ORDERED } from "../lib/scheduler-copy";
import {
	canonicalWorkDays,
	isEmptyPatch,
	isValidClockTime,
	SCHEDULER_RETRY_MAX,
	SCHEDULER_RETRY_MIN,
	summarizeSchedulerPatch,
} from "../lib/scheduler-settings";
import { withToolGuard } from "../lib/tool-guard";

const VALID_WEEKDAYS = new Set<string>(WEEKDAYS_ORDERED.map((day) => day.key));

type Input = {
	/**
	 * Turn scheduled hours on (true) or off for manual mode (false).
	 */
	workHoursEnabled?: boolean;
	/**
	 * Start of scheduled hours in 24-hour HH:MM format (for example "23:00").
	 */
	startTime?: string;
	/**
	 * Stop of scheduled hours in 24-hour HH:MM format (for example "07:00"). Overnight windows are supported.
	 */
	endTime?: string;
	/**
	 * Days the scheduler is active ("mon" through "sun"). Must include at least one day when provided.
	 */
	workDays?: Weekday[];
	/**
	 * Keep this Mac awake while Pulli is fetching.
	 */
	preventSleep?: boolean;
	/**
	 * Automatically retry failed fetches.
	 */
	retryFailed?: boolean;
	/**
	 * Maximum retry cycles (1 to 100) when retrying failed fetches.
	 */
	maxRetryCycles?: number;
};

type ParseResult = { ok: true; patch: UpdateSchedulerConfig } | { ok: false; error: string };

function parseInput(input: Input): ParseResult {
	const patch: UpdateSchedulerConfig = {};

	if (input.workHoursEnabled !== undefined) {
		patch.work_hours_enabled = input.workHoursEnabled;
	}
	if (input.startTime !== undefined) {
		const start = input.startTime.trim();
		if (!isValidClockTime(start)) {
			return { ok: false, error: `Invalid startTime "${input.startTime}". Use 24-hour HH:MM (for example "23:00").` };
		}
		patch.start_time = start;
	}
	if (input.endTime !== undefined) {
		const end = input.endTime.trim();
		if (!isValidClockTime(end)) {
			return { ok: false, error: `Invalid endTime "${input.endTime}". Use 24-hour HH:MM (for example "07:00").` };
		}
		patch.end_time = end;
	}
	if (input.workDays !== undefined) {
		const unknown = input.workDays.find((day) => !VALID_WEEKDAYS.has(day));
		if (unknown !== undefined) {
			return { ok: false, error: `Unknown weekday "${unknown}". Use mon, tue, wed, thu, fri, sat, or sun.` };
		}
		const canonical = canonicalWorkDays(input.workDays);
		if (canonical.length === 0) {
			return { ok: false, error: "workDays must include at least one day (mon through sun)." };
		}
		patch.work_days = canonical;
	}
	if (input.preventSleep !== undefined) {
		patch.prevent_sleep = input.preventSleep;
	}
	if (input.retryFailed !== undefined) {
		patch.retry_failed = input.retryFailed;
	}
	if (input.maxRetryCycles !== undefined) {
		const cycles = input.maxRetryCycles;
		if (!Number.isInteger(cycles) || cycles < SCHEDULER_RETRY_MIN || cycles > SCHEDULER_RETRY_MAX) {
			return {
				ok: false,
				error: `maxRetryCycles must be a whole number from ${SCHEDULER_RETRY_MIN} to ${SCHEDULER_RETRY_MAX}.`,
			};
		}
		patch.max_retry_cycles = cycles;
	}

	if (isEmptyPatch(patch)) {
		return { ok: false, error: "Specify at least one scheduler setting to update." };
	}
	return { ok: true, patch };
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
	const parsed = parseInput(input);
	// Invalid input falls through to the tool body, which throws the validation
	// message back to Raycast AI without mutating anything.
	if (!parsed.ok) return undefined;
	return {
		message: "Update Pulli's scheduler settings?",
		info: summarizeSchedulerPatch(parsed.patch),
	};
};

/**
 * Update Pulli's saved scheduler settings (scheduled hours, active days, prevent sleep, and retry options).
 */
export default async function tool(input: Input) {
	return withToolGuard(async () => {
		const parsed = parseInput(input);
		if (!parsed.ok) throw new Error(parsed.error);
		return updateSchedulerConfig(parsed.patch);
	});
}
