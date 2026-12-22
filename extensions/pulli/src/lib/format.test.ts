import { describe, expect, test } from "bun:test";

import { formatBytes, formatDuration, formatSpeed } from "./format";

describe("formatBytes", () => {
	// The app's units: decimal, with 0 decimals under a megabyte, 1 under a
	// gigabyte and 2 from there up.
	test.each([
		[0, "0 B"],
		[999, "999 B"],
		[1_024, "1 kB"],
		[999_499, "999 kB"],
		[1_000_000, "1.0 MB"],
		[1_540_000, "1.5 MB"],
		[1_000_000_000, "1.00 GB"],
		[1_254_000_000, "1.25 GB"],
		[2_000_000_000_000, "2.00 TB"],
	])("writes %i bytes as %s", (bytes, text) => {
		expect(formatBytes(bytes)).toBe(text);
	});

	test("a speed is the size each second", () => {
		expect(formatSpeed(1_200_000)).toBe("1.2 MB/s");
	});
});

describe("formatDuration", () => {
	test.each([
		[1, "1 Second"],
		[45, "45 Seconds"],
		[119, "1 Minute"],
		[3_599, "59 Minutes"],
		[3_600, "1 Hour"],
		[7_200, "2 Hours"],
	])("writes %i seconds as %s", (seconds, text) => {
		expect(formatDuration(seconds)).toBe(text);
	});
});
