import { afterEach, describe, expect, test } from "bun:test";

import { mockRaycastApi, resetRaycastEnvironment } from "../../test-support/fake-raycast-api";
import type { Scheduler, SchedulerSettings } from "./generated/v1.generated";

mockRaycastApi();

const { schedulerCardMarkdown } = await import("./scheduler-svg");

function decodeSvg(markdown: string): { alt: string; svg: string } {
	const matched = /^!\[([^\]]+)\]\(data:image\/svg\+xml;base64,([^?]+)\?raycast-width=\d+\)$/.exec(markdown);
	if (!matched) throw new Error(`Unexpected markdown image <${markdown}>`);
	return {
		alt: matched[1],
		svg: Buffer.from(matched[2], "base64").toString("utf8"),
	};
}

function baseConfig(overrides: Partial<SchedulerSettings> = {}): SchedulerSettings {
	return {
		work_hours_enabled: true,
		start_time: "09:00",
		end_time: "17:00",
		work_days: ["mon", "tue", "wed", "thu", "fri"],
		prevent_sleep: false,
		retry_failed: true,
		max_retry_cycles: 3,
		timezone: "UTC",
		...overrides,
	};
}

function baseStatus(overrides: Partial<Scheduler> = {}): Scheduler {
	return {
		status: "active",
		may_run_now: true,
		is_work_time: true,
		work_time_description: "Work time: weekdays during 09:00-17:00",
		next_open_at: null,
		next_close_at: "2026-12-22T17:00:00Z",
		config: baseConfig(),
		server_timezone: "UTC",
		...overrides,
	};
}

describe("schedulerCardMarkdown", () => {
	afterEach(resetRaycastEnvironment);

	test("omits an empty midnight sliver when an overnight window ends at 00:00", () => {
		const now = new Date("2026-12-22T22:30:00Z");
		const { svg } = decodeSvg(
			schedulerCardMarkdown(baseStatus({ config: baseConfig({ start_time: "22:00", end_time: "00:00" }) }), now),
		);
		const clipped = /<g clip-path="url\(#timeline-clip\)">([\s\S]*?)<\/g>/.exec(svg)?.[1] ?? "";
		const rects = clipped.match(/<rect /g) ?? [];
		expect(rects).toHaveLength(1);
	});

	test("matches Pulli's override clear boundary: close for force_active, open for force_sleep", () => {
		const now = new Date("2026-12-22T12:00:00Z");
		const forceActive = decodeSvg(schedulerCardMarkdown(baseStatus({ status: "force_active" }), now));
		const forceSleep = decodeSvg(schedulerCardMarkdown(baseStatus({ status: "force_sleep", may_run_now: false }), now));

		expect(forceActive.svg).toContain("Clears automatically when scheduled hours close.");
		expect(forceSleep.svg).toContain("Clears automatically when scheduled hours open.");
	});

	test("busts the image cache key when timezone or legacy description changes", () => {
		const now = new Date("2026-12-22T12:00:00Z");
		const toronto = decodeSvg(
			schedulerCardMarkdown(baseStatus({ config: baseConfig({ timezone: "America/Toronto" }) }), now),
		);
		const newYork = decodeSvg(
			schedulerCardMarkdown(baseStatus({ config: baseConfig({ timezone: "America/New_York" }) }), now),
		);
		expect(toronto.alt).not.toBe(newYork.alt);

		const legacyA = decodeSvg(
			schedulerCardMarkdown(
				baseStatus({ config: null, work_time_description: "Work time: every day during 00:00-06:00" }),
				now,
			),
		);
		const legacyB = decodeSvg(
			schedulerCardMarkdown(
				baseStatus({ config: null, work_time_description: "Work time: every day during 01:00-07:00" }),
				now,
			),
		);
		expect(legacyA.alt).not.toBe(legacyB.alt);
		expect(legacyA.svg).toContain("Every day during 00:00-06:00");
	});
});
