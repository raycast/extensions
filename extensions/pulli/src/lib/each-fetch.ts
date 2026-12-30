import { PulliError, type PulliErrorCode } from "./pulli-error";
import { toolMessage } from "./tool-guard";

export interface FetchFailure {
	id: string;
	error: string;
}

export interface EachFetchResult {
	done: string[];
	failed: FetchFailure[];
}

/// Refusals about the one fetch asked for, so another id may still work.
const ONE_FETCH_CODES: readonly PulliErrorCode[] = ["not_found", "fetch_finished", "conflict", "internal"];

/// Runs `perform` for each id in turn and reports every failure. A failure that
/// would meet every id, before any has worked, is thrown instead.
export async function eachFetch(ids: string[], perform: (id: string) => Promise<void>): Promise<EachFetchResult> {
	const done: string[] = [];
	const failed: FetchFailure[] = [];
	for (const id of ids) {
		try {
			await perform(id);
			done.push(id);
		} catch (error) {
			if (!(error instanceof PulliError)) throw error;
			if (done.length === 0 && !ONE_FETCH_CODES.includes(error.code)) throw error;
			failed.push({ id, error: toolMessage(error) });
		}
	}
	return { done, failed };
}
