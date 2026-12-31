import { isFetchListActive, projectFetch, unreadableRowsNotice, type FetchLane } from "../lib/fetch-projection";
import { fetchNote } from "../lib/fetch-row-copy";
import { listFetches } from "../lib/pulli-client";
import { withToolGuard } from "../lib/tool-guard";
import type { DetailedFetch } from "../lib/types";

type Input = {
	/**
	 * Optional placement filter. Omit to return every fetch in scope.
	 * fetches = Fetch List (unscheduled); scheduled = held for the scheduler; finished = completed.
	 * Queued is occupancy wait-copy, not a placement.
	 */
	lane?: FetchLane;
	/**
	 * Active filter over Fetch List: live occupancy, including permit wait.
	 * Not a lane. Vacant Open stays on Fetch List and is excluded here.
	 */
	active?: boolean;
};

/**
 * List fetches currently tracked by Pulli.
 * Returns `fetches`, a compact projection (id, name, host, status, phase, lane, progress, size, shape, note),
 * and a `notice` when some rows could not be read.
 * `note` says why a fetch failed or waits, or that its checksum is in doubt. It is null otherwise.
 * Use the returned ids with pause-fetches / resume-fetches.
 */
export default async function tool(input: Input) {
	return withToolGuard(async () => {
		const { items, unreadable } = await listFetches();
		return {
			fetches: items
				.filter((item) => matchesListFetchesFilter(item, input))
				.map((item) => ({ ...projectFetch(item), note: fetchNote(item) })),
			unreadableRows: unreadable,
			// The model only sees this list: say what it is missing.
			notice: unreadable > 0 ? unreadableRowsNotice(unreadable) : null,
		};
	});
}

function matchesListFetchesFilter(item: DetailedFetch, input: Input): boolean {
	const matchesLane = input.lane == null || item.detail.lane === input.lane;
	const matchesActive = input.active !== true || isFetchListActive(item);
	return matchesLane && matchesActive;
}
