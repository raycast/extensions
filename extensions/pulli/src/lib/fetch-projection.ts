import { fetchName } from "./display-name";
import { formatBytes } from "./format";
import type {
	CollectionItemStatus,
	ContentsSummary,
	Lane,
	Lifecycle,
	PackFileState,
	Stage,
	WaitReason,
} from "./generated/v1.generated";
import { isWaitingHalt } from "./halt-reason";
import type { DetailedCollectionItem, DetailedFetch, PackFile } from "./types";
import { match } from "ts-pattern";

/// Show Fetches / AI-tool placement: Fetch List, Scheduled, Finished. Occupancy
/// Queued is row wait-copy, not a lane.
export type FetchLane = Lane;

const FETCH_LANE_ORDER: readonly FetchLane[] = ["fetches", "scheduled", "finished"];

const FETCH_LANE_TITLE: Record<FetchLane, string> = {
	fetches: "Fetch List",
	scheduled: "Scheduled",
	finished: "Finished",
};

/// Product names for what a fetch is doing, for AI tools and row copy. One
/// name per stage and activity Core can publish.
export type ProductFetchStatus =
	| "fresh"
	| "awaiting-input"
	| "preparing"
	| "ready"
	| "unsealed"
	| "queued"
	| "connecting"
	| "retrying"
	| "fetching"
	| "seal-queued"
	| "sealing"
	| "deliver-queued"
	| "delivering"
	| "seeding"
	| "stopping"
	| "fetched";

/// What the AI tools say a fetch is doing. A resting row's lifecycle can't say
/// why it rests, so the tools name that from Core's halt and error.
export type ToolFetchStatus = ProductFetchStatus | "failed" | "paused" | "waiting" | "upload-pending";

export type FetchShapeName = "single" | ContentsSummary["kind"];

/// Compact fetch shape for AI tools — keeps model context small.
export interface FetchProjection {
	id: string;
	name: string;
	host: string;
	status: ToolFetchStatus;
	phase: DetailedFetch["phase"];
	startable: boolean;
	stoppable: boolean;
	lane: FetchLane;
	progress: number;
	size: string | null;
	shape: FetchShapeName;
}

/// A torrent pack's file for AI tools. No id: nothing pauses or resumes a
/// single file, so a handle would be one the model can't use. `state` is
/// `skipped` (not selected), `pending` (selected, not yet fetched) or `fetched`.
export interface PackFileProjection {
	index: number;
	path: string;
	size: string;
	state: PackFileState;
}

export interface FetchLaneSection {
	key: FetchLane;
	title: string;
	items: DetailedFetch[];
}

/// Active filter over Fetch List: live occupancy on the unscheduled placement.
export function isFetchListActive({ detail }: DetailedFetch): boolean {
	const onFetchList = detail.lane === "fetches";
	return onFetchList && detail.lifecycle.is_active;
}

/// Finished lane sorted newest-completed first. Pre-parses timestamps once per
/// item instead of inside the comparator.
export function selectFinishedFetches(items: readonly DetailedFetch[]): DetailedFetch[] {
	const stamped: { item: DetailedFetch; at: number }[] = [];
	for (const item of items) {
		if (item.detail.lane !== "finished") continue;
		stamped.push({ item, at: Date.parse(item.detail.completed_at ?? item.updated_at) });
	}
	stamped.sort((left, right) => right.at - left.at);
	return stamped.map((entry) => entry.item);
}

/// Whether a pack is moving bytes: some file is still pending and the files
/// hold different bytes than the last read. With no earlier read there is
/// nothing to compare, so it reads again soon rather than assume idle.
export function packFilesAreMoving(
	files: readonly Pick<PackFile, "state" | "have_bytes">[],
	previous: readonly Pick<PackFile, "have_bytes">[] | null,
): boolean {
	if (!files.some((file) => file.state === "pending")) return false;
	if (previous === null) return true;
	return totalHaveBytes(files) !== totalHaveBytes(previous);
}

function totalHaveBytes(files: readonly Pick<PackFile, "have_bytes">[]): number {
	return files.reduce((sum, file) => sum + file.have_bytes, 0);
}

export function groupByFetchLane(items: DetailedFetch[]): FetchLaneSection[] {
	const buckets: Record<FetchLane, DetailedFetch[]> = {
		fetches: [],
		scheduled: [],
		finished: [],
	};
	for (const item of items) {
		buckets[item.detail.lane].push(item);
	}
	return FETCH_LANE_ORDER.filter((lane) => buckets[lane].length > 0).map((lane) => ({
		key: lane,
		title: FETCH_LANE_TITLE[lane],
		items: buckets[lane],
	}));
}

/// Why a fetch waits decides its name wherever it waits.
const WAIT_STATUS = {
	slot: "queued",
	merge_seat: "seal-queued",
	delivery_seat: "deliver-queued",
	retry: "retrying",
	answer: "awaiting-input",
} as const satisfies Record<WaitReason, ProductFetchStatus>;

// Core publishes seed only as running and done only as idle. The other two
// pairs name the nearest status, so a pair a newer Core adds still reads
// sensibly instead of throwing.
const IDLE_STATUS = {
	setup: "fresh",
	download: "ready",
	assembly: "unsealed",
	deliver: "fetched",
	seed: "fetched",
	done: "fetched",
} as const satisfies Record<Stage, ProductFetchStatus>;

const RUNNING_STATUS = {
	setup: "preparing",
	download: "fetching",
	assembly: "sealing",
	deliver: "delivering",
	seed: "seeding",
	done: "fetched",
} as const satisfies Record<Stage, ProductFetchStatus>;

export function productStatus({ stage, activity }: Lifecycle): ProductFetchStatus {
	return match(activity)
		.returnType<ProductFetchStatus>()
		.with({ kind: "waiting" }, (matchedActivity) => {
			return WAIT_STATUS[matchedActivity.reason];
		})
		.with({ kind: "starting" }, () => {
			return "connecting";
		})
		.with({ kind: "stopping" }, () => {
			return "stopping";
		})
		.with({ kind: "idle" }, () => {
			return IDLE_STATUS[stage];
		})
		.with({ kind: "running" }, () => {
			return RUNNING_STATUS[stage];
		})
		.exhaustive();
}

export function isAtRest({ detail }: Pick<DetailedFetch, "detail">): boolean {
	return detail.lifecycle.activity.kind === "idle";
}

/// Whether Pulli starts the fetch again by itself. `self_healing` covers hosts
/// that send no `halt_kind`.
export function isWaitingToResume({ detail }: Pick<DetailedFetch, "detail">): boolean {
	return isWaitingHalt(detail.halt_kind) || detail.remedy === "self_healing";
}

/// A collection whose items failed for different reasons has no halt and reads
/// `queued` in `phase`, so `error` decides. `phase` covers a failed upload on
/// hosts that leave it out of `detail`.
function toolStatus(item: DetailedFetch): ToolFetchStatus {
	const { detail, phase } = item;
	if (!isAtRest(item)) return productStatus(detail.lifecycle);
	if (phase === "stopped") return "paused";
	if (isWaitingToResume(item)) return "waiting";
	if (detail.error || phase === "failed") return "failed";
	if (detail.lifecycle.stage === "deliver") return "upload-pending";
	return productStatus(detail.lifecycle);
}

export function progressPercent({ detail }: Pick<DetailedFetch, "detail">): number {
	return Math.round(detail.progress_basis_points / 100);
}

/// The fetch's size as text, or null while Pulli doesn't know it.
export function fetchSize({ detail }: Pick<DetailedFetch, "detail">): string | null {
	return detail.size_bytes === null ? null : formatBytes(detail.size_bytes);
}

export function projectPackFile(file: PackFile): PackFileProjection {
	return {
		index: file.index,
		path: file.path,
		size: formatBytes(file.size_bytes),
		state: file.state,
	};
}

/// The model only sees the list it is given, so a row this build can't read is
/// named in the answer rather than dropped silently.
export function unreadableRowsNotice(unreadable: number): string {
	return `${unreadable} ${unreadable === 1 ? "row" : "rows"} this extension can't read, so ${unreadable === 1 ? "it is" : "they are"} not in the list. Updating the extension may fix it.`;
}

export type CollectionItemProjection = {
	ordinal: number;
	name: string;
	status: CollectionItemStatus;
};

export function projectCollectionItem(item: DetailedCollectionItem): CollectionItemProjection {
	return {
		ordinal: item.ordinal,
		name: item.name,
		status: item.status,
	};
}

export function projectFetch(item: DetailedFetch): FetchProjection {
	return {
		id: item.id,
		name: fetchName(item),
		host: item.detail.host,
		status: toolStatus(item),
		phase: item.phase,
		startable: item.detail.startable,
		stoppable: item.detail.stoppable,
		lane: item.detail.lane,
		progress: progressPercent(item),
		size: fetchSize(item),
		shape: item.detail.contents?.kind ?? "single",
	};
}
