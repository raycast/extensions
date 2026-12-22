import { beforeEach, describe, expect, test } from "bun:test";

import { mockRaycastApi, open, resetShowToast, showToast } from "../../test-support/fake-raycast-api";

mockRaycastApi();

const { PulliError } = await import("./pulli-error");
const { showErrorToast } = await import("./error-toast");

describe("showErrorToast", () => {
	beforeEach(resetShowToast);

	test.each([
		["timeout", "Pulli timed out"],
		["capability_unsupported", "Update Pulli"],
		["invalid_request", "Pulli rejected the request"],
	] as const)("titles <%s> and keeps the error's own message", async (code, title) => {
		await showErrorToast(new PulliError(code, "what happened"));

		expect(showToast).toHaveBeenCalledWith({ style: "failure", title, message: "what happened" });
	});

	test("not listening offers to open Settings on the switch", async () => {
		await showErrorToast(new PulliError("not_running", "what happened"));

		expect(showToast).toHaveBeenCalledWith({
			style: "failure",
			title: "Pulli isn't listening",
			message: "what happened",
			primaryAction: { title: "Open Preferences", onAction: expect.any(Function) },
		});
		await showToast.mock.calls[0]?.[0].primaryAction?.onAction();
		expect(open).toHaveBeenCalledWith("pulli-dev://settings/connected-apps");
	});

	test("anything else stays unexpected", async () => {
		await showErrorToast(new Error("boom"));
		expect(showToast).toHaveBeenCalledWith({ style: "failure", title: "Unexpected error", message: "boom" });

		await showErrorToast("string-error");
		expect(showToast).toHaveBeenCalledWith({ style: "failure", title: "Unexpected error", message: "string-error" });
	});
});
