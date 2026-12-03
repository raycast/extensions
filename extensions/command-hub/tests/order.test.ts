import { describe, expect, it } from "vitest";
import {
  nextItemOrder,
  nextSectionOrder,
  normalizeOrder,
  sectionItems,
  nonEmptySections,
  dropdownSections,
  sortItems,
  sortSections,
} from "../src/domain/order";
import { makeSection, makeUrlItem } from "./helpers";
import type { HubItem } from "../src/domain/types";

describe("ordering", () => {
  it("sorts sections by order and then title", () => {
    const sections = [
      makeSection({ id: "b", title: "Beta", order: 1 }),
      makeSection({ id: "a", title: "Alpha", order: 1 }),
      makeSection({ id: "c", title: "Gamma", order: 0 }),
    ];
    expect(sortSections(sections).map((section) => section.id)).toEqual(["c", "a", "b"]);
  });

  it("sorts items by order and then title", () => {
    const items = [
      makeUrlItem({ id: "b", title: "Beta", order: 2 }),
      makeUrlItem({ id: "a", title: "Alpha", order: 2 }),
      makeUrlItem({ id: "c", title: "Gamma", order: 1 }),
    ];
    expect(sortItems(items).map((item) => item.id)).toEqual(["c", "a", "b"]);
  });

  it("filters items by section", () => {
    const items = [
      makeUrlItem({ id: "a", sectionId: "one" }),
      makeUrlItem({ id: "b", sectionId: "two" }),
      makeUrlItem({ id: "c", sectionId: "one" }),
    ];
    expect(sectionItems(items, "one").map((item) => item.id)).toEqual(["a", "c"]);
  });

  it("normalizes section and item order in place without losing items", () => {
    const sections = [makeSection({ id: "one", order: 7 }), makeSection({ id: "two", order: 2 })];
    const items = [
      makeUrlItem({ id: "a", sectionId: "one", order: 9 }),
      makeUrlItem({ id: "b", sectionId: "two", order: 4 }),
      makeUrlItem({ id: "c", sectionId: "one", order: 1 }),
      makeUrlItem({ id: "orphan", sectionId: "missing", order: 3 }),
    ];

    const result = normalizeOrder(sections, items);

    expect(result.sections.map((section) => [section.id, section.order])).toEqual([
      ["two", 0],
      ["one", 1],
    ]);
    expect(result.items.filter((item) => item.sectionId === "one").map((item) => [item.id, item.order])).toEqual([
      ["c", 0],
      ["a", 1],
    ]);
    expect(result.items.find((item) => item.id === "orphan")).toMatchObject({
      sectionId: "missing",
      order: 0,
    });
    expect(result.items).toHaveLength(4);
  });

  it("computes the next order values", () => {
    const sections = [makeSection({ order: 0 }), makeSection({ id: "b", order: 4 })];
    const items = [
      makeUrlItem({ id: "a", sectionId: "one", order: 2 }),
      makeUrlItem({ id: "b", sectionId: "one", order: 5 }),
    ];
    expect(nextSectionOrder(sections)).toBe(5);
    expect(nextItemOrder(items, "one")).toBe(6);
    expect(nextItemOrder(items, "empty")).toBe(0);
  });
});

describe("empty section filtering", () => {
  it("keeps only sections that contain items", () => {

    const sections = [
      { id: "a", title: "A", icon: "folder", aliases: [], order: 0 },
      { id: "b", title: "B", icon: "folder", aliases: [], order: 1 },
      { id: "c", title: "C", icon: "folder", aliases: [], order: 2 },
    ];
    const items = [{ id: "i1", title: "One", type: "url", sectionId: "b", order: 0, target: { url: "https://example.com" } }] as HubItem[];
    expect(nonEmptySections(sections, items).map((s) => s.id)).toEqual(["b"]);
  });

  it("excludes every empty section from the dropdown list and keeps the order of populated ones", () => {
    const sections = [
      { id: "a", title: "A", icon: "folder", aliases: [], order: 0 },
      { id: "b", title: "B", icon: "folder", aliases: [], order: 1 },
      { id: "c", title: "C", icon: "folder", aliases: [], order: 2 },
      { id: "d", title: "D", icon: "folder", aliases: [], order: 3 },
    ];
    const items = [
      { id: "i1", title: "One", type: "url", sectionId: "d", order: 0, target: { url: "https://example.com" } } as HubItem,
      { id: "i2", title: "Two", type: "url", sectionId: "a", order: 0, target: { url: "https://example.com" } } as HubItem,
    ];
    expect(dropdownSections(sections, items).map((s) => s.id)).toEqual(["a", "d"]);
  });
});
