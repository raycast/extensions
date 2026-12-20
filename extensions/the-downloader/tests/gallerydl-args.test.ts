// tests/gallerydl-args.test.ts
import { describe, it, expect } from "vitest";
import { buildGalleryArgs, galleryPositions } from "../src/lib/gallerydl";

const URL = "https://www.instagram.com/p/abc/";
const base = { url: URL, destination: "/tmp/out" };

describe("buildGalleryArgs without a pick", () => {
  // Pinned before `items` was added: a download that picks nothing must run exactly as it always did.
  it.each([
    ["nothing but the link and folder", {}, ["-d", "/tmp/out", URL]],
    [
      "browser cookies",
      { cookiesFromBrowser: "chrome:Default" },
      ["-d", "/tmp/out", "--cookies-from-browser", "chrome:Default", URL],
    ],
    ["a file cap", { maxFiles: 60 }, ["-d", "/tmp/out", "--range", "1-60", URL]],
    ["a cap of 0", { maxFiles: 0 }, ["-d", "/tmp/out", URL]],
    ["a negative cap", { maxFiles: -3 }, ["-d", "/tmp/out", URL]],
    ["a fractional cap", { maxFiles: 2.5 }, ["-d", "/tmp/out", URL]],
    ["a NaN cap", { maxFiles: Number.NaN }, ["-d", "/tmp/out", URL]],
    ["a pause between files", { sleep: "1-3" }, ["-d", "/tmp/out", "--sleep", "1-3", URL]],
    ["a pause between requests", { sleepRequest: 1 }, ["-d", "/tmp/out", "--sleep-request", "1", URL]],
    ["a zero pause between requests", { sleepRequest: 0 }, ["-d", "/tmp/out", URL]],
    [
      "every limit at once, as the form sends them",
      { cookiesFromBrowser: "firefox", maxFiles: 60, sleep: "1-3", sleepRequest: 1, idleMs: 5000 },
      [
        "-d",
        "/tmp/out",
        "--cookies-from-browser",
        "firefox",
        "--range",
        "1-60",
        "--sleep",
        "1-3",
        "--sleep-request",
        "1",
        URL,
      ],
    ],
  ])("%s", (_name, extra, expected) => {
    expect(buildGalleryArgs({ ...base, ...extra })).toEqual(expected);
  });
});

describe("buildGalleryArgs with a pick", () => {
  const limits = { maxFiles: 60, sleep: "1-3", sleepRequest: 1 };

  it("downloads only the picked positions and no linked gallery, in place of the cap's range", () => {
    expect(buildGalleryArgs({ ...base, ...limits, items: [2, 5, 7, 8, 9] })).toEqual([
      "-d",
      "/tmp/out",
      "--range",
      "2,5,7-9",
      "--chapter-filter",
      "False",
      "--sleep",
      "1-3",
      "--sleep-request",
      "1",
      URL,
    ]);
  });

  it("keeps the browser login before the range, as without a pick", () => {
    expect(buildGalleryArgs({ ...base, cookiesFromBrowser: "safari", items: [1] })).toEqual([
      "-d",
      "/tmp/out",
      "--cookies-from-browser",
      "safari",
      "--range",
      "1",
      "--chapter-filter",
      "False",
      URL,
    ]);
  });

  it("sorts the positions and sends each once", () => {
    expect(buildGalleryArgs({ ...base, items: [9, 2, 2, 3, 1, 9] })).toContain("1-3,9");
  });

  it("sends only whole numbers from 1, whatever else the order holds", () => {
    const junk = [0, -4, 2.5, Number.NaN, Number.POSITIVE_INFINITY, 4, "6", "1;rm -rf", null, 2 ** 60, 5];
    const args = buildGalleryArgs({ ...base, items: junk as unknown as number[] });
    expect(args.slice(2, 4)).toEqual(["--range", "4-5"]);
    expect(args.join(" ")).not.toMatch(/rm|;|NaN|Infinity/);
  });

  it("never sends more positions than the cap allows: the lowest ones", () => {
    const args = buildGalleryArgs({ ...base, maxFiles: 3, items: [10, 2, 7, 4, 1] });
    expect(args.slice(2, 4)).toEqual(["--range", "1-2,4"]);
  });

  it("ignores a cap that is no cap, as the plain range does", () => {
    for (const maxFiles of [0, -1, 1.5, Number.NaN]) {
      expect(buildGalleryArgs({ ...base, maxFiles, items: [3, 1] }).slice(2, 4)).toEqual(["--range", "1,3"]);
    }
  });

  it("refuses a pick with no usable position instead of downloading the whole gallery", () => {
    expect(() => buildGalleryArgs({ ...base, items: [] })).toThrow(/No gallery items were picked/);
    expect(() => buildGalleryArgs({ ...base, items: [0, -1, 1.5] })).toThrow(/No gallery items were picked/);
    // An order read back from a job file that someone changed by hand: not a list at all.
    expect(() => buildGalleryArgs({ ...base, items: "1-99" as unknown as number[] })).toThrow(
      /No gallery items were picked/,
    );
  });
});

describe("galleryPositions", () => {
  it("is empty for an empty pick", () => {
    expect(galleryPositions([])).toEqual([]);
  });

  it("keeps the order gallery-dl counts in", () => {
    expect(galleryPositions([3, 1, 2])).toEqual([1, 2, 3]);
  });

  it("caps to the lowest positions", () => {
    expect(galleryPositions([5, 4, 3, 2, 1], 2)).toEqual([1, 2]);
  });
});
