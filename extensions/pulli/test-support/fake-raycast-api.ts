import { mock } from "bun:test";

// Shared `@raycast/api` fake. `mock.module` registrations persist for the
// whole `bun test` process, so every test file registers the same fns —
// real lib modules bind one seam no matter which file loads first.

export const open = mock<(target: string) => Promise<void>>(async () => {});

/// The part of Raycast's toast options the extension sets.
interface ToastOptions {
	style: string;
	title: string;
	message?: string;
	primaryAction?: { title: string; onAction: () => unknown };
}

export const showToast = mock<(options: ToastOptions) => Promise<void>>(async () => {});

/// Mutable so a test can vary the dev-mode flag and appearance per case.
export const environment: { isDevelopment: boolean; appearance: "light" | "dark" } = {
	isDevelopment: true,
	appearance: "light",
};

export function resetRaycastEnvironment(): void {
	environment.isDevelopment = true;
	environment.appearance = "light";
}

export function resetShowToast(): void {
	showToast.mockReset();
	showToast.mockResolvedValue(undefined);
}

export function mockRaycastApi(): void {
	mock.module("@raycast/api", () => ({
		environment,
		open,
		showToast,
		Toast: {
			Style: { Failure: "failure", Success: "success", Animated: "animated" },
		},
	}));
}
