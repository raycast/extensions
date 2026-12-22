import { describe, expect, test } from "bun:test";

import { listErrorCopy, unreadableCopy } from "./fetch-list-copy";

describe("listErrorCopy", () => {
	test("file list drill-in uses file wording", () => {
		expect(listErrorCopy("fileList")).toEqual({
			title: "Couldn't load files",
			fallback: "Pulli did not return the files",
		});
	});

	test("root lists use fetch wording", () => {
		expect(listErrorCopy("list")).toEqual({
			title: "Couldn't load fetches",
			fallback: "Pulli did not return fetches.",
		});
		expect(listErrorCopy("finished")).toEqual(listErrorCopy("list"));
	});
});

describe("unreadableCopy", () => {
	test("counts the fetches this build can't show", () => {
		expect(unreadableCopy(1)).toBe("1 fetch can't be shown. Update the Pulli extension in Raycast.");
		expect(unreadableCopy(3)).toBe("3 fetches can't be shown. Update the Pulli extension in Raycast.");
	});
});
