import { describe, expect, test } from "bun:test";

import { classifySource, isTorrentPath, isTorrentUrl } from "./source-kind";

describe("classifySource", () => {
	test("classifies magnet links first", () => {
		expect(classifySource("magnet:?xt=urn:btih:abc")).toBe("magnet");
		expect(classifySource("MAGNET:?xt=urn:btih:abc")).toBe("magnet");
	});

	test("classifies torrent paths and torrent URLs", () => {
		expect(classifySource("/Users/me/file.torrent")).toBe("torrent");
		expect(classifySource("https://cdn.example.com/a.torrent?dl=1")).toBe("torrent");
	});

	test("classifies http(s) URLs", () => {
		expect(classifySource("https://cdn.example.com/a.zip")).toBe("http");
		expect(classifySource("http://cdn.example.com/a.zip")).toBe("http");
	});

	test("rejects values that are not a fetch source", () => {
		expect(classifySource("file.zip")).toBeNull();
		expect(classifySource("ftp://cdn.example.com/a.zip")).toBeNull();
		expect(classifySource("")).toBeNull();
	});
});

describe("isTorrentPath", () => {
	test("requires an absolute path ending in .torrent", () => {
		expect(isTorrentPath("/tmp/a.torrent")).toBe(true);
		expect(isTorrentPath("/tmp/A.TORRENT")).toBe(true);
		expect(isTorrentPath("relative.torrent")).toBe(false);
		expect(isTorrentPath("/tmp/a.zip")).toBe(false);
	});
});

describe("isTorrentUrl", () => {
	test("ignores query and requires a .torrent last segment", () => {
		expect(isTorrentUrl("https://cdn.example.com/a.torrent?x=1")).toBe(true);
		expect(isTorrentUrl("https://cdn.example.com/a.zip")).toBe(false);
		expect(isTorrentUrl("not a url")).toBe(false);
	});
});
