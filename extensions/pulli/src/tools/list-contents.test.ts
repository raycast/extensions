import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";

import { mockRaycastApi } from "../../test-support/fake-raycast-api";
import { fakeCollectionItem, fakePackFile } from "../../test-support/fake-fetch";

mockRaycastApi();

const client = await import("../lib/pulli-client");
const { default: listContentsTool } = await import("./list-contents");

describe("list-contents tool", () => {
	afterEach(() => {
		mock.restore();
	});

	test("a collection's items come back with their ordinals and file names", async () => {
		const listContents = spyOn(client, "listContents").mockResolvedValue({
			kind: "collection",
			items: [fakeCollectionItem({ name: "episode-1.mkv" }), fakeCollectionItem({ ordinal: 2, name: "episode-3" })],
			unreadable: 0,
		});

		const result = await listContentsTool({ fetchId: "f_12" });

		expect(listContents).toHaveBeenCalledWith("f_12");
		expect(result).toEqual({
			items: [
				{ ordinal: 0, name: "episode-1.mkv", status: "fetched" },
				{ ordinal: 2, name: "episode-3", status: "fetched" },
			],
			unreadableRows: 0,
			notice: null,
		});
	});

	test("a torrent pack's file comes back with its index, path, size and state", async () => {
		spyOn(client, "listContents").mockResolvedValue({
			kind: "torrent_pack",
			files: [fakePackFile({ index: 3, path: "Season 1/S01E03.mkv", state: "fetched" })],
			unreadable: 0,
		});

		const result = await listContentsTool({ fetchId: "f_9" });

		expect(result).toEqual({
			files: [{ index: 3, path: "Season 1/S01E03.mkv", size: "1.5 MB", state: "fetched" }],
			unreadableRows: 0,
			notice: null,
		});
	});
});
