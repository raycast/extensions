import { describe, expect, test } from "bun:test";

import { emptyCollectionDescription, fileListNavigationTitle } from "./file-list-copy";

describe("fileListNavigationTitle", () => {
	test("uses the first nonblank name, then Files", () => {
		expect(fileListNavigationTitle({ filename: "Season 2" })).toBe("Season 2");
		expect(fileListNavigationTitle({ filename: "" })).toBe("Files");
		expect(fileListNavigationTitle({ filename: "   " })).toBe("Files");
	});
});

describe("emptyCollectionDescription", () => {
	test("names the expected file count when Pulli listed children", () => {
		expect(emptyCollectionDescription({ expected: 3, children: 3 })).toBe("Pulli lists 3 files, but none loaded here");
		expect(emptyCollectionDescription({ expected: null, children: 2 })).toBe(
			"Pulli lists 2 files, but none loaded here",
		);
	});

	test("falls back when the parent has no expected children", () => {
		expect(emptyCollectionDescription({ expected: null, children: 0 })).toBe("No files to show");
		expect(emptyCollectionDescription({ expected: 0, children: 0 })).toBe("No files to show");
	});
});
