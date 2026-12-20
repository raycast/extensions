// tests/gallery-pick.test.ts
import { describe, it, expect, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildGalleryListArgs,
  canOpenItem,
  downloadTitle,
  emptyNotice,
  listingFailure,
  listingIdleMs,
  listingNotes,
  onceUntilLeft,
  parseGalleryListing,
  pickPositions,
  previewSource,
  sectionTitle,
  stoppedEarly,
} from "../src/lib/gallery-pick";
import { listGallery } from "../src/lib/gallery-list";
import { AbortError } from "../src/lib/run";
import { SITE_BLOCK_MESSAGE } from "../src/lib/site-block";

const GALLERY = path.resolve("tests/fixtures/fake-gallery-dl.mjs");
const HINT = "Sign in to the site in Safari, or change the browser in preferences.";
/** A file holding `printed` (link → text) for the fake gallery-dl's FAKE_JSON: a whole list is too long for the environment. */
function jsonFile(printed: Record<string, string>): string {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gallery-json-")), "printed.json");
  fs.writeFileSync(file, JSON.stringify(printed));
  return file;
}
const safe = (url: string) => (url.startsWith("https://") ? `${url}#safe` : undefined);

afterEach(() => {
  for (const k of Object.keys(process.env)) if (k.startsWith("FAKE_")) delete process.env[k];
});

const file = (url: unknown, meta: Record<string, unknown> = {}) => [3, url, { category: "site", ...meta }];
const post = [2, { category: "site", count: 9 }];

describe("parseGalleryListing", () => {
  it("numbers every file record in order, counting the ones that are no web address", () => {
    const listing = parseGalleryListing(
      [
        post,
        file("https://cdn.example.com/a.jpg", { filename: "a", extension: "jpg" }),
        file("ytdl:https://video.example.com/clip", { filename: "clip", extension: "mp4" }),
        [6, "https://example.com/album/2", { category: "site" }],
        file("text:A caption only", { filename: "caption", extension: "txt" }),
        file("https://cdn.example.com/d.png", { filename: "d", extension: "png" }),
      ],
      60,
    );
    expect(listing.items.map((item) => [item.index, item.name, item.kind])).toEqual([
      [1, "a.jpg", "image"],
      [2, "clip.mp4", "video"],
      [3, "caption.txt", "other"],
      [4, "d.png", "image"],
    ]);
    expect(listing.children).toBe(1);
    expect(listing.truncated).toBe(false);
    expect(listing.error).toBeUndefined();
  });

  it("keeps the place of a file record without a usable URL, as gallery-dl counted it", () => {
    const listing = parseGalleryListing([file(null), file(""), file("https://x.example/c.jpg")], 60);
    expect(listing.items.map((item) => item.index)).toEqual([3]);
  });

  it("tells kinds by extension, a ytdl: link as a video whatever its name", () => {
    const kinds = parseGalleryListing(
      [
        file("https://x.example/1", { filename: "1", extension: "WEBP" }),
        file("https://x.example/2", { filename: "2", extension: "mp4" }),
        file("https://x.example/3.gif"),
        file("ytdl:https://x.example/4", { extension: "jpg" }),
        file("https://x.example/5", { filename: "5", extension: "zip" }),
        file("https://x.example/6"),
      ],
      60,
    ).items.map((item) => [item.extension, item.kind, item.subtitle]);
    expect(kinds).toEqual([
      ["webp", "image", "Picture · WEBP"],
      ["mp4", "video", "Video · MP4"],
      ["gif", "image", "Picture · GIF"],
      ["jpg", "video", "Video · JPG"],
      ["zip", "other", "File · ZIP"],
      ["", "other", "File"],
    ]);
  });

  it("names an item by its metadata, else the URL's last part, else its number", () => {
    const names = parseGalleryListing(
      [
        file("https://x.example/raw/IMG%201.jpg?w=1", { filename: "IMG_1", extension: "jpg" }),
        file("https://x.example/raw/IMG%202.jpg?w=1"),
        file("text:no address here"),
        file("https://x.example/", { filename: 12345, extension: "png" }),
        file("https://x.example/t", { filename: "line\none\u0007", extension: "png" }),
        file("https://x.example/u", { filename: "x".repeat(300), extension: "png" }),
      ],
      60,
    ).items.map((item) => item.name);
    expect(names.slice(0, 5)).toEqual(["IMG_1.jpg", "IMG 2.jpg", "Item 3", "12345.png", "line one.png"]);
    expect(names[5].length).toBe(120);
    expect(names[5].endsWith("…")).toBe(true);
  });

  it("shows the position in the grid's title", () => {
    const [item] = parseGalleryListing(
      [file("https://x.example/a.jpg", { filename: "a", extension: "jpg" })],
      60,
    ).items;
    expect(item.title).toBe("1. a.jpg");
  });

  it("says the list was cut when it reached the limit", () => {
    const records = [1, 2, 3].map((n) => file(`https://x.example/${n}.jpg`));
    expect(parseGalleryListing(records, 3).truncated).toBe(true);
    expect(parseGalleryListing(records, 4).truncated).toBe(false);
  });

  it("never lists more than the limit, should gallery-dl print more", () => {
    const records = [1, 2, 3, 4, 5].map((n) => file(`https://x.example/${n}.jpg`));
    const listing = parseGalleryListing(records, 2);
    expect(listing.items.map((item) => item.index)).toEqual([1, 2]);
    expect(listing.truncated).toBe(true);
  });

  it("reads a link that only fans out as galleries and no items", () => {
    const listing = parseGalleryListing(
      [
        [6, "https://x.example/board/1", {}],
        [6, "https://x.example/board/2", {}],
      ],
      60,
    );
    expect(listing).toEqual({ items: [], children: 2, truncated: false });
  });

  it("keeps gallery-dl's error record", () => {
    const listing = parseGalleryListing([[-1, { error: "HttpError", message: "'404 Not Found' for 'x'" }]], 60);
    expect(listing.error).toEqual({ name: "HttpError", message: "'404 Not Found' for 'x'" });
    expect(listing.items).toEqual([]);
  });

  it("reads junk as an empty listing", () => {
    for (const junk of [null, undefined, 42, "text", {}, [1, 2, "x"], [[]], [[3]]]) {
      const listing = parseGalleryListing(junk, 60);
      expect(listing.items).toEqual([]);
      expect(listing.error).toBeUndefined();
    }
  });

  it("falls back to the most it ever lists for a limit that is no limit", () => {
    const records = Array.from({ length: 150 }, (_, i) => file(`https://x.example/${i + 1}.jpg`));
    for (const limit of [0, -5, Number.NaN, 2.5]) {
      const listing = parseGalleryListing(records, limit);
      expect(listing.items.length).toBe(100);
      expect(listing.truncated).toBe(true);
    }
  });
});

describe("buildGalleryListArgs", () => {
  it("lists the first files, politely, with the browser login, and the link after --", () => {
    expect(
      buildGalleryListArgs("https://x.example/p/1", { limit: 60, sleepRequest: 1, cookiesFromBrowser: "firefox" }),
    ).toEqual([
      "-j",
      "--range",
      "1-60",
      "--filter",
      "True",
      "--sleep-request",
      "1",
      "--cookies-from-browser",
      "firefox",
      "--",
      "https://x.example/p/1",
    ]);
  });

  it("leaves out what is not set, and keeps a link that looks like an option a link", () => {
    expect(buildGalleryListArgs("-o", { limit: 100, sleepRequest: 0 })).toEqual([
      "-j",
      "--range",
      "1-100",
      "--filter",
      "True",
      "--",
      "-o",
    ]);
  });

  it("never lists without a bound", () => {
    for (const limit of [0, -1, Number.NaN, 1.5, Number.POSITIVE_INFINITY]) {
      expect(buildGalleryListArgs("https://x.example", { limit })[2]).toBe("1-100");
    }
  });
});

describe("listingIdleMs", () => {
  it("allows a request and its pause per item on top of the usual window", () => {
    expect(listingIdleMs(120_000, 60, 1)).toBe(120_000 + 60 * 4_000);
    expect(listingIdleMs(120_000, 60, 2.5)).toBe(120_000 + 60 * 5_500);
  });

  it("assumes the longest default pause of an extractor when none is set, and gallery-dl's least when one is", () => {
    expect(listingIdleMs(120_000, 100)).toBe(120_000 + 100 * 15_000);
    expect(listingIdleMs(120_000, 100, 0)).toBe(120_000 + 100 * 15_000);
    expect(listingIdleMs(1_000, 10, 0.2)).toBe(1_000 + 10 * 4_000);
  });

  it("stays bounded, so a listing that is stuck still ends", () => {
    expect(listingIdleMs(120_000, 0, 1)).toBe(120_000 + 100 * 4_000);
    expect(listingIdleMs(2_147_483_000, 100)).toBe(2_147_483_647);
    for (const ms of [listingIdleMs(120_000, 60, 1), listingIdleMs(120_000, Number.NaN, Number.NaN)]) {
      expect(Number.isFinite(ms)).toBe(true);
    }
  });
});

describe("pickPositions", () => {
  it("turns a selection into sorted, unique positions", () => {
    expect(pickPositions(new Set([7, 2, 9, 8]))).toEqual([2, 7, 8, 9]);
    expect(pickPositions([4, 4, 1])).toEqual([1, 4]);
  });

  it("drops what is no position", () => {
    expect(pickPositions([0, -1, Number.NaN, 1.5, "3", 2])).toEqual([2]);
  });

  it("keeps the lowest positions under a cap", () => {
    expect(pickPositions([9, 1, 5], 2)).toEqual([1, 5]);
  });
});

describe("previews and links", () => {
  const items = parseGalleryListing(
    [
      file("https://cdn.example/a.jpg", { filename: "a", extension: "jpg" }),
      file("http://cdn.example/b.jpg", { filename: "b", extension: "jpg" }),
      file("https://cdn.example/c.svg", { filename: "c", extension: "svg" }),
      file("https://cdn.example/d.heif", { filename: "d", extension: "heif" }),
      file("https://cdn.example/e.mp4", { filename: "e", extension: "mp4" }),
      file("ytdl:https://cdn.example/f", { filename: "f", extension: "mp4" }),
      file("text:hello", { filename: "g", extension: "txt" }),
    ],
    60,
  ).items;

  it("previews only raster pictures that the safety check lets through", () => {
    expect(items.map((item) => previewSource(item, safe))).toEqual([
      "https://cdn.example/a.jpg#safe",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("opens only web addresses in the browser", () => {
    expect(items.map(canOpenItem)).toEqual([true, true, true, true, true, false, false]);
  });
});

describe("what the grid says", () => {
  it("says a site block in the block's words, never about logins or cookies", () => {
    const notice = listingFailure({ name: "HttpError", message: "'429 Too Many Requests' for 'https://x'" }, HINT);
    expect(notice).toEqual({ kind: "block", title: "The Site Is Refusing Requests", text: SITE_BLOCK_MESSAGE });
    expect(notice.text).not.toMatch(/cookie|sign in|log ?in/i);
  });

  it("calls a block a block even when the site's words mention a login", () => {
    const notice = listingFailure({ message: "HTTP Error 429: rate limited, login required" }, HINT);
    expect(notice.kind).toBe("block");
  });

  it("gives the download's login hint for a login wall", () => {
    expect(listingFailure({ name: "HttpError", message: "HTTP redirect to login page" }, HINT)).toEqual({
      kind: "login",
      title: "Login Required",
      text: HINT,
    });
    expect(
      listingFailure({ name: "AuthRequired", message: "'cookies' needed to access this resource" }, HINT).kind,
    ).toBe("login");
  });

  it("shortens anything else to gallery-dl's own words", () => {
    const notice = listingFailure({ name: "NotFoundError", message: "Requested post could not be found" }, HINT);
    expect(notice).toEqual({
      kind: "error",
      title: "Couldn't List the Gallery",
      text: "Requested post could not be found",
    });
  });

  it("says why there is nothing to pick", () => {
    expect(emptyNotice({ items: [], children: 3, truncated: false }, HINT)?.kind).toBe("galleries");
    expect(emptyNotice({ items: [], children: 0, truncated: false }, HINT)?.kind).toBe("empty");
    expect(emptyNotice({ items: [], children: 2, truncated: false, error: { message: "HTTP 429" } }, HINT)?.kind).toBe(
      "block",
    );
    const listed = parseGalleryListing([file("https://x/a.jpg")], 60);
    expect(emptyNotice(listed, HINT)).toBeUndefined();
  });

  it("titles a cut list as its first items, and keeps the notes short with the pick's words first", () => {
    const listing = parseGalleryListing(
      [
        file("https://x/1.jpg"),
        file("https://x/2.jpg"),
        [6, "https://x/album", {}],
        [-1, { error: "NotFoundError", message: "Requested post could not be found" }],
      ],
      2,
    );
    expect(sectionTitle(listing)).toBe("First 2 Items");
    expect(listingNotes(listing)).toEqual(["A pick leaves out 1 linked gallery", "The list stopped early"]);
    const two = parseGalleryListing([file("https://x/1.jpg"), [6, "https://x/a", {}], [6, "https://x/b", {}]], 60);
    expect(sectionTitle(two)).toBe("1 Item");
    expect(listingNotes(two)).toEqual(["A pick leaves out 2 linked galleries"]);
    expect(listingNotes(parseGalleryListing([file("https://x/1.jpg")], 60))).toEqual([]);
    // Every note is short and fixed: none carries a tool's message, which the subtitle would cut.
    for (const note of [...listingNotes(listing), ...listingNotes(two)]) expect(note.length).toBeLessThanOrEqual(40);
  });

  it("says once, as a toast, why a list that shows items stopped early", () => {
    const listing = parseGalleryListing(
      [file("https://x/1.jpg"), [-1, { error: "NotFoundError", message: "Requested post could not be found" }]],
      60,
    );
    expect(stoppedEarly(listing, HINT)).toEqual({
      kind: "error",
      title: "The List Stopped Early",
      text: "Requested post could not be found",
    });
    const login = parseGalleryListing(
      [file("https://x/1.jpg"), [-1, { error: "AuthRequired", message: "'cookies' needed to access this resource" }]],
      60,
    );
    expect(stoppedEarly(login, HINT)).toMatchObject({ kind: "login", text: HINT });
    expect(stoppedEarly(parseGalleryListing([file("https://x/1.jpg")], 60), HINT)).toBeUndefined();
    // With nothing listed the empty view says it instead.
    expect(stoppedEarly(parseGalleryListing([[-1, { message: "boom" }]], 60), HINT)).toBeUndefined();
  });

  it("shows a list a site block cut short as the block, with no items and nothing to retry", () => {
    const listing = parseGalleryListing(
      [
        file("https://x/1.jpg"),
        file("https://x/2.jpg"),
        [-1, { error: "HttpError", message: "'429 Too Many Requests' for 'https://x/3'" }],
      ],
      60,
    );
    expect(listing.items).toHaveLength(2);
    const notice = emptyNotice(listing, HINT);
    expect(notice).toEqual({ kind: "block", title: "The Site Is Refusing Requests", text: SITE_BLOCK_MESSAGE });
    expect(notice?.text).not.toMatch(/cookie|sign in|log ?in/i);
    // No toast and no note on top: the block is all the grid says.
    expect(stoppedEarly(listing, HINT)).toBeUndefined();
    expect(listingNotes(listing)).toEqual([]);
  });

  it("counts the items in the download action", () => {
    expect([0, 1, 4].map(downloadTitle)).toEqual(["Download Items", "Download 1 Item", "Download 4 Items"]);
  });
});

describe("onceUntilLeft", () => {
  it("starts once, however often the view attaches, and keeps the run through an immediate re-attach", () => {
    vi.useFakeTimers();
    try {
      const signals: AbortSignal[] = [];
      const once = onceUntilLeft((signal) => signals.push(signal));
      // React Strict Mode: mount, clean up, mount again.
      const detach1 = once.attach();
      detach1();
      const detach2 = once.attach();
      vi.runAllTimers();
      expect(signals).toHaveLength(1);
      expect(signals[0].aborted).toBe(false);
      // The view is left for good.
      detach2();
      expect(signals[0].aborted).toBe(false);
      vi.runAllTimers();
      expect(signals[0].aborted).toBe(true);
      // Never a second run, even if attached again later.
      once.attach();
      expect(signals).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("listGallery", () => {
  const LINK = "https://www.pinterest.com/pin/1/";
  const SHORT = "https://pin.it/abc";
  const options = { limit: 60, sleepRequest: 1, idleMs: 10_000 };
  const argsFile = () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gallery-list-")), "args.jsonl");
    process.env.FAKE_ARGS = file;
    return () =>
      fs
        .readFileSync(file, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as string[]);
  };

  it("asks gallery-dl once and returns the items with the link", async () => {
    const calls = argsFile();
    process.env.FAKE_JSON = jsonFile({ [LINK]: JSON.stringify([post, file("https://i.example/1.jpg")]) });
    const { url, listing } = await listGallery(GALLERY, LINK, options);
    expect(url).toBe(LINK);
    expect(listing.items.map((item) => item.url)).toEqual(["https://i.example/1.jpg"]);
    expect(calls()).toEqual([["-j", "--range", "1-60", "--filter", "True", "--sleep-request", "1", "--", LINK]]);
  });

  it("follows a short link once and returns the link it stands for", async () => {
    const calls = argsFile();
    process.env.FAKE_JSON = jsonFile({
      [SHORT]: JSON.stringify([[6, LINK, { category: "pinterest", subcategory: "pinit" }]]),
      [LINK]: JSON.stringify([post, file("https://i.example/1.jpg"), file("https://i.example/2.jpg")]),
    });
    const { url, listing } = await listGallery(GALLERY, SHORT, options);
    expect(url).toBe(LINK);
    expect(listing.items).toHaveLength(2);
    expect(calls().map((args) => args[args.length - 1])).toEqual([SHORT, LINK]);
  });

  it("does not follow a short link that leads to another short link", async () => {
    const calls = argsFile();
    const other = "https://pin.it/def";
    process.env.FAKE_JSON = jsonFile({
      [SHORT]: JSON.stringify([
        [6, "https://www.pinterest.com/pin/2/", { category: "pinterest", subcategory: "pinit" }],
      ]),
      "https://www.pinterest.com/pin/2/": JSON.stringify([[6, other, { category: "pinterest", subcategory: "pinit" }]]),
    });
    const { listing } = await listGallery(GALLERY, SHORT, options);
    expect(listing.items).toEqual([]);
    expect(listing.children).toBe(1);
    expect(calls()).toHaveLength(2);
  });

  it("does not follow a link a profile fans out to", async () => {
    const calls = argsFile();
    process.env.FAKE_JSON = jsonFile({
      [LINK]: JSON.stringify([
        [6, "https://www.pinterest.com/u/board/", { category: "pinterest", subcategory: "user" }],
      ]),
    });
    const { url, listing } = await listGallery(GALLERY, LINK, options);
    expect(url).toBe(LINK);
    expect(listing.children).toBe(1);
    expect(calls()).toHaveLength(1);
  });

  it("rejects with gallery-dl's words when it printed no list", async () => {
    process.env.FAKE_STDERR = "[gallery-dl][error] No suitable extractor found for 'https://x.example'";
    process.env.FAKE_EXIT = "64";
    await expect(listGallery(GALLERY, "https://x.example", options)).rejects.toThrow(/No suitable extractor/);
  });

  it("reads a list longer than what is kept of a tool's output", async () => {
    const records = Array.from({ length: 100 }, (_, i) =>
      file(`https://i.example/${i + 1}.jpg`, { description: "x".repeat(15_000) }),
    );
    process.env.FAKE_JSON = jsonFile({ [LINK]: JSON.stringify(records) });
    const { listing } = await listGallery(GALLERY, LINK, { ...options, limit: 100 });
    expect(listing.items).toHaveLength(100);
    expect(listing.truncated).toBe(true);
  });

  it("is not ended by the usual idle window while gallery-dl collects its list in silence", async () => {
    process.env.FAKE_SILENT_MS = "800";
    process.env.FAKE_JSON = jsonFile({ [LINK]: JSON.stringify([file("https://i.example/1.jpg")]) });
    const { listing } = await listGallery(GALLERY, LINK, { limit: 2, sleepRequest: 1, idleMs: 300 });
    expect(listing.items).toHaveLength(1);
  });

  it("ends when aborted", async () => {
    process.env.FAKE_FILES = "50";
    process.env.FAKE_DELAY_MS = "200";
    const controller = new AbortController();
    const run = listGallery(GALLERY, LINK, { ...options, signal: controller.signal });
    setTimeout(() => controller.abort(), 100);
    await expect(run).rejects.toBeInstanceOf(AbortError);
  });
});
