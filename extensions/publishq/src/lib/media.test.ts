import { describe, expect, it } from "vitest";
import { chunkIds, isVideoFile, mediaMarkdown, mediaTitle, unsupportedFiles } from "./media";
import { mediaFilterQuery } from "./media-filter";

describe("files", () => {
  it("knows videos and unsupported types by extension", () => {
    expect(isVideoFile("/a/clip.MOV")).toBe(true);
    expect(isVideoFile("/a/photo.jpg")).toBe(false);
    expect(unsupportedFiles(["/a/doc.pdf", "/a/b.webp"])).toEqual(["doc.pdf"]);
  });
});

describe("mediaMarkdown", () => {
  it("shows images inline and links videos", () => {
    expect(
      mediaMarkdown([
        { type: "IMAGE", url: "https://cdn.publishq.com/a.jpg" },
        { type: "VIDEO", url: "https://cdn.publishq.com/b.mp4" },
      ]),
    ).toBe("![](https://cdn.publishq.com/a.jpg?raycast-height=180) [▶ Video](https://cdn.publishq.com/b.mp4)");
  });
});

describe("chunkIds", () => {
  it("dedupes and splits into requests of at most 100 ids", () => {
    const ids = Array.from({ length: 150 }, (_, index) => `m-${index}`);
    const chunks = chunkIds([...ids, "m-0"]);
    expect(chunks.map((chunk) => chunk.length)).toEqual([100, 50]);
  });
});

describe("mediaFilterQuery", () => {
  it("maps the dropdown value to the media list query", () => {
    expect(mediaFilterQuery("all")).toEqual({});
    expect(mediaFilterQuery("type:VIDEO")).toEqual({ mediaTypes: ["VIDEO"] });
    expect(mediaFilterQuery("folder:Channel A/Shorts")).toEqual({
      folderPath: "Channel A/Shorts",
      includeSubfolders: true,
    });
  });
});

describe("mediaTitle", () => {
  it("names a file by its type and its innermost folder", () => {
    expect(mediaTitle({ type: "IMAGE", folderPath: null })).toBe("Image");
    expect(mediaTitle({ type: "VIDEO", folderPath: "Channel A/Shorts" })).toBe("Video in Shorts");
  });
});
