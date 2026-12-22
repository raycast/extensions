import { describe, expect, test } from "bun:test";

import { PulliError } from "./pulli-error";
import { withToolGuard } from "./tool-guard";

function failWith(error: unknown): Promise<never> {
	return withToolGuard(async () => {
		throw error;
	});
}

describe("withToolGuard", () => {
	test("passes the wrapped value through", async () => {
		await expect(withToolGuard(async () => 42)).resolves.toBe(42);
	});

	test.each([
		["not_running", "wire detail"],
		["timeout", "Pulli took too long to respond. Try again."],
		["transport", "Couldn't reach Pulli. Try again."],
		["fetch_finished", "wire detail"],
	] as const)("words <%s> for the model", async (code, expected) => {
		await expect(failWith(new PulliError(code, "wire detail"))).rejects.toThrow(expected);
	});

	test("rethrows any other failure unchanged", async () => {
		const failure = new Error("domain failure");

		await expect(failWith(failure)).rejects.toBe(failure);
	});
});
