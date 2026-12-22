import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";

import { mockRaycastApi } from "../../test-support/fake-raycast-api";

mockRaycastApi();

const client = await import("../lib/pulli-client");
const { confirmation, default: addFetchTool } = await import("./add-fetch");

describe("add-fetch tool", () => {
	beforeEach(() => {
		spyOn(client, "addFetch").mockResolvedValue({ id: "f_42", filename: "a.zip" });
	});

	afterEach(() => {
		mock.restore();
	});

	test("rejects a source Pulli cannot queue", async () => {
		await expect(addFetchTool({ source: "file.zip" })).rejects.toThrow(
			"Invalid source. Use an http(s) URL, magnet link, or absolute .torrent path.",
		);
		expect(client.addFetch).not.toHaveBeenCalled();
	});

	test("trims the source and returns id, kind, and source", async () => {
		const result = await addFetchTool({ source: "  https://cdn.example.com/a.zip  " });
		expect(client.addFetch).toHaveBeenCalledWith("https://cdn.example.com/a.zip");
		expect(result).toEqual({
			id: "f_42",
			kind: "http",
			source: "https://cdn.example.com/a.zip",
		});
	});

	test("classifies magnet and torrent sources", async () => {
		await expect(addFetchTool({ source: "magnet:?xt=urn:btih:abc" })).resolves.toMatchObject({ kind: "magnet" });
		await expect(addFetchTool({ source: "/tmp/a.torrent" })).resolves.toMatchObject({ kind: "torrent" });
	});

	test("confirmation names the classified kind", async () => {
		await expect(confirmation({ source: "  MAGNET:?xt=urn:btih:abc  " })).resolves.toEqual({
			message: "Add this magnet to Pulli?",
			info: [{ name: "Source", value: "MAGNET:?xt=urn:btih:abc" }],
		});
		await expect(confirmation({ source: "not-a-source" })).resolves.toMatchObject({
			message: "Add this source to Pulli?",
		});
	});
});
