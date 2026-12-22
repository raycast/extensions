import { describe, expect, test } from "bun:test";

import {
	canControlFetch,
	canFetchAgainFromScratch,
	canMoveFetchToTrash,
	fetchRowSubtitle,
	packFileStateLabel,
	type CollectionSummary,
} from "./fetch-row-copy";
import { fakeFetch, lifecycles } from "../../test-support/fake-fetch";
import type { FetchDetail } from "./generated/v1.generated";

function row(detail: Partial<FetchDetail> = {}) {
	return fakeFetch({ detail });
}

/// A playlist collection's contents: no children counted until a test says so.
function collection(counts: Partial<CollectionSummary> = {}): CollectionSummary {
	return { kind: "collection", children: 0, done: 0, expected: null, ...counts };
}

describe("fetchRowSubtitle", () => {
	test("names file-list counts", () => {
		expect(fetchRowSubtitle(row({ contents: collection({ done: 2, expected: 5 }) }))).toBe("2 of 5 files");
		expect(
			fetchRowSubtitle(row({ contents: { kind: "torrent_pack", file_count: 4, selected_count: 3, fetched_count: 1 } })),
		).toBe("1 of 3 files");
		expect(fetchRowSubtitle(row({ contents: collection({ children: 3 }) }))).toBe("0 of 3 files");
		expect(fetchRowSubtitle(row({ contents: collection() }))).toBe("Files");
	});

	test("self-healing copy wins over phase copy", () => {
		expect(fetchRowSubtitle(row({ remedy: "self_healing", lifecycle: lifecycles.open }))).toBe(
			"Connection lost, waiting to resume",
		);
	});

	test("live transfer includes progress, speed, and remaining", () => {
		expect(fetchRowSubtitle(row({ remaining_seconds: 180 }))).toBe("42%  •  1.2 MB/s  •  3 Minutes left");
		expect(fetchRowSubtitle(row({ bytes_per_second: null }))).toBe("42%");
	});

	test.each([
		["queued", "Waiting for a slot"],
		["retrying", "Retrying…"],
		["connecting", "Connecting…"],
		["preparing", "Resolving…"],
		["awaitingInput", "Needs input in Pulli"],
		["sealQueued", "Waiting to finish"],
		["sealing", "Finishing…"],
		["deliverQueued", "Waiting to upload"],
		["stoppingDownload", "Stopping…"],
		["seeding", "12.0 MB"],
	] as const)("a %s row reads %s", (state, subtitle) => {
		expect(fetchRowSubtitle(row({ lifecycle: lifecycles[state] }))).toBe(subtitle);
	});

	test("done rows use size unless an error overlay is present", () => {
		const done = { lifecycle: lifecycles.completed, completed: true };
		expect(fetchRowSubtitle(row(done))).toBe("12.0 MB");
		expect(fetchRowSubtitle(row({ ...done, size_bytes: null }))).toBe("Fetched");
		expect(fetchRowSubtitle(row({ ...done, error: true, halt_code: "NETWORK:TIMEOUT" }))).toBe("Connection timed out");
		expect(fetchRowSubtitle(row({ ...done, checksum_verification: "expected_but_unresolved" }))).toBe(
			"Couldn't verify the publisher checksum",
		);
		expect(fetchRowSubtitle(row({ ...done, checksum_verification: "mismatch" }))).toBe(
			"File doesn't match the publisher checksum",
		);
	});

	test.each([
		[{ remedy: "manual_refresh" }, "Failed. Refresh metadata in Pulli"],
		[{ remedy: "restart" }, "Failed. Start over"],
		[{ remedy: "refresh_link" }, "Link expired. Refresh it in Pulli"],
		[{ halt_code: "FETCH:USER_STOPPED" }, "42%"],
		[{ halt_code: "FETCH:USER_STOPPED", progress_basis_points: 0 }, undefined],
		[{ halt_code: "FETCH:SCHEDULER_PAUSED" }, "42%  •  Paused by the schedule"],
		[{ halt_code: "FETCH:SCHEDULER_PAUSED", progress_basis_points: 0 }, "Paused by the schedule"],
		[{ lifecycle: lifecycles.unsealed, progress_basis_points: 10_000 }, "Finishing leftover"],
		[
			{ lifecycle: lifecycles.unsealed, halt_code: "FETCH:USER_STOPPED", progress_basis_points: 10_000 },
			"Finishing leftover",
		],
		[{ error: true, halt_code: "DISK:ERROR" }, "Couldn't save to disk"],
		[{ error: true }, "Failed"],
		[{ progress_basis_points: 0 }, undefined],
		[{ halt_code: "FETCH:USER_STOPPED", contents: collection({ children: 3 }) }, "0 of 3 files"],
	] as const)("an idle row with %o reads %s", (detail, subtitle) => {
		expect(fetchRowSubtitle(row({ lifecycle: lifecycles.open, ...detail }))).toBe(subtitle);
	});
});

describe("packFileStateLabel", () => {
	test("names a file by its selection, its completion, or its byte percent in flight", () => {
		expect(packFileStateLabel({ state: "skipped", size_bytes: 1_000, have_bytes: 0 })).toBe("Skipped");
		expect(packFileStateLabel({ state: "fetched", size_bytes: 1_000, have_bytes: 1_000 })).toBe("Fetched");
		expect(packFileStateLabel({ state: "pending", size_bytes: 1_000, have_bytes: 250 })).toBe("25%");
		expect(packFileStateLabel({ state: "pending", size_bytes: 0, have_bytes: 0 })).toBe("0%");
	});
});

describe("canControlFetch", () => {
	test.each([
		[{ startable: true, stoppable: false }, true],
		[{ startable: false, stoppable: true }, true],
		[{ startable: false, stoppable: false, remedy: "manual_refresh" }, true],
		[{ startable: false, stoppable: false, lifecycle: lifecycles.awaitingInput }, true],
		[{ startable: false, stoppable: false }, false],
	] as const)("a parent with files and %o is controllable: %s", (detail, controllable) => {
		expect(canControlFetch(row({ contents: collection(), ...detail }))).toBe(controllable);
	});
});

describe("canMoveFetchToTrash", () => {
	const done = { lifecycle: lifecycles.completed, completed: true };

	test.each([
		[done, true],
		[{ ...done, path: "" }, false],
		[{ ...done, contents: { kind: "torrent_pack", file_count: 2, selected_count: 2, fetched_count: 2 } }, false],
		[{ completed: false }, false],
	] as const)("a row with %o can go to Trash: %s", (detail, allowed) => {
		expect(canMoveFetchToTrash(row(detail))).toBe(allowed);
	});
});

describe("canFetchAgainFromScratch", () => {
	test.each([
		[{ remedy: "restart" }, true],
		[{ error: true, halt_code: "DISK:ERROR", lifecycle: lifecycles.open }, true],
		[{ error: true, halt_code: "FETCH:USER_STOPPED", lifecycle: lifecycles.open }, false],
		[{ error: true, halt_code: "DISK:ERROR", lifecycle: lifecycles.downloading }, false],
		[{ error: true, halt_code: "DISK:ERROR", lifecycle: lifecycles.completed }, false],
	] as const)("a row with %o may start from scratch: %s", (detail, allowed) => {
		expect(canFetchAgainFromScratch(row(detail))).toBe(allowed);
	});
});
