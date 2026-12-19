import { describe, expect, it, vi } from "vitest";

// Two custom uploader files with the same key whose links differ only in their query; history is newest first.
const uploads = [
  {
    id: "new",
    objectKey: "download",
    url: "https://up.example.com/download?id=2",
    destinationId: "d1",
    destinationName: "Uploader",
  },
  {
    id: "old",
    objectKey: "download",
    url: "https://up.example.com/download?id=1",
    destinationId: "d1",
    destinationName: "Uploader",
  },
];
const createShortLink = vi.fn(async (id: string) => ({
  shortLink: { shortUrl: `https://s.example.com/${id}`, targetUrl: "", providerName: "Shlink" },
  upload: { formats: { markdown: "" } },
}));

vi.mock("../src/lib/destinations", () => ({ findDestination: async () => undefined }));
vi.mock("../src/api/client", () => ({
  listUploads: async () => uploads,
  listDestinations: async () => [{ id: "d1", name: "Uploader", hasShortener: true }],
  createShortLink: (id: string) => createShortLink(id),
}));

const createShortLinkTool = (await import("../src/tools/create-short-link")).default;

describe("create-short-link picks the requested file", () => {
  it("uses the url to tell apart files that share a key", async () => {
    const result = await createShortLinkTool({ key: "download", url: "https://up.example.com/download?id=1" });
    expect(createShortLink).toHaveBeenLastCalledWith("old");
    expect(result.shortUrl).toBe("https://s.example.com/old");
  });

  it("takes the newest file with the key when no url is given", async () => {
    await createShortLinkTool({ key: "download" });
    expect(createShortLink).toHaveBeenLastCalledWith("new");
  });

  it("refuses a url that no upload with the key has", async () => {
    await expect(createShortLinkTool({ key: "download", url: "https://up.example.com/download?id=3" })).rejects.toThrow(
      "No upload with that key and url",
    );
  });
});
