import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";

import { fakeFetch, lifecycles } from "../../test-support/fake-fetch";
import type { Lifecycle } from "../lib/generated/v1.generated";
import { mockRaycastApi } from "../../test-support/fake-raycast-api";

mockRaycastApi();

const client = await import("../lib/pulli-client");
const { confirmation, default: resumeFetchesTool } = await import("./resume-fetches");

const lifecycleOfId: Record<string, Lifecycle> = { f_running: lifecycles.downloading, f_retrying: lifecycles.retrying };

describe("resume-fetches tool", () => {
	beforeEach(() => {
		spyOn(client, "startFetch").mockResolvedValue(undefined);
		spyOn(client, "readFetch").mockImplementation(async (id) =>
			fakeFetch({ id, detail: { lifecycle: lifecycleOfId[id] ?? lifecycles.open } }),
		);
	});

	afterEach(() => {
		mock.restore();
	});

	test("empty ids fail before any call", async () => {
		await expect(resumeFetchesTool({ ids: [] })).rejects.toThrow("Provide at least one fetch id from list-fetches.");
		expect(client.startFetch).not.toHaveBeenCalled();
	});

	test("omitted fromScratch starts without discarding progress", async () => {
		await expect(resumeFetchesTool({ ids: ["f_4"] })).resolves.toEqual({
			resumed: ["f_4"],
			failed: [],
			fromScratch: false,
		});
		expect(client.startFetch).toHaveBeenCalledWith("f_4");
	});

	test("from scratch forces an idle or retry-waiting fetch and refuses a running one", async () => {
		await expect(resumeFetchesTool({ ids: ["f_running", "f_4", "f_retrying"], fromScratch: true })).resolves.toEqual({
			resumed: ["f_4", "f_retrying"],
			failed: [{ id: "f_running", error: "It is running, so it was not restarted. Pause it first." }],
			fromScratch: true,
		});
		expect(client.startFetch).toHaveBeenCalledTimes(2);
		expect(client.startFetch).toHaveBeenCalledWith("f_4", { force: true });
		expect(client.startFetch).toHaveBeenCalledWith("f_retrying", { force: true });
	});

	test("confirmation names resume vs from scratch", async () => {
		await expect(confirmation({ ids: ["f_4"] })).resolves.toEqual({
			message: "Resume this fetch?",
			info: [{ name: "IDs", value: "f_4" }],
		});
		await expect(confirmation({ ids: ["f_4", "f_5"], fromScratch: true })).resolves.toMatchObject({
			message: "From scratch 2 fetches?",
		});
	});
});
