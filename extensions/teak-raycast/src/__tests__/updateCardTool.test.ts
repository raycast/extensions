import { afterEach, expect, mock, test } from "bun:test";
import { createRaycastApiMock } from "./raycastApiMock";
import { mockSignedInTeak } from "./signedInMock";

mockSignedInTeak();
mock.module("@raycast/api", () => createRaycastApiMock(false));
const { default: updateCardTool } = await import("../tools/update-card");

const card = {
  aiSummary: null,
  aiTags: [],
  appUrl: null,
  content: "A note",
  createdAt: 1_739_250_000_000,
  fileUrl: null,
  id: "card_1",
  isFavorited: false,
  linkPreviewImageUrl: null,
  metadataDescription: null,
  metadataTitle: null,
  notes: null,
  screenshotUrl: null,
  tags: ["work"],
  thumbnailUrl: null,
  title: "A note",
  type: "text",
  updatedAt: 1_739_250_000_000,
  url: null,
};
const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("new notes leave the card's tags out of the request", async () => {
  const sent: unknown[] = [];
  globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.body) {
      sent.push(JSON.parse(String(init.body)));
    }
    return Promise.resolve(Response.json(card));
  }) as typeof fetch;
  await updateCardTool({ cardId: "card_1", notes: "Read later" });
  expect(sent).toEqual([{ notes: "Read later" }]);
});
