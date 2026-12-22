import { describe, expect, test } from "bun:test";

import { formatHaltReason, isSilentHalt } from "./halt-reason";

const GENERIC_COPY = "Fetch stopped unexpectedly";

describe("isSilentHalt", () => {
	test.each(["FETCH:USER_STOPPED", "FETCH:SCHEDULER_PAUSED", "FETCH:PREEMPTED", "FETCH:APP_SHUTDOWN"])(
		"treats %s as a pause",
		(code) => {
			expect(isSilentHalt(code)).toBe(true);
		},
	);

	test("treats no halt, a failure and an unknown code as loud", () => {
		expect(isSilentHalt(null)).toBe(false);
		expect(isSilentHalt("NETWORK:TIMEOUT")).toBe(false);
		expect(isSilentHalt("BRAND:NEW_CODE")).toBe(false);
	});
});

describe("formatHaltReason", () => {
	// The codes are the strings Pulli sends as `halt_code`.
	test.each([
		["FETCH:USER_STOPPED", "Stopped"],
		["NETWORK:TIMEOUT", "Connection timed out"],
		["SERVER:AUTH_REQUIRED", "This file requires login"],
		["TOOL:YT_DLP_MISSING", "yt-dlp is not installed"],
		["FETCH:INTEGRITY_FILE_CHANGED", "File changed on the server. Start over"],
		["FETCH:SOURCE_REQUIRES_READD", "This link changed too much to restart. Remove it and add it again."],
		["DELIVERY:FAILED", "Couldn't deliver to the destination"],
		["SERVER:HTTP_404", "File not found on the server"],
		["SERVER:HTTP_418", "Request rejected by the server"],
		["SERVER:HTTP_599", "Server error"],
		["SERVER:HTTP_200", "Server returned status 200"],
		["BRAND:NEW_CODE", GENERIC_COPY],
	])("words %s", (code, copy) => {
		expect(formatHaltReason(code)).toBe(copy);
	});

	test("a checksum caveat speaks only when there is no halt", () => {
		expect(formatHaltReason(null)).toBeUndefined();
		expect(formatHaltReason(null, "verified")).toBeUndefined();
		expect(formatHaltReason(null, "expected_but_unresolved")).toBe("Couldn't verify the publisher checksum");
		expect(formatHaltReason("DISK:ERROR", "mismatch")).toBe("Couldn't save to disk");
	});
});
