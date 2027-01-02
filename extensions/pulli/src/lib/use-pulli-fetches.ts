import { FILES_LOAD_FAILED_TITLE } from "./fetch-list-copy";
import { packFilesAreMoving } from "./fetch-projection";
import { listCollectionItems, listFetches, listTorrentPackFiles } from "./pulli-client";
import { usePoller } from "./use-poller";
import type { DetailedCollectionItem, DetailedFetch } from "./types";

// Live list of fetches, polled: a detailed list is a snapshot with no push.
// Active rows keep a 2s tick; idle lists back off so Raycast does not
// re-render an unchanged list forever.
// The list holds roots only. A collection's items and a pack's files load on their own.

const ACTIVE_POLL_MS = 2_000;
const IDLE_POLL_MS = 8_000;

export function usePulliList() {
	const { data, error, isLoading, hasLoaded, refresh } = usePoller(listFetches, {
		activeMs: ACTIVE_POLL_MS,
		idleMs: IDLE_POLL_MS,
		isActive: ({ items }) => hasActiveFetch(items),
		failureTitle: "Failed to read fetches",
	});

	return {
		items: data?.items ?? [],
		unreadable: data?.unreadable ?? 0,
		error,
		isLoading,
		hasLoaded,
		refresh,
	};
}

/// A pack's files, polled at the active rate while the pack is moving bytes.
/// The list itself says so: a pending file whose bytes changed since the last
/// read. A paused, queued or halted pack stops changing, so it idles instead of
/// re-reading and re-rendering every file each 2 s. The row this screen was
/// opened from is a snapshot and would go stale, so it is not consulted.
export function usePulliPackFiles(packId: string) {
	const { data, error, isLoading, hasLoaded, refresh } = usePoller(() => listTorrentPackFiles(packId), {
		activeMs: ACTIVE_POLL_MS,
		idleMs: IDLE_POLL_MS,
		isActive: (list, previous) => packFilesAreMoving(list.files, previous?.files ?? null),
		failureTitle: FILES_LOAD_FAILED_TITLE,
	});

	return {
		files: data?.files ?? [],
		unreadable: data?.unreadable ?? 0,
		error,
		isLoading,
		hasLoaded,
		refresh,
	};
}

/// A collection's items, polled at the active rate while any item is running.
/// Like a pack's files, the list is read fresh and the row it was opened from
/// is not consulted.
export function usePulliCollectionItems(fetchId: string) {
	const { data, error, isLoading, hasLoaded, refresh } = usePoller(() => listCollectionItems(fetchId), {
		activeMs: ACTIVE_POLL_MS,
		idleMs: IDLE_POLL_MS,
		isActive: ({ items }) => hasActiveItem(items),
		failureTitle: "Failed to read collection contents",
	});

	return {
		items: data?.items ?? [],
		unreadable: data?.unreadable ?? 0,
		error,
		isLoading,
		hasLoaded,
		refresh,
	};
}

function hasActiveFetch(items: DetailedFetch[]): boolean {
	return items.some((item) => item.detail.lifecycle.is_active);
}

function hasActiveItem(items: DetailedCollectionItem[]): boolean {
	return items.some((item) => item.detail.lifecycle.is_active);
}
