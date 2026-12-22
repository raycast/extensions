import { describe, expect, test } from "bun:test";

import { pulliListSurface } from "./pulli-list-surface";

describe("pulliListSurface", () => {
	test("keeps last rows as content when a later poll fails", () => {
		expect(pulliListSurface({ isLoading: false, itemCount: 3, error: new Error("timeout"), hasLoaded: true })).toBe(
			"content",
		);
	});

	test("first-load protocol failure is error, not empty", () => {
		expect(
			pulliListSurface({ isLoading: false, itemCount: 0, error: new Error("unknown command"), hasLoaded: false }),
		).toBe("error");
	});

	test("true empty is only zero rows and no error", () => {
		expect(pulliListSurface({ isLoading: false, itemCount: 0, error: null, hasLoaded: false })).toBe("empty");
		expect(pulliListSurface({ isLoading: true, itemCount: 0, error: null, hasLoaded: false })).toBe("loading");
	});

	test("a loaded empty lane stays empty through a later transient failure", () => {
		expect(pulliListSurface({ isLoading: false, itemCount: 0, error: new Error("timeout"), hasLoaded: true })).toBe(
			"empty",
		);
	});
});
