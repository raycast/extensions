import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";

import { mockRaycastApi } from "../../test-support/fake-raycast-api";

mockRaycastApi();

const client = await import("../lib/pulli-client");
const { confirmation, default: setSchedulerTool } = await import("./set-scheduler");

describe("set-scheduler tool", () => {
	beforeEach(() => {
		spyOn(client, "setSchedulerMode").mockResolvedValue(undefined);
	});

	afterEach(() => {
		mock.restore();
	});

	test.each(["active", "sleep"] as const)("forces the gate %s", async (mode) => {
		await expect(setSchedulerTool({ mode })).resolves.toEqual({ mode });
		expect(client.setSchedulerMode).toHaveBeenCalledWith(mode);
	});

	test("confirmation matches the mode", async () => {
		await expect(confirmation({ mode: "active" })).resolves.toEqual({
			message: "Force the scheduler active?",
			info: [{ name: "Mode", value: "active" }],
		});
		await expect(confirmation({ mode: "sleep" })).resolves.toMatchObject({
			message: "Force the scheduler to sleep?",
		});
	});
});
