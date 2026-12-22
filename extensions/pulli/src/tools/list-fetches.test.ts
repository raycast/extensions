import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";

import { mockRaycastApi } from "../../test-support/fake-raycast-api";
import { fakeFetch, lifecycles } from "../../test-support/fake-fetch";
import type { DetailedFetch } from "../lib/types";

mockRaycastApi();

const client = await import("../lib/pulli-client");
const { default: listFetchesTool } = await import("./list-fetches");

function listing(items: DetailedFetch[], unreadable = 0): void {
	spyOn(client, "listFetches").mockResolvedValue({ items, unreadable });
}

const live = fakeFetch({ id: "f_1" });
const waiting = fakeFetch({ id: "f_2", detail: { lifecycle: lifecycles.queued } });
const idle = fakeFetch({ id: "f_3", detail: { lifecycle: lifecycles.open } });
const scheduled = fakeFetch({ id: "f_4", detail: { lane: "scheduled", lifecycle: lifecycles.preparing } });

describe("list-fetches tool", () => {
	afterEach(() => {
		mock.restore();
	});

	test("lane fetches is Fetch List, including idle leftover and permit wait", async () => {
		listing([live, waiting, idle, scheduled]);

		const result = await listFetchesTool({ lane: "fetches" });

		expect(result.fetches.map((row) => row.id)).toEqual(["f_1", "f_2", "f_3"]);
	});

	test("active is a Fetch List filter, not a Queued leftover bucket", async () => {
		listing([live, waiting, idle, scheduled]);

		const result = await listFetchesTool({ active: true });

		expect(result.fetches.map((row) => row.id)).toEqual(["f_1", "f_2"]);
	});

	test("rows this extension cannot read are counted for the model, not dropped silently", async () => {
		listing([live], 2);

		const result = await listFetchesTool({});

		expect(result.unreadableRows).toBe(2);
		expect(result.notice).toContain("2 rows this extension can't read");
	});
});
