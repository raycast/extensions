import { useEffect, useRef, useState } from "react";
import { showFailureToast } from "@raycast/utils";
import { PulliError, shouldStopPolling } from "./pulli-error";

type PollerOptions<T> = {
	activeMs: number;
	idleMs: number;
	/// `previous` is the last successful read, or null before the first.
	isActive?: (value: T, previous: T | null) => boolean;
} & (
	| {
			/// Suppresses unsolicited background toasts (required for Root Search widgets).
			silent: true;
			failureTitle?: never;
	  }
	| {
			silent?: false;
			failureTitle: string;
	  }
);

/// Shared poll loop for list/scheduler: active values keep a short tick, idle
/// values back off. Errors only the user can clear stop the loop, so the empty
/// view with its Open Pulli / Open Preferences action owns them.
export function usePoller<T>(load: () => Promise<T>, options: PollerOptions<T>) {
	const [data, setData] = useState<T | null>(null);
	const [error, setError] = useState<unknown>(null);
	const [isLoading, setIsLoading] = useState(true);
	const [refreshTick, setRefreshTick] = useState(0);

	// Keep loaders in refs so callers can pass inline functions without
	// restarting the poll loop every render.
	const loadRef = useRef(load);
	const isActiveRef = useRef(options.isActive);
	const failureTitleRef = useRef(options.failureTitle);
	loadRef.current = load;
	isActiveRef.current = options.isActive;
	failureTitleRef.current = options.failureTitle;

	useEffect(() => {
		let cancelled = false;
		let timeout: ReturnType<typeof setTimeout> | undefined;
		let hasToasted = false;
		// Full JSON equality — no hand-maintained field list. Returning the
		// previous array/object reference lets React skip the re-render.
		let lastJson = "";
		let lastErrorKey: string | null = null;
		let lastIsLoading = true;
		let hasActive = false;
		let previousValue: T | null = null;

		const stopPolling = () => {
			if (timeout !== undefined) {
				clearTimeout(timeout);
				timeout = undefined;
			}
		};

		const scheduleNext = () => {
			stopPolling();
			if (cancelled) return;
			timeout = setTimeout(tick, hasActive ? options.activeMs : options.idleMs);
		};

		const tick = async () => {
			try {
				const next = await loadRef.current();
				if (cancelled) return;
				const nextJson = JSON.stringify(next);
				if (nextJson !== lastJson) {
					lastJson = nextJson;
					setData(next);
				}
				hasActive = isActiveRef.current?.(next, previousValue) ?? false;
				previousValue = next;
				// Cleared unconditionally: a refresh starts with a fresh
				// `lastErrorKey` while the previous run's error is still in state.
				lastErrorKey = null;
				setError(null);
				hasToasted = false;
				scheduleNext();
			} catch (caught) {
				if (cancelled) return;
				const errorKey =
					caught instanceof PulliError
						? `${caught.code}:${caught.message}`
						: caught instanceof Error
							? `unknown:${caught.message}`
							: "unknown";
				if (errorKey !== lastErrorKey) {
					lastErrorKey = errorKey;
					setError(caught);
				}
				if (shouldStopPolling(caught)) {
					stopPolling();
					return;
				}
				// Transient errors: keep polling, but idle cadence. The next tick is
				// armed before the toast so a toast that fails cannot end the loop.
				hasActive = false;
				scheduleNext();
				if (!options.silent && !hasToasted) {
					hasToasted = true;
					await showFailureToast(caught, { title: failureTitleRef.current ?? "Request failed" }).catch(
						(toastError: unknown) => {
							console.error("Couldn't show the polling failure toast", toastError);
						},
					);
				}
			} finally {
				if (!cancelled && lastIsLoading) {
					lastIsLoading = false;
					setIsLoading(false);
				}
			}
		};

		tick();
		return () => {
			cancelled = true;
			stopPolling();
		};
		// `refreshTick` reruns the effect → re-issues an immediate tick
		// after Try Again or a row action mutates state.
	}, [refreshTick, options.activeMs, options.idleMs, options.silent]);

	return {
		data,
		error,
		isLoading,
		// data is only set on success, so non-null means at least one
		// successful poll — the first-load discriminator for empty vs error.
		hasLoaded: data !== null,
		refresh: () => setRefreshTick((tick) => tick + 1),
	};
}
