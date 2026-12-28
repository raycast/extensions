import { Clipboard } from "@raycast/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveDailyNote } from "./dailyNoteApi";

vi.mock("@raycast/api", () => ({ environment: {}, Clipboard: { copy: vi.fn() } }));

const apiUrl = "https://connect.craft.example/links/demo/api/v1";
const preferences: Preferences = {
  apiUrl,
  appendPosition: "end",
  addTimestamp: false,
  timeFormat: "HH:mm",
  contentPrefix: "",
  contentSuffix: "",
};
const note = { content: "Meeting notes\n\nSecond paragraph", asTask: false };
const fetchMock = vi.fn<typeof fetch>();

describe("saveDailyNote", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("appends Markdown once using the local date and no key for a capability link", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ items: [{ id: "one" }, { id: "two" }] }));
    await saveDailyNote(note, preferences, new Date(2026, 11, 31, 23, 59));

    expect(Clipboard.copy).toHaveBeenCalledExactlyOnceWith(note.content);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      new URL(`${apiUrl}/blocks`),
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markdown: note.content, position: { date: "2026-12-31", position: "end" } }),
        signal: expect.any(AbortSignal),
        redirect: "error",
      }),
    );
  });

  it("prepends a formatted task with the connection key and accepts an existing blocks URL", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ items: [{ id: "one" }] }));
    await saveDailyNote(
      { content: "  Review agenda  ", asTask: true },
      {
        ...preferences,
        apiUrl: `${apiUrl}/blocks/`,
        apiKey: "mock",
        appendPosition: "beginning",
        addTimestamp: true,
        contentPrefix: ": ",
        contentSuffix: "!",
      },
      new Date(2027, 0, 1, 0, 2),
    );

    const markdown = "- [ ] **00:02**: Review agenda!";
    expect(Clipboard.copy).toHaveBeenCalledExactlyOnceWith(markdown);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      new URL(`${apiUrl}/blocks`),
      expect.objectContaining({
        headers: { "Content-Type": "application/json", Authorization: "Bearer mock" },
        body: JSON.stringify({ markdown, position: { date: "2027-01-01", position: "start" } }),
      }),
    );
  });

  it("turns every line into its own task", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ items: [{ id: "one" }, { id: "two" }, { id: "three" }] }));
    await saveDailyNote({ content: "Call Alex\n\nAsk about the budget\n- Book a room", asTask: true }, preferences);

    const { markdown } = JSON.parse(fetchMock.mock.calls[0][1]?.body as string);
    expect(markdown).toBe("- [ ] Call Alex\n- [ ] Ask about the budget\n- [ ] Book a room");
    expect(Clipboard.copy).toHaveBeenCalledExactlyOnceWith(markdown);
  });

  it("replaces pasted list markers but keeps the timestamp and configured prefix", async () => {
    fetchMock.mockImplementation(async () => Response.json({ items: [{ id: "one" }, { id: "two" }] }));
    const checklist = { content: "- [x] Call Alex\n- [ ] Book a room", asTask: true };
    const now = new Date(2027, 0, 1, 0, 2);
    await saveDailyNote(checklist, { ...preferences, addTimestamp: true, contentPrefix: " " }, now);
    await saveDailyNote(checklist, { ...preferences, contentPrefix: "- " }, now);

    expect(vi.mocked(Clipboard.copy).mock.calls).toEqual([
      ["- [ ] **00:02** Call Alex\n- [ ] Book a room"],
      ["- [ ] - Call Alex\n- [ ] Book a room"],
    ]);
  });

  it("rejects missing content, missing connections and insecure URLs before copying or sending", async () => {
    await expect(saveDailyNote({ ...note, content: "  " }, preferences)).rejects.toThrow();
    await expect(saveDailyNote(note, { ...preferences, apiUrl: "" })).rejects.toThrow();
    await expect(saveDailyNote(note, { ...preferences, apiUrl: "http://example.org" })).rejects.toThrow();
    expect(Clipboard.copy).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([null, {}, { items: [] }, { items: [{ id: "one" }, { id: " " }] }])(
    "requires confirmation for all inserted blocks in %j",
    async (body) => {
      fetchMock.mockResolvedValueOnce(Response.json(body));
      await expect(saveDailyNote(note, preferences)).rejects.toThrow("did not confirm");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it("keeps a clipboard backup on rejection and omits the provider response from the error", async () => {
    fetchMock.mockResolvedValueOnce(new Response("private details", { status: 403 }));
    await expect(saveDailyNote(note, preferences)).rejects.toThrow(/^Craft returned HTTP 403\.$/);
    expect(Clipboard.copy).toHaveBeenCalledWith(note.content);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not retry an ambiguous timeout", async () => {
    fetchMock.mockRejectedValueOnce(new DOMException("Timed out", "TimeoutError"));
    await expect(saveDailyNote(note, preferences)).rejects.toThrow("Timed out");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
