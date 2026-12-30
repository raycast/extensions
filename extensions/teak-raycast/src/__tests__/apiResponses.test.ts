import { describe, expect, test } from "bun:test";
import { Cause, Effect, Exit } from "effect";
import { RaycastApiError } from "../lib/apiErrors";
import {
  decodeCardsPage,
  decodeQuickSave,
  decodeRaycastCard,
  decodeToolInput,
  ToolCardId,
} from "../lib/apiSchemas";

const run = <A, E>(effect: Effect.Effect<A, E>): A => {
  const exit = Effect.runSyncExit(effect);
  if (Exit.isSuccess(exit)) {
    return exit.value;
  }
  throw Cause.squash(exit.cause);
};

const parseRaycastCard = (input: Parameters<typeof decodeRaycastCard>[0]) =>
  run(decodeRaycastCard(input));
const parseCardsPageResponse = (input: Parameters<typeof decodeCardsPage>[0]) =>
  run(decodeCardsPage(input));
const parseQuickSaveResponse = (input: Parameters<typeof decodeQuickSave>[0]) =>
  run(decodeQuickSave(input));
const parseToolCardId = (input: unknown) =>
  run(decodeToolInput(ToolCardId)(input));

const sampleCard = {
  appUrl: "https://teakvault.com/app/?card=card_123",
  id: "card_123",
  type: "link",
  content: "https://teakvault.com",
  notes: null,
  url: "https://teakvault.com",
  tags: ["design"],
  aiTags: ["inspiration"],
  aiSummary: "A link card",
  isFavorited: true,
  createdAt: 1_739_250_000_000,
  updatedAt: 1_739_250_000_000,
  fileUrl: null,
  thumbnailUrl: null,
  screenshotUrl: null,
  linkPreviewImageUrl: null,
  metadataTitle: "Teak",
  title: "Teak",
  metadataDescription: "Personal knowledge hub",
};

describe("raycast api response parsing", () => {
  test("keeps a quick-save response's re-save outcome and the card's savedAt", () => {
    const result = parseQuickSaveResponse({
      appUrl: null,
      card: { ...sampleCard, savedAt: 1_739_260_000_000 },
      status: "created",
      cardId: "card_123",
      resaved: true,
      wasArchived: true,
    });
    expect(result).toMatchObject({ resaved: true, wasArchived: true });
    expect(result.card?.savedAt).toBe(1_739_260_000_000);
    const created = parseQuickSaveResponse({
      appUrl: null,
      card: null,
      status: "created",
      cardId: "card_123",
    });
    expect(created.resaved).toBeUndefined();
    expect(created.wasArchived).toBeUndefined();
  });
});

describe("AI tool card ids", () => {
  test("trims the id the model sent", () => {
    expect(parseToolCardId("  card_123 ")).toBe("card_123");
  });

  test("rejects a missing, blank or non-text id", () => {
    for (const value of [undefined, "", "   ", 42]) {
      expect(() => parseToolCardId(value)).toThrow("cardId is required");
    }
  });
});

describe("newer card fields", () => {
  test("reads archive, done, price, source, link and folder fields", () => {
    const card = parseRaycastCard({
      ...sampleCard,
      archivedAt: 1_739_250_000_001,
      backlinks: [
        { id: "card_9", missing: false, title: "Plan", type: "text" },
      ],
      completedAt: 1_739_250_000_002,
      folderIds: ["folder_1"],
      isArchived: true,
      isHidden: true,
      linkAuthor: "Ada",
      linkCategory: "product",
      linkPrice: { amount: 29.99, currency: "USD" },
      linkPublishedAt: "2026-10-01",
      linkPublisher: "The Atlas",
      linkSiteName: "atlas.example",
      links: [{ id: "card_8", missing: true, title: null, type: null }],
      sourceTitle: "A page",
      sourceUrl: "https://example.com/page",
    });
    expect(card).toMatchObject({
      completedAt: 1_739_250_000_002,
      folderIds: ["folder_1"],
      isArchived: true,
      isHidden: true,
      linkCategory: "product",
      linkPrice: { amount: 29.99, currency: "USD" },
      sourceUrl: "https://example.com/page",
    });
    expect(card.links).toHaveLength(1);
    expect(card.backlinks?.[0]?.title).toBe("Plan");
  });

  test("leaves them undefined for a server that predates them", () => {
    const card = parseRaycastCard(sampleCard);
    expect(card.isArchived).toBeUndefined();
    expect(card.completedAt).toBeUndefined();
    expect(card.linkPrice).toBeUndefined();
    expect(card.links).toBeUndefined();
  });

  test("drops a malformed newer value instead of rejecting the card", () => {
    const card = parseRaycastCard({
      ...sampleCard,
      backlinks: "card_7",
      colors: [{ hex: "#ff5500" }, 1, { name: "no hex" }],
      completedAt: "yesterday",
      folderIds: [1],
      isArchived: "yes",
      linkFacts: [{ label: "Pages" }, { label: "Pages", value: "12" }],
      linkPrice: { amount: "free" },
      links: [
        { id: "card_8" },
        { id: "card_9", missing: false, title: "Ok", type: null },
      ],
    } as unknown as Parameters<typeof parseRaycastCard>[0]);
    expect(card.id).toBe("card_123");
    expect(card.backlinks).toBeUndefined();
    expect(card.colors).toEqual([{ hex: "#ff5500" }]);
    expect(card.completedAt).toBeUndefined();
    expect(card.folderIds).toBeUndefined();
    expect(card.isArchived).toBeUndefined();
    expect(card.linkFacts).toEqual([{ label: "Pages", value: "12" }]);
    expect(card.linkPrice).toBeUndefined();
    expect(card.links?.map((link) => link.id)).toEqual(["card_9"]);
  });

  test.each([
    ["tags", "design"],
    ["aiTags", null],
    ["content", 42],
    ["notes", ["a"]],
    ["isFavorited", "yes"],
  ])("refuses a card whose %s a view reads is %p", (field, value) => {
    expect(() =>
      parseRaycastCard({
        ...sampleCard,
        [field]: value,
      } as unknown as Parameters<typeof parseRaycastCard>[0]),
    ).toThrow(RaycastApiError);
  });

  test("names a card the server sent without a title", () => {
    const untitled = Object.fromEntries(
      Object.entries(sampleCard).filter(([field]) => field !== "title"),
    );
    const named = (fields: Record<string, unknown>) =>
      parseCardsPageResponse({
        items: [{ ...untitled, metadataTitle: null, ...fields }, sampleCard],
        pageInfo: { hasMore: false, nextCursor: null },
      }).items.map((card) => card.title);
    expect(named({ metadataTitle: "Teak" })).toEqual(["Teak", "Teak"]);
    expect(named({ title: null })).toEqual(["teakvault.com", "Teak"]);
    expect(named({ fileName: "poster.png", type: "image" })[0]).toBe(
      "poster.png",
    );
    expect(named({ content: "# Plan\nMore", type: "text" })[0]).toBe("Plan");
    expect(named({ content: "", type: "palette" })[0]).toBe("Color palette");
    expect(named({ content: "", type: "image" })[0]).toBe("Saved card");
  });

  test("keeps the spelling the API suggests", () => {
    const page = { items: [], pageInfo: { hasMore: false, nextCursor: null } };
    expect(
      parseCardsPageResponse({ ...page, didYouMean: "kestrel" }).didYouMean,
    ).toBe("kestrel");
    expect(parseCardsPageResponse(page).didYouMean).toBeUndefined();
  });

  test("keeps the similarity status of a page of similar cards", () => {
    const page = parseCardsPageResponse({
      items: [],
      pageInfo: { hasMore: false, nextCursor: null },
      similarity: "pending",
    });
    expect(page.similarity).toBe("pending");
    expect(
      parseCardsPageResponse({
        items: [],
        pageInfo: { hasMore: false, nextCursor: null },
        similarity: "later",
      }).similarity,
    ).toBeUndefined();
  });
});

describe("list items", () => {
  test("refuses a list item without the fields a card view reads", () => {
    const withoutNotes = Object.fromEntries(
      Object.entries(sampleCard).filter(([field]) => field !== "notes"),
    );
    expect(() =>
      parseCardsPageResponse({
        items: [withoutNotes],
        pageInfo: { hasMore: false, nextCursor: null },
      } as unknown as Parameters<typeof parseCardsPageResponse>[0]),
    ).toThrow(RaycastApiError);
  });
});
