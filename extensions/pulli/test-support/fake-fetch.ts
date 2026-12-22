import type { Activity, FetchDetail, Lifecycle, Stage } from "../src/lib/generated/v1.generated";
import type { DetailedCollectionItem, DetailedFetch, PackFile } from "../src/lib/types";

function lifecycleOf(stage: Stage, activity: Activity, isActive: boolean): Lifecycle {
	return { stage, activity, is_active: isActive };
}

/// Every stage and activity pair Core publishes, named for the fetch state it
/// stands for.
export const lifecycles = {
	fresh: lifecycleOf("setup", { kind: "idle" }, false),
	preparing: lifecycleOf("setup", { kind: "running" }, true),
	awaitingInput: lifecycleOf("setup", { kind: "waiting", reason: "answer" }, false),
	open: lifecycleOf("download", { kind: "idle" }, false),
	queued: lifecycleOf("download", { kind: "waiting", reason: "slot" }, true),
	connecting: lifecycleOf("download", { kind: "starting" }, true),
	downloading: lifecycleOf("download", { kind: "running" }, true),
	retrying: lifecycleOf("download", { kind: "waiting", reason: "retry" }, true),
	stoppingDownload: lifecycleOf("download", { kind: "stopping" }, true),
	unsealed: lifecycleOf("assembly", { kind: "idle" }, false),
	sealQueued: lifecycleOf("assembly", { kind: "waiting", reason: "merge_seat" }, true),
	sealing: lifecycleOf("assembly", { kind: "running" }, true),
	deliverQueued: lifecycleOf("deliver", { kind: "waiting", reason: "delivery_seat" }, true),
	seeding: lifecycleOf("seed", { kind: "running" }, true),
	completed: lifecycleOf("done", { kind: "idle" }, false),
} as const;

export function fakeDetail(overrides: Partial<FetchDetail> = {}): FetchDetail {
	return {
		lane: "fetches",
		priority: 0,
		host: "cdn.example.com",
		path: "/tmp/archive.zip",
		lifecycle: lifecycles.downloading,
		progress_basis_points: 4_160,
		size_bytes: 12_000_000,
		bytes_per_second: 1_200_000,
		remaining_seconds: null,
		startable: false,
		stoppable: true,
		completed: false,
		error: false,
		remedy: "none",
		checksum_verification: "not_expected",
		completed_at: null,
		halt_code: null,
		contents: null,
		...overrides,
	};
}

/// A fetch as `?detail=full` sends it while downloading, for tests that
/// override only the fields they care about.
export function fakeFetch({
	detail,
	...overrides
}: { id?: string; filename?: string; updated_at?: string; detail?: Partial<FetchDetail> } = {}): DetailedFetch {
	return {
		id: "f_7",
		url: "https://cdn.example.com/archive.zip",
		filename: "archive.zip",
		created_at: "2026-08-16T00:00:00Z",
		updated_at: "2026-08-16T00:00:00Z",
		phase: "downloading",
		progress: { done_bytes: 4_992_000, total_bytes: 12_000_000, bytes_per_second: 1_200_000 },
		...overrides,
		detail: fakeDetail(detail),
	};
}

/// A collection item keyed by its ordinal. A finished item by default, so a
/// test that needs a file on disk gets one without a setup step.
export function fakeCollectionItem(overrides: Partial<DetailedCollectionItem> = {}): DetailedCollectionItem {
	return {
		ordinal: 0,
		name: "episode.mkv",
		status: "completed",
		url: "https://cdn.example.com/episode.mkv",
		path: "/tmp/episode.mkv",
		detail: { lifecycle: lifecycles.completed, size_bytes: 2_000_000, completed: true },
		...overrides,
	};
}

/// A torrent pack file: selected and not yet fetched by default.
export function fakePackFile(overrides: Partial<PackFile> = {}): PackFile {
	return {
		index: 0,
		path: "Season 1/S01E01.mkv",
		size_bytes: 1_500_000,
		have_bytes: 0,
		state: "pending",
		...overrides,
	};
}
