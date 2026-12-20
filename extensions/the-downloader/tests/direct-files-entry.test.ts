import { describe, expect, it } from "vitest";
import { SourceType } from "../src/types";
import { detectSource, galleryMayHaveVideo, usesGalleryLogin } from "../src/lib/detect";
import {
  defaultFiletype,
  probedFiletypes,
  probesWithYtdlp,
  requiredTools,
  resolveTool,
  supportedFiletypes,
} from "../src/lib/filetype";
import { classify, cutRangeText, expandLinks, extractLinks } from "../src/lib/batch";
import {
  BatchSettings,
  batchJob,
  batchTag,
  filePoliteWaitMs,
  foldersFor,
  toolsNeeded,
} from "../src/lib/jobs/batch-jobs";
import { FILE_LINK_REFUSAL, assertSource } from "../src/lib/ai-save";
import { linkKindOf } from "../src/lib/link-loader";
import { SECOND_RANGE_REASON, readRange } from "../src/lib/url-range";
import type { RateLimitCheck } from "../src/lib/rate-limit";

describe("detectSource for a link straight to a file", () => {
  it("is file by the address's extension, after the gallery and video sites", () => {
    expect(detectSource("https://example.com/files/data.zip")).toBe("file");
    expect(detectSource("example.com/paper.pdf")).toBe("file");
    expect(detectSource("https://example.com/setup.dmg?x=1")).toBe("file");
    // Known sites keep their routes, whatever the extension.
    expect(detectSource("https://i.redd.it/abc.jpg")).toBe("gallery");
    expect(detectSource("https://i.imgur.com/abc.png")).toBe("gallery");
    expect(detectSource("https://media.example.net/x.mp4")).toBe("file");
    expect(detectSource("https://x.com/a/status/1/video.mp4")).toBe("video");
    // Pages stay pages.
    expect(detectSource("https://example.com/article")).toBe("webpage");
    expect(detectSource("https://example.com/readme.md")).toBe("webpage");
    expect(detectSource("https://example.com/index.html")).toBe("webpage");
  });

  it("changes nothing for the gallery login or the gallery video probe", () => {
    expect(usesGalleryLogin("https://example.com/a.jpg")).toBe(false);
    expect(galleryMayHaveVideo("https://example.com/a.mp4")).toBe(false);
  });
});

describe("the Filetype a file link offers", () => {
  it("is File only for a file that is no video or audio, never asked about with yt-dlp", () => {
    const url = "https://example.com/data.zip";
    expect(supportedFiletypes("file", url)).toEqual(["file"]);
    expect(defaultFiletype("file", false)).toBe("file");
    expect(probesWithYtdlp("file", url)).toBe(false);
    expect(requiredTools("file", "file", url)).toEqual([]);
    expect(resolveTool("file", "file")).toBe("extension");
  });

  it("adds Video and Audio for a video or audio file, which the probe may take away again", () => {
    const url = "https://example.com/clip.mp4";
    expect(supportedFiletypes("file", url)).toEqual(["video", "audio", "file"]);
    expect(probesWithYtdlp("file", url)).toBe(true);
    expect(probedFiletypes("file", { kind: "no-media" }, url)).toEqual({
      options: ["file"],
      unavailable: [
        { filetype: "video", reason: "yt-dlp finds no video or audio in this file" },
        { filetype: "audio", reason: "yt-dlp finds no video or audio in this file" },
      ],
    });
  });

  it("puts File last on a web page's list, never first, and nowhere on a gallery or video site's", () => {
    expect(supportedFiletypes("webpage")).toEqual(["video", "audio", "website", "file"]);
    expect(defaultFiletype("webpage", false)).toBe("website");
    expect(probedFiletypes("webpage", { kind: "no-media" }).options).toEqual(["website", "file"]);
    expect(supportedFiletypes("gallery")).not.toContain("file");
    expect(supportedFiletypes("video")).not.toContain("file");
  });
});

function settings(patch: Partial<BatchSettings> = {}): BatchSettings {
  return {
    folder: "/out",
    markdownFolder: "/notes",
    config: {
      videoMediaType: "video",
      videoQuality: "1080",
      videoContainer: "mp4",
      audioFormat: "mp3",
      webpageSaveMode: "complete",
    },
    webpage: { markdownImages: false, linkedFiles: false },
    tools: {
      ytdlp: "/bin/yt-dlp",
      ffmpeg: "/bin/ffmpeg",
      ffprobe: "/bin/ffprobe",
      galleryDl: "/bin/gallery-dl",
      monolith: "/bin/monolith",
    },
    idleMs: 120_000,
    extrasOf: () => ({ embedMetadata: false, sponsorCut: [], forceIpv4: false }) as never,
    galleryBrowser: { spec: "", label: "" },
    limits: true,
    gallery: {},
    archiveFor: () => undefined,
    notify: true,
    ...patch,
  };
}

describe("Download Links and a file link", () => {
  it("tags it File, builds a file job that waits a moment first, and needs no tool", () => {
    const link = classify("https://example.com/a/data.zip");
    expect(link.type).toBe("file");
    const s = settings();
    const job = batchJob({
      link,
      settings: s,
      media: "prefs",
      rateCheck: { allowed: true, session: "guest" } as RateLimitCheck,
      tag: batchTag({ id: "b", size: 1, site: link.site, settings: s }),
    });
    expect(job.kind).toBe("file");
    if (job.kind !== "file") return;
    expect(job.url).toBe("https://example.com/a/data.zip");
    expect(job.folder).toBe("/out");
    expect(job.notify).toBe(false);
    expect(job.politeWaitMs).toBeGreaterThanOrEqual(1000);
    expect(job.politeWaitMs).toBeLessThanOrEqual(3000);
    expect(toolsNeeded([link], s)).toEqual([]);
    expect(foldersFor([link], s)).toEqual([{ folder: "/out", allowNew: false }]);
  });

  it("waits 1 to 3 s with the limits on, and not at all with them off", () => {
    expect(filePoliteWaitMs(true, () => 0)).toBe(1000);
    expect(filePoliteWaitMs(true, () => 1)).toBe(3000);
    expect(filePoliteWaitMs(false)).toBeUndefined();
  });

  it("lists a range's files in order, at most the limit, and says once how long a longer one is", () => {
    const text = "Scans: https://example.com/s/p[001-025].jpg and https://example.com/other";
    const found = extractLinks(text);
    expect(found).toEqual(["https://example.com/s/p[001-025].jpg", "https://example.com/other"]);
    const { links, cut } = expandLinks(found, 20);
    expect(links).toHaveLength(21);
    expect(links[0]).toBe("https://example.com/s/p001.jpg");
    expect(links[19]).toBe("https://example.com/s/p020.jpg");
    expect(links[20]).toBe("https://example.com/other");
    expect(cut).toEqual([{ url: "https://example.com/s/p[001-025].jpg", total: 25, listed: 20 }]);
    expect(cutRangeText(cut[0], 20)).toEqual({
      title: "A numbered range of 25 files",
      message: "The first 20 are listed. Up to 20 links at once (Limits: Links per Batch).",
    });
    expect(cutRangeText({ url: "u", total: 1_000_000, listed: 100 }, undefined).message).toBe(
      "The first 100 are listed.",
    );
    expect(links.slice(0, 20).every((url) => classify(url).type === "file")).toBe(true);
  });

  it("refuses a link to files with a second range, and leaves brackets elsewhere alone", () => {
    expect(classify("https://example.com/v[1-2]/p[1-3].zip").refusal).toBe(SECOND_RANGE_REASON);
    expect(expandLinks(["https://example.com/search?q=[1-3]"], 20).links).toEqual([
      "https://example.com/search?q=[1-3]",
    ]);
    // A gallery site's link is no direct file, so its brackets are not a range.
    expect(readRange("https://i.redd.it/p[1-3].jpg")).toEqual({ kind: "none" });
  });
});

describe("the AI tools and a file link", () => {
  it("refuse it in clear words where they save, and read it as before", () => {
    expect(() => assertSource("https://example.com/data.zip", "webpage")).toThrow(FILE_LINK_REFUSAL);
    expect(() => assertSource("https://example.com/data.zip", "gallery")).toThrow(FILE_LINK_REFUSAL);
    expect(linkKindOf("https://example.com/paper.pdf")).toBe("page");
    const sources: SourceType[] = ["video", "gallery", "webpage", "file"];
    expect(sources).toContain(detectSource("https://example.com/paper.pdf"));
  });
});
