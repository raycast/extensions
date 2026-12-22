import { describe, expect, test } from "bun:test";

import {
	groupByFetchLane,
	isFetchListActive,
	projectFetch,
	packFilesAreMoving,
	projectPackFile,
	type ProductFetchStatus,
} from "./fetch-projection";
import { fakeFetch, fakePackFile, lifecycles } from "../../test-support/fake-fetch";
import type { Lifecycle } from "./generated/v1.generated";

describe("isFetchListActive", () => {
	test("is live occupancy on Fetch List, including permit wait", () => {
		expect(isFetchListActive(fakeFetch())).toBe(true);
		expect(isFetchListActive(fakeFetch({ detail: { lifecycle: lifecycles.queued } }))).toBe(true);
		expect(isFetchListActive(fakeFetch({ detail: { lifecycle: lifecycles.open } }))).toBe(false);
	});

	test("does not treat scheduled or finished in-flight as Fetch List Active", () => {
		expect(isFetchListActive(fakeFetch({ detail: { lane: "scheduled", lifecycle: lifecycles.preparing } }))).toBe(
			false,
		);
		expect(isFetchListActive(fakeFetch({ detail: { lane: "finished", lifecycle: lifecycles.seeding } }))).toBe(false);
	});
});

describe("packFilesAreMoving", () => {
	const pending = (haveBytes: number) => fakePackFile({ have_bytes: haveBytes });

	test("a pending file whose bytes changed since the last read is moving", () => {
		expect(packFilesAreMoving([pending(300)], [{ have_bytes: 100 }])).toBe(true);
	});

	test("a pack whose bytes did not change is idle: paused, queued or halted", () => {
		expect(packFilesAreMoving([pending(300)], [{ have_bytes: 300 }])).toBe(false);
	});

	test("the first read has nothing to compare, so a pending pack reads again soon", () => {
		expect(packFilesAreMoving([pending(0)], null)).toBe(true);
	});

	test("no pending file is idle even when bytes changed", () => {
		expect(packFilesAreMoving([{ state: "fetched", have_bytes: 500 }], [{ have_bytes: 100 }])).toBe(false);
	});
});

describe("projectPackFile", () => {
	test("sizes the file as text and carries no id for a single-file action", () => {
		expect(projectPackFile(fakePackFile({ index: 3, path: "Season 1/S01E03.mkv", state: "skipped" }))).toEqual({
			index: 3,
			path: "Season 1/S01E03.mkv",
			size: "1.5 MB",
			state: "skipped",
		});
	});
});

describe("groupByFetchLane", () => {
	test("sections by Fetch List / Scheduled / Finished and omits empty placements", () => {
		const live = fakeFetch({ id: "f_1" });
		const idle = fakeFetch({ id: "f_2", detail: { lifecycle: lifecycles.open } });
		const finished = fakeFetch({ id: "f_3", detail: { lane: "finished", lifecycle: lifecycles.completed } });

		expect(groupByFetchLane([live, finished, idle])).toEqual([
			{ key: "fetches", title: "Fetch List", items: [live, idle] },
			{ key: "finished", title: "Finished", items: [finished] },
		]);
	});
});

describe("projectFetch", () => {
	test("keeps the compact tool shape", () => {
		expect(projectFetch(fakeFetch())).toEqual({
			id: "f_7",
			name: "archive.zip",
			host: "cdn.example.com",
			status: "fetching",
			lane: "fetches",
			progress: 42,
			size: "12.0 MB",
			shape: "single",
		});
	});

	// The names AI tools see: a tool prompt and saved answers rely on them.
	test("names every lifecycle the way the AI tool always has", () => {
		const names: [Lifecycle, ProductFetchStatus][] = [
			[lifecycles.fresh, "fresh"],
			[lifecycles.preparing, "preparing"],
			[lifecycles.awaitingInput, "awaiting-input"],
			[lifecycles.open, "ready"],
			[lifecycles.queued, "queued"],
			[lifecycles.connecting, "connecting"],
			[lifecycles.downloading, "fetching"],
			[lifecycles.retrying, "retrying"],
			[lifecycles.stoppingDownload, "stopping"],
			[lifecycles.unsealed, "unsealed"],
			[lifecycles.sealQueued, "seal-queued"],
			[lifecycles.sealing, "sealing"],
			[lifecycles.deliverQueued, "deliver-queued"],
			[lifecycles.seeding, "seeding"],
			[lifecycles.completed, "fetched"],
		];
		for (const [lifecycle, status] of names) {
			expect(projectFetch(fakeFetch({ detail: { lifecycle } })).status).toBe(status);
		}
	});

	test("falls back to the url while Pulli has no name, and to no size", () => {
		const unresolved = projectFetch(fakeFetch({ filename: "", detail: { size_bytes: null } }));

		expect(unresolved.name).toBe("https://cdn.example.com/archive.zip");
		expect(unresolved.size).toBeNull();
	});
});
