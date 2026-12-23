import { formatDuration, formatSpeed } from "./format";
import { formatHaltReason, hasChecksumCaveat, isRestingHalt, isSilentHalt } from "./halt-reason";
import { fetchSize, productStatus, progressPercent, type ProductFetchStatus } from "./fetch-projection";
import type { ContentsSummary } from "./generated/v1.generated";
import type { DetailedFetch, PackFile } from "./types";
import { match } from "ts-pattern";

export type CollectionSummary = Extract<ContentsSummary, { kind: "collection" }>;
export type TorrentPackSummary = Extract<ContentsSummary, { kind: "torrent_pack" }>;

type RowDetail = Pick<DetailedFetch, "detail">;

/// A collection or a torrent pack lists its files under the row.
export function hasFileList({ detail }: RowDetail): boolean {
	return detail.contents !== null;
}

/// The files a file-list row holds: a pack's selected files, a collection's child count.
export function fileListCount({ detail }: RowDetail): number | null {
	return match(detail.contents)
		.with(null, () => {
			return null;
		})
		.with({ kind: "collection" }, (counts) => {
			return counts.expected ?? counts.children;
		})
		.with({ kind: "torrent_pack" }, (summary) => {
			return summary.selected_count;
		})
		.exhaustive();
}

export function fileListCountLabel(item: RowDetail): string | null {
	const total = fileListCount(item);
	return total != null ? `${total} ${total === 1 ? "file" : "files"}` : null;
}

/// One pack file's state. Skipped is the selection's word, fetched is the
/// dictionary's. A file still in flight shows its byte percent, as the shell's
/// file row does: core reports no per-file activity, so "Fetching" would be a guess.
export function packFileStateLabel(file: Pick<PackFile, "state" | "size_bytes" | "have_bytes">): string {
	return match(file.state)
		.with("skipped", () => {
			return "Skipped";
		})
		.with("fetched", () => {
			return "Fetched";
		})
		.with("pending", () => {
			return `${file.size_bytes === 0 ? 0 : Math.round((file.have_bytes / file.size_bytes) * 100)}%`;
		})
		.exhaustive();
}

/// What a pack's file list says about the user's pick. The row counts selected
/// files and the list shows every file, so only a partial pick makes the two
/// differ; a full pick has nothing to add.
export function packSelectionCopy(summary: Pick<TorrentPackSummary, "file_count" | "selected_count">): string | null {
	return summary.selected_count < summary.file_count
		? `${summary.selected_count} of ${summary.file_count} selected`
		: null;
}

/// What only the Mac app can carry out: answer a fetch's question, Review a
/// changed file, or re-capture an expired link from its page. Starting the row here would
/// only send the same refused request again.
export function needsPulliHandoff({ detail }: RowDetail): boolean {
	return (
		productStatus(detail.lifecycle) === "awaiting-input" ||
		detail.remedy === "manual_refresh" ||
		detail.remedy === "refresh_link"
	);
}

/// Core owns start/stop (`startable` / `stoppable`: parents only). Do not
/// re-derive from `contents` — a collection or pack row can still be startable
/// or stoppable. A Pulli handoff is not a file-list rule.
export function canControlFetch(item: RowDetail): boolean {
	return item.detail.startable || item.detail.stoppable || needsPulliHandoff(item);
}

/// Finished file with a real path. An empty path has nothing to move;
/// Core still drops the row, which is Remove from Pulli.
export function canMoveFetchToTrash({ detail }: RowDetail): boolean {
	return detail.contents === null && detail.completed && detail.path.length > 0;
}

/// Force-restart path: only when integrity/remedy says restart, or a
/// real error halt (not a silent pause) while the row is idle-ish.
export function canFetchAgainFromScratch({ detail }: RowDetail): boolean {
	if (detail.remedy === "restart") return true;
	if (!detail.error) return false;
	if (isSilentHalt(detail.halt_code)) return false;
	return !detail.lifecycle.is_active && detail.lifecycle.stage !== "done";
}

/// A row the user must see before anything else about it: a failure, a pause
/// Pulli will end or a connection that dropped. It says so in place of a file count.
function needsAttention({ detail }: RowDetail): boolean {
	if (detail.remedy !== "none") return true;
	if (isRestingHalt(detail.halt_code)) return false;
	return detail.error || isSilentHalt(detail.halt_code);
}

/// A single download that isn't running but has bytes to resume from. A pack or
/// a collection counts its files instead.
export function hasPartialProgress(item: RowDetail): boolean {
	const { contents, progress_basis_points: progress } = item.detail;
	return contents === null && progress < 10_000 && progressPercent(item) > 0;
}

/// Nothing for a row at rest that never got any bytes: its name and size are
/// all there is to say.
export function fetchRowSubtitle(item: DetailedFetch): string | undefined {
	if (item.detail.remedy === "self_healing") {
		return "Connection lost, waiting to resume";
	}
	const { contents } = item.detail;
	if (contents !== null && !needsAttention(item)) return fileListSubtitle(contents);

	return STATUS_SUBTITLE[productStatus(item.detail.lifecycle)](item);
}

function fileListSubtitle(contents: ContentsSummary): string {
	return match(contents)
		.with({ kind: "collection" }, ({ done, expected, children }) => {
			const total = expected ?? children;
			return total > 0 ? `${done} of ${total} files` : "Files";
		})
		.with({ kind: "torrent_pack" }, (summary) => {
			return summary.selected_count > 0 ? `${summary.fetched_count} of ${summary.selected_count} files` : "Files";
		})
		.exhaustive();
}

const STATUS_SUBTITLE = {
	fetching: subtitleForTransfer,
	retrying: () => "Retrying…",
	fetched: subtitleForDone,
	seeding: subtitleForDone,
	queued: () => "Waiting for a slot",
	connecting: () => "Connecting…",
	preparing: () => "Resolving…",
	"awaiting-input": () => "Needs input in Pulli",
	"seal-queued": () => "Waiting to finish",
	sealing: () => "Finishing…",
	"deliver-queued": () => "Waiting to upload",
	delivering: () => "Uploading…",
	stopping: () => "Stopping…",
	unsealed: (item) => subtitleForIdle(item, "Finishing leftover"),
	ready: (item) => subtitleForIdle(item),
	fresh: (item) => subtitleForIdle(item),
} as const satisfies Record<ProductFetchStatus, (item: DetailedFetch) => string | undefined>;

function subtitleForTransfer(item: DetailedFetch): string {
	const { bytes_per_second: speed, remaining_seconds: remaining } = item.detail;
	const segments = [`${progressPercent(item)}%`];
	if (speed !== null) segments.push(formatSpeed(speed));
	if (remaining !== null) segments.push(`${formatDuration(remaining)} left`);
	return segments.join("  •  ");
}

function subtitleForDone(item: DetailedFetch): string {
	const { error, halt_code: haltCode, checksum_verification: checksum } = item.detail;
	const overlay = formatHaltReason(haltCode, checksum);
	// A checksum caveat is a stamp on a done row, never an error.
	const flagged = error || hasChecksumCaveat(checksum);
	if (flagged && overlay) return overlay;
	return fetchSize(item) ?? "Fetched";
}

function subtitleForIdle(item: DetailedFetch, vacant?: string): string | undefined {
	const { detail } = item;
	if (detail.remedy === "manual_refresh") return "Failed. Refresh metadata in Pulli";
	if (detail.remedy === "refresh_link") return "Link expired. Refresh it in Pulli";
	if (detail.remedy === "restart") return "Failed. Start over";
	const progress = hasPartialProgress(item) ? `${progressPercent(item)}%` : undefined;
	if (isRestingHalt(detail.halt_code)) return progress ?? vacant;
	const reason = formatHaltReason(detail.halt_code, detail.checksum_verification);
	if (detail.error) return reason ?? "Failed";
	const state = reason ?? vacant;
	return progress && state ? `${progress}  •  ${state}` : (progress ?? state);
}
