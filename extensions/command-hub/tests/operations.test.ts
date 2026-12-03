import { describe, expect, it } from "vitest";
import {
  createItem,
  createSection,
  deleteItem,
  deleteSection,
  DomainError,
  moveItem,
  moveItemToSection,
  moveSection,
  sectionItemCounts,
  updateItem,
  updateSection,
} from "../src/domain/operations";
import type { ItemDraft } from "../src/domain/types";
import { makeConfig, makeSection, makeUrlItem, NOW } from "./helpers";

const LATER = new Date("2026-02-03T04:05:06.000Z");

function urlDraft(overrides: Partial<ItemDraft> = {}): ItemDraft {
  return {
    type: "url",
    title: "Example",
    sectionId: "one",
    icon: "",
    description: "",
    keywords: [],
    aliases: [],
    target: { url: "https://example.com" },
    ...overrides,
  } as ItemDraft;
}

describe("section operations", () => {
  it("creates a section with normalized aliases and explicit order", () => {
    const config = makeConfig([makeSection({ id: "one", title: "One", order: 0 })], []);
    const next = createSection(
      config,
      { title: "  Research  ", icon: "document", aliases: ["Docs", "docs", "Papers"] },
      { id: "section-new", now: LATER },
    );
    expect(next.sections).toHaveLength(2);
    expect(next.sections.find((section) => section.id === "section-new")).toMatchObject({
      title: "Research",
      icon: "document",
      aliases: ["Docs", "Papers"],
      order: 1,
    });
    expect(next.updatedAt).toBe(LATER.toISOString());
  });

  it("rejects duplicate section titles case-insensitively", () => {
    const config = makeConfig(
      [makeSection({ id: "one", title: "Favorites" }), makeSection({ id: "two", title: "Research" })],
      [],
    );
    expect(() => createSection(config, { title: "favorites", icon: "star" })).toThrow(DomainError);
    expect(() => updateSection(config, "two", { title: "FAVORITES" })).toThrow(DomainError);
    expect(updateSection(config, "one", { title: "FAVORITES" }).sections[0]?.title).toBe("FAVORITES");
  });

  it("updates and reorders sections", () => {
    const config = makeConfig(
      [makeSection({ id: "one", title: "One", order: 0 }), makeSection({ id: "two", title: "Two", order: 1 })],
      [],
    );
    const renamed = updateSection(config, "two", { title: "Research", icon: "document" }, { now: LATER });
    expect(renamed.sections.find((section) => section.id === "two")).toMatchObject({
      title: "Research",
      icon: "document",
    });

    const moved = moveSection(config, "two", "up", { now: LATER });
    expect(moved.sections.map((section) => section.id)).toEqual(["two", "one"]);
    expect(moved.sections.find((section) => section.id === "two")?.order).toBe(0);
  });

  it("deletes an empty section", () => {
    const config = makeConfig([makeSection({ id: "one" })], []);
    const next = deleteSection(config, "one", { mode: "delete-items" }, { now: LATER });
    expect(next.sections).toHaveLength(0);
  });

  it("moves items to another section before deleting it", () => {
    const config = makeConfig(
      [makeSection({ id: "one", order: 0 }), makeSection({ id: "two", order: 1 })],
      [makeUrlItem({ id: "a", sectionId: "one", order: 0 })],
    );
    const next = deleteSection(config, "one", { mode: "move-items", targetSectionId: "two" }, { now: LATER });
    expect(next.sections.map((section) => section.id)).toEqual(["two"]);
    expect(next.items).toHaveLength(1);
    expect(next.items[0]).toMatchObject({ id: "a", sectionId: "two", order: 0 });
  });

  it("deletes contained items with a section", () => {
    const config = makeConfig([makeSection({ id: "one", order: 0 })], [makeUrlItem({ id: "a", sectionId: "one" })]);
    const next = deleteSection(config, "one", { mode: "delete-items" });
    expect(next.sections).toHaveLength(0);
    expect(next.items).toHaveLength(0);
  });

  it("rejects moving items to the same section", () => {
    const config = makeConfig([makeSection({ id: "one" })], [makeUrlItem({ id: "a", sectionId: "one" })]);
    expect(() => deleteSection(config, "one", { mode: "move-items", targetSectionId: "one" })).toThrow(DomainError);
  });

  it("counts items per section, including empty sections", () => {
    const config = makeConfig(
      [makeSection({ id: "one" }), makeSection({ id: "two" })],
      [
        makeUrlItem({ id: "a", sectionId: "one" }),
        makeUrlItem({ id: "b", sectionId: "one" }),
        makeUrlItem({ id: "c", sectionId: "missing" }),
      ],
    );
    const counts = sectionItemCounts(config);
    expect(counts.get("one")).toBe(2);
    expect(counts.get("two")).toBe(0);
    expect(counts.get("missing")).toBe(1);
  });
});

describe("item operations", () => {
  it("creates an item with generated identity and normalized lists", () => {
    const config = makeConfig([makeSection({ id: "one" })], [makeUrlItem({ id: "a", sectionId: "one", order: 0 })]);
    const next = createItem(
      config,
      urlDraft({ title: "  Docs  ", aliases: ["Docs", "docs"], keywords: ["Reference", "reference"] }),
      { id: "item-new", now: LATER },
    );
    expect(next.items.find((item) => item.id === "item-new")).toMatchObject({
      title: "Docs",
      aliases: ["Docs"],
      keywords: ["Reference"],
      order: 1,
      createdAt: LATER.toISOString(),
      updatedAt: LATER.toISOString(),
    });
  });

  it("updates an item and moves it to the end of a new section", () => {
    const config = makeConfig(
      [makeSection({ id: "one", order: 0 }), makeSection({ id: "two", order: 1 })],
      [
        makeUrlItem({ id: "a", sectionId: "one", order: 0, createdAt: NOW }),
        makeUrlItem({ id: "b", sectionId: "two", order: 0 }),
      ],
    );
    const next = updateItem(config, "a", urlDraft({ sectionId: "two", title: "Moved" }), { now: LATER });
    const updated = next.items.find((item) => item.id === "a");
    expect(updated).toMatchObject({ sectionId: "two", title: "Moved", createdAt: NOW });
    expect(updated?.updatedAt).toBe(LATER.toISOString());
    expect(updated?.order).toBe(1);
  });

  it("moves an item between sections", () => {
    const config = makeConfig(
      [makeSection({ id: "one" }), makeSection({ id: "two" })],
      [makeUrlItem({ id: "a", sectionId: "one", order: 0 })],
    );
    const next = moveItemToSection(config, "a", "two", { now: LATER });
    expect(next.items[0]).toMatchObject({ id: "a", sectionId: "two", order: 0 });
  });

  it("reorders items inside a section", () => {
    const config = makeConfig(
      [makeSection({ id: "one" })],
      [
        makeUrlItem({ id: "a", sectionId: "one", order: 0 }),
        makeUrlItem({ id: "b", sectionId: "one", order: 1 }),
        makeUrlItem({ id: "c", sectionId: "one", order: 2 }),
      ],
    );
    const next = moveItem(config, "c", "up", { now: LATER });
    expect(next.items.map((item) => item.id)).toEqual(["a", "c", "b"]);
    expect(next.items.map((item) => item.order)).toEqual([0, 1, 2]);
  });

  it("deletes an item", () => {
    const config = makeConfig([makeSection({ id: "one" })], [makeUrlItem({ id: "a", sectionId: "one" })]);
    expect(deleteItem(config, "a").items).toHaveLength(0);
  });

  it("raises domain errors for unknown ids and sections", () => {
    const config = makeConfig([makeSection({ id: "one" })], []);
    expect(() => createItem(config, urlDraft({ sectionId: "missing" }))).toThrow(DomainError);
    expect(() => updateSection(config, "missing", { title: "X" })).toThrow(DomainError);
    expect(() => deleteItem(config, "missing")).toThrow(DomainError);
  });
});
