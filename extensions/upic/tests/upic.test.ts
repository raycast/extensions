import { describe, expect, it } from "vitest";
import {
  DEFAULT_SCRIPT_PATH,
  buildRemoteURLRoute,
  buildUploadArgs,
  formatUploadedLinks,
  isValidHttpURL,
  parseUploadedURLs,
  resolveScriptPath,
} from "../src/upic";

describe("raycast uPic helpers", () => {
  it("builds safe upload arguments", () => {
    expect(buildUploadArgs(DEFAULT_SCRIPT_PATH, ["/tmp/shot.png"])).toEqual([
      DEFAULT_SCRIPT_PATH,
      "--",
      "/tmp/shot.png",
    ]);
    expect(buildUploadArgs(DEFAULT_SCRIPT_PATH, ["/tmp/a.png"], "Upload to R2")).toEqual([
      DEFAULT_SCRIPT_PATH,
      "-s",
      "Upload to R2",
      "--",
      "/tmp/a.png",
    ]);
  });

  it("parses uploaded URLs cleanly", () => {
    expect(parseUploadedURLs("https://r2.svend.cc/1.png\nhttps://r2.svend.cc/2.webp\n")).toEqual([
      "https://r2.svend.cc/1.png",
      "https://r2.svend.cc/2.webp",
    ]);
  });

  it("formats URL and Markdown links for images and non-images", () => {
    expect(
      formatUploadedLinks(
        ["/tmp/a.png", "/tmp/report.pdf"],
        ["https://r2.svend.cc/a.png", "https://r2.svend.cc/report.pdf"],
        "url"
      )
    ).toBe("https://r2.svend.cc/a.png\nhttps://r2.svend.cc/report.pdf");

    expect(
      formatUploadedLinks(
        ["/tmp/a.png", "/tmp/report.pdf"],
        ["https://r2.svend.cc/a.png", "https://r2.svend.cc/report.pdf"],
        "markdown"
      )
    ).toBe("![](https://r2.svend.cc/a.png)\n[report.pdf](https://r2.svend.cc/report.pdf)");
  });

  it("validates HTTP(S) URLs and builds upic://upload-url routes", () => {
    expect(isValidHttpURL("https://example.com/a.png")).toBe(true);
    expect(isValidHttpURL("file:///tmp/a.png")).toBe(false);
    expect(isValidHttpURL("not-a-url")).toBe(false);

    expect(buildRemoteURLRoute("https://example.com/a.png")).toBe(
      "upic://upload-url?url=https%3A%2F%2Fexample.com%2Fa.png"
    );
    expect(buildRemoteURLRoute("https://example.com/a.png", "Cloudflare R2")).toBe(
      "upic://upload-url?url=https%3A%2F%2Fexample.com%2Fa.png&target=Cloudflare+R2"
    );
    expect(() => buildRemoteURLRoute("javascript:alert(1)")).toThrow();
  });

  it("resolves default and custom script paths", () => {
    expect(resolveScriptPath("")).toBe(DEFAULT_SCRIPT_PATH);
    expect(resolveScriptPath("/opt/upic.sh")).toBe("/opt/upic.sh");
  });
});
