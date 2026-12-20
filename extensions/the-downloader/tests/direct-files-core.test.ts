import { describe, expect, it } from "vitest";
import path from "node:path";
import { isDirectFileUrl, isMediaFileUrl, linkExtension } from "../src/lib/direct-file";
import {
  dispositionName,
  downloadFileName,
  extensionForType,
  freeFilePath,
  safeFileName,
} from "../src/lib/download-name";
import { linkedFileName } from "../src/lib/linked-files";
import { RANGE_LIMIT_UNLIMITED, rangeLimitFor } from "../src/lib/limit-constants";
import { SECOND_RANGE_REASON, expandRange, rangeLinks, rangeText, readRange } from "../src/lib/url-range";

describe("isDirectFileUrl", () => {
  it("takes a link whose last segment ends in a file's extension", () => {
    for (const url of [
      "https://example.com/data.zip",
      "https://example.com/a/b/Report%20Final.PDF",
      "http://example.com/setup.exe?token=abc",
      "https://example.com/disk.iso#frag",
      "https://example.com/v.mp4",
      "https://example.com/font.woff2",
      "https://example.com/model.glb",
      "https://example.com/subs.srt",
      "https://example.com/photo.jpeg",
      "https://example.com/App.AppImage",
    ]) {
      expect(isDirectFileUrl(url), url).toBe(true);
    }
  });

  it("leaves pages, text the Markdown mode reads, data endpoints and stream lists alone", () => {
    for (const url of [
      "https://example.com/",
      "https://example.com/article",
      "https://example.com/index.html",
      "https://example.com/page.php?file=a.zip",
      "https://example.com/readme.md",
      "https://example.com/notes.txt",
      "https://example.com/api.json",
      "https://example.com/feed.xml",
      "https://example.com/live.m3u8",
      "https://example.com/manifest.mpd",
      "https://example.com/source.ts",
      "https://example.com/a.zip/",
      "ftp://example.com/a.zip",
      "not a url",
    ]) {
      expect(isDirectFileUrl(url), url).toBe(false);
    }
  });

  it("tells video and audio files apart from other files", () => {
    expect(isMediaFileUrl("https://example.com/v.webm")).toBe(true);
    expect(isMediaFileUrl("https://example.com/a.flac")).toBe(true);
    expect(isMediaFileUrl("https://example.com/a.pdf")).toBe(false);
    expect(linkExtension("https://example.com/x/Y.TAR.GZ")).toBe("gz");
  });
});

describe("safeFileName", () => {
  it("never keeps a path separator, a leading dot or a reserved name", () => {
    expect(safeFileName("../../etc/passwd")).toBe("etc passwd");
    expect(safeFileName("..\\..\\evil.exe")).toBe("evil.exe");
    expect(safeFileName(".bashrc")).toBe("bashrc");
    expect(safeFileName("..pdf")).toBe("file.pdf");
    expect(safeFileName("CON.txt")).toBe("_CON.txt");
    expect(safeFileName("a:b*c?.PDF")).toBe("a b c.pdf");
    expect(safeFileName("", "download")).toBe("download");
  });

  it("cuts a long name within the bytes a file name may have, on a code point", () => {
    const name = safeFileName(`${"é".repeat(300)}.pdf`);
    expect(Buffer.byteLength(name, "utf8")).toBeLessThanOrEqual(200);
    expect(name.endsWith(".pdf")).toBe(true);
    expect(name).not.toContain("\ufffd");
  });

  it("is the rule linkedFileName follows", () => {
    expect(linkedFileName(new URL("https://e.com/a/My%20Paper.PDF"))).toBe("My Paper.pdf");
    expect(linkedFileName(new URL("https://e.com/a/%E0%A4%A.pdf"))).toBe("%E0%A4%A.pdf");
    expect(linkedFileName(new URL("https://e.com/nul.zip"))).toBe("_nul.zip");
  });
});

describe("dispositionName", () => {
  it("reads filename* first, then filename, quoted or not", () => {
    expect(dispositionName(`attachment; filename="plain.pdf"; filename*=UTF-8''%C3%A9t%C3%A9.pdf`)).toBe("été.pdf");
    expect(dispositionName(`attachment; filename="a \\"quoted\\"; name.zip"`)).toBe('a "quoted"; name.zip');
    expect(dispositionName("attachment; filename=bare.iso")).toBe("bare.iso");
    expect(dispositionName("attachment; filename*=iso-8859-1'en'%E9t%E9.txt")).toBe("été.txt");
    expect(dispositionName("inline")).toBeUndefined();
    expect(dispositionName(undefined)).toBeUndefined();
  });

  it("falls back to filename when filename* can't be read", () => {
    expect(dispositionName(`attachment; filename*=koi8-r''%C1; filename="ok.pdf"`)).toBe("ok.pdf");
  });
});

describe("downloadFileName", () => {
  const link = new URL("https://example.com/get/data.zip");
  it("takes the header's name, made safe: a hostile one never leaves the folder", () => {
    const name = downloadFileName({
      disposition: `attachment; filename="../../../Library/LaunchAgents/x.plist"`,
      answered: link,
      link,
      contentType: "application/octet-stream",
    });
    expect(name).not.toContain("/");
    expect(path.basename(name)).toBe(name);
    expect(name.startsWith(".")).toBe(false);
  });

  it("takes the answering address's name when it has an extension, else the link's", () => {
    const signed = new URL("https://cdn.example.net/blobs/f81d4fae.tar.gz?sig=1");
    expect(downloadFileName({ answered: signed, link, contentType: "" })).toBe("f81d4fae.tar.gz");
    const bare = new URL("https://cdn.example.net/blobs/f81d4fae");
    expect(downloadFileName({ answered: bare, link, contentType: "" })).toBe("data.zip");
  });

  it("gives a name without an extension the content type's, when it says one", () => {
    const answered = new URL("https://example.com/download");
    const plain = new URL("https://example.com/download");
    expect(downloadFileName({ answered, link: plain, contentType: "application/pdf; charset=binary" })).toBe(
      "download.pdf",
    );
    expect(downloadFileName({ answered, link: plain, contentType: "application/octet-stream" })).toBe("download");
    expect(
      downloadFileName({ answered: new URL("https://e.com/"), link: new URL("https://e.com/"), contentType: "" }),
    ).toBe("download");
    expect(extensionForType("IMAGE/JPEG")).toBe(".jpg");
  });
});

describe("freeFilePath", () => {
  it("never names a file that is there, or one that is downloading", () => {
    const taken = new Set(["/d/a.zip", "/d/a (2).zip.part"]);
    expect(freeFilePath("/d", "a.zip", (p) => taken.has(p))).toBe(path.join("/d", "a (3).zip"));
    expect(freeFilePath("/d", "b.zip", (p) => taken.has(p))).toBe(path.join("/d", "b.zip"));
  });
});

describe("numbered ranges", () => {
  it("expands a range in a link to files, padded as its start is", () => {
    const read = readRange("https://example.com/a/f[001-025].zip");
    expect(read.kind).toBe("range");
    if (read.kind !== "range") return;
    expect(read.range.count).toBe(25);
    expect(rangeLinks(read.range, 3)).toEqual([
      "https://example.com/a/f001.zip",
      "https://example.com/a/f002.zip",
      "https://example.com/a/f003.zip",
    ]);
    expect(rangeText(read.range)).toBe("A numbered range: 25 files");
  });

  it("counts down, and pads only a start with a leading zero", () => {
    expect(expandRange("https://e.com/p[3-1].jpg", 10)).toEqual({
      links: ["https://e.com/p3.jpg", "https://e.com/p2.jpg", "https://e.com/p1.jpg"],
      total: 3,
    });
    expect(expandRange("https://e.com/p[9-11].jpg", 10).links).toEqual([
      "https://e.com/p9.jpg",
      "https://e.com/p10.jpg",
      "https://e.com/p11.jpg",
    ]);
    expect(expandRange("https://e.com/p[08-10].jpg", 10).links[0]).toBe("https://e.com/p08.jpg");
  });

  it("counts a billion-long range without listing it", () => {
    const started = Date.now();
    const out = expandRange("https://e.com/f[1-1000000000].bin.zip", 20);
    expect(out.total).toBe(1_000_000_000);
    expect(out.links).toHaveLength(20);
    expect(Date.now() - started).toBeLessThan(200);
  });

  it("takes brackets in a link that is no link to files as they are", () => {
    expect(readRange("https://e.com/search?q=[1-5]")).toEqual({ kind: "none" });
    expect(readRange("https://e.com/page[1-5]")).toEqual({ kind: "none" });
    expect(readRange("https://e.com/f[a-z].zip")).toEqual({ kind: "none" });
    expect(readRange("https://e.com/f[1-5:2].zip")).toEqual({ kind: "none" });
    expect(expandRange("https://e.com/page[1-5]", 10)).toEqual({ links: ["https://e.com/page[1-5]"], total: 1 });
  });

  it("never reads an IPv6 host as a range", () => {
    expect(readRange("http://[2001:db8::1]/f.zip")).toEqual({ kind: "none" });
    const read = readRange("http://[2001:db8::1]:8080/f[1-2].zip");
    expect(read.kind).toBe("range");
    if (read.kind === "range") expect(rangeLinks(read.range, 5)[1]).toBe("http://[2001:db8::1]:8080/f2.zip");
  });

  it("refuses a link to files with a second range", () => {
    expect(readRange("https://e.com/v[1-3]/f[1-5].zip")).toEqual({ kind: "refused", reason: SECOND_RANGE_REASON });
    expect(expandRange("https://e.com/v[1-3]/f[1-5].zip", 10)).toEqual({
      links: [],
      total: 0,
      refusal: SECOND_RANGE_REASON,
    });
  });

  it("takes as many as one batch may, or 100 with that limit off", () => {
    expect(rangeLimitFor(20)).toBe(20);
    expect(rangeLimitFor(undefined)).toBe(RANGE_LIMIT_UNLIMITED);
    expect(RANGE_LIMIT_UNLIMITED).toBe(100);
  });
});

describe("the review's fixes to names and ranges", () => {
  it("removes invisible and direction characters from names", () => {
    expect(safeFileName("invoice\u202Efdp.exe")).toBe("invoicefdp.exe");
    expect(safeFileName("a\u200Bb\u2066c\u061C\uFEFF.pdf")).toBe("abc.pdf");
    expect(safeFileName("report.\u202Epdf")).toBe("report.pdf");
    // Ordinary names are as before.
    expect(linkedFileName(new URL("https://e.com/a/My%20Paper.PDF"))).toBe("My Paper.pdf");
    expect(linkedFileName(new URL("https://e.com/%C3%A9t%C3%A9-2026.zip"))).toBe("été-2026.zip");
  });

  it("pads a descending range whose end has the leading zero", () => {
    expect(expandRange("https://e.com/p[10-01].jpg", 20).links).toEqual(
      [10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => `https://e.com/p${String(n).padStart(2, "0")}.jpg`),
    );
    expect(expandRange("https://e.com/p[1-010].jpg", 2).links).toEqual([
      "https://e.com/p001.jpg",
      "https://e.com/p002.jpg",
    ]);
  });

  it("writes a long range's count with thousands separators", () => {
    const read = readRange("https://e.com/f[1-1234567].zip");
    expect(read.kind === "range" && rangeText(read.range)).toBe("A numbered range: 1,234,567 files");
  });
});
