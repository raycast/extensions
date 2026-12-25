export type PulliListSurface = "loading" | "error" | "empty" | "content";

/** Empty vs error is first-load only. A later miss keeps the last surface —
 *  rows as content, an empty lane as its empty state — and the poll toast
 *  carries the failure signal. */
export function pulliListSurface(input: {
	isLoading: boolean;
	itemCount: number;
	error: unknown;
	hasLoaded: boolean;
}): PulliListSurface {
	if (input.itemCount > 0) {
		return "content";
	}
	if (!input.hasLoaded) {
		if (input.error != null) {
			return "error";
		}
		if (input.isLoading) {
			return "loading";
		}
	}
	return "empty";
}
