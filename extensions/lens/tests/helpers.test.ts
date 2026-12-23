import { describe, expect, it } from "vitest";
import { fromAppleTimestamp, parseLensBookmarks, parseLensCache } from "../src/lib/cache";
import { buildLensUrl, buildMarkdownLink, extractUrlFromText, normalizeHttpUrl } from "../src/lib/url";

describe("URL helpers", () => {
  it("strips trailing punctuation from a standalone URL", () => {
    expect(extractUrlFromText("https://example.com.")).toBe("https://example.com/");
  });

  it("extracts the first URL from prose", () => {
    expect(extractUrlFromText("See https://example.com/path, then reply.")).toBe("https://example.com/path");
  });

  it("rejects non-HTTP schemes", () => {
    expect(normalizeHttpUrl("ftp://example.com")).toBeNull();
    expect(normalizeHttpUrl("javascript:alert(1)")).toBeNull();
  });

  it("builds the Lens handoff URL", () => {
    expect(buildLensUrl("https://example.com/", "Hello World")).toBe(
      "sendtolens://send?url=https%3A%2F%2Fexample.com%2F&title=Hello%20World",
    );
  });

  it("builds Markdown links with escaped labels", () => {
    expect(buildMarkdownLink("[WIP] Fix", "https://example.com/")).toBe("[\\[WIP\\] Fix](https://example.com/)");
  });
});

describe("bookmark parsing", () => {
  it("orders spaces by Lens's string position tokens and drops dead bookmark positions", () => {
    const data = parseLensBookmarks(
      JSON.stringify({
        library: {
          spaces: {
            s1: { name: "Work", position: "d" },
            s2: { name: "Bookmarks", position: "G" },
            s3: { name: "No Position" },
          },
          items: {
            folder1: { isFolder: true, title: "Dev", parent: "" },
            b1: {
              title: "Repo",
              url: "https://example.com/repo",
              space: "s1",
              parent: "folder1",
              position: "C",
            },
          },
        },
      }),
    );

    expect(data.spaces.map((space) => space.name)).toEqual(["Bookmarks", "Work", "No Position"]);
    expect(data.bookmarks[0]).toMatchObject({
      id: "b1",
      spaceName: "Work",
      folderPath: "Dev",
    });
    expect(data.bookmarks[0]).not.toHaveProperty("position");
  });

  it("decodes Swift flat alternating dictionaries", () => {
    const data = parseLensBookmarks(
      JSON.stringify({
        library: {
          spaces: ["space-a", { name: "Inbox", position: "a" }],
          items: ["b1", { title: "Example", url: "https://example.com/", space: "space-a" }],
        },
      }),
    );

    expect(data.bookmarks[0]?.spaceName).toBe("Inbox");
  });

  it("uses a placeholder title when a bookmark has none", () => {
    const data = parseLensBookmarks(
      JSON.stringify({
        library: {
          spaces: { "space-a": { name: "Inbox", position: "a" } },
          items: { b1: { url: "https://example.com/untitled", space: "space-a" } },
        },
      }),
    );

    expect(data.bookmarks[0]?.title).toBe("Untitled bookmark");
  });
});

describe("cache parsing", () => {
  it("converts Apple reference timestamps", () => {
    expect(fromAppleTimestamp(0)?.toISOString()).toBe("2001-01-01T00:00:00.000Z");
    expect(fromAppleTimestamp(Number.NaN)).toBeUndefined();
  });

  it("keeps fallback sent-link IDs stable when links reorder", () => {
    const a = { url: "https://a.example/", title: "a" };
    const b = { url: "https://b.example/", title: "b" };
    const first = parseLensCache(JSON.stringify({ sent: [a, b] })).sent;
    const second = parseLensCache(JSON.stringify({ sent: [b, a] })).sent;

    expect(first.find((item) => item.url === a.url)?.id).toBe(second.find((item) => item.url === a.url)?.id);
  });

  it("excludes Mac devices, tags devices, and names untitled tabs", () => {
    const { tabs } = parseLensCache(
      JSON.stringify({
        devices: [
          {
            id: "mac-1",
            model: "MacBook Pro",
            kind: "mac",
            tabs: [{ title: "Mac Tab", url: "https://mac.example/" }],
          },
          {
            id: "phone-1",
            model: "iPhone 18 Pro",
            kind: "phone",
            tabs: [{ url: "https://phone.example/" }],
          },
          {
            id: "pad-1",
            model: "iPad Pro",
            kind: "tablet",
            tabs: [{ title: "README", host: "github.com", url: "https://github.com/" }],
          },
        ],
      }),
    );

    expect(tabs.map((tab) => tab.deviceId)).toEqual(["phone-1", "pad-1"]);
    expect(tabs.find((tab) => tab.deviceId === "phone-1")?.title).toBe("Untitled tab");
    expect(tabs.find((tab) => tab.deviceId === "pad-1")?.title).toBe("README");
  });
});
