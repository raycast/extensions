import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";

import { mockRaycastApi } from "../../test-support/fake-raycast-api";
import { PulliError } from "../lib/pulli-error";

mockRaycastApi();

const client = await import("../lib/pulli-client");
const { confirmation, default: pauseFetchesTool } = await import("./pause-fetches");

/// Stops every id but the ones given a failure.
function stopping(failures: Record<string, PulliError> = {}) {
	return spyOn(client, "stopFetch").mockImplementation(async (id) => {
		const failure = failures[id];
		if (failure) throw failure;
	});
}

describe("pause-fetches tool", () => {
	afterEach(() => {
		mock.restore();
	});

	test("empty ids fail before any call", async () => {
		const stop = stopping();

		await expect(pauseFetchesTool({ ids: [] })).rejects.toThrow("Provide at least one fetch id from list-fetches.");
		expect(stop).not.toHaveBeenCalled();
	});

	test("stops each id on its own and reports each one that failed", async () => {
		const stop = stopping({ f_3: new PulliError("fetch_finished", "That fetch has already finished.") });

		await expect(pauseFetchesTool({ ids: ["f_3", "f_8"] })).resolves.toEqual({
			paused: ["f_8"],
			failed: [{ id: "f_3", error: "That fetch has already finished." }],
		});
		expect(stop.mock.calls).toEqual([["f_3"], ["f_8"]]);
	});

	test("a failure that would meet every id is the tool's failure", async () => {
		const unreachable = new PulliError("transport", "x");
		const stop = stopping({ f_3: unreachable, f_8: unreachable });

		await expect(pauseFetchesTool({ ids: ["f_3", "f_8"] })).rejects.toThrow("Couldn't reach Pulli.");
		expect(stop).toHaveBeenCalledTimes(1);
	});

	test("once one id worked, a later failure is reported beside it", async () => {
		stopping({ f_8: new PulliError("timeout", "x") });

		await expect(pauseFetchesTool({ ids: ["f_3", "f_8"] })).resolves.toEqual({
			paused: ["f_3"],
			failed: [{ id: "f_8", error: "Pulli took too long to respond. Try again." }],
		});
	});

	test("confirmation is singular or plural", async () => {
		await expect(confirmation({ ids: ["f_3"] })).resolves.toEqual({
			message: "Pause this fetch?",
			info: [{ name: "IDs", value: "f_3" }],
		});
		await expect(confirmation({ ids: ["f_3", "f_8"] })).resolves.toMatchObject({
			message: "Pause 2 fetches?",
		});
	});
});
