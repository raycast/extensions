import { describe, expect, it } from "vitest";
import {
  collectBindings,
  findBindingByNickname,
  matchesBindingQuery,
  normalizeNickname,
  parseBindingValue,
  serializeBindingValue,
  sortBindings,
} from "../src/bindings-logic";

describe("normalizeNickname", () => {
  it("normalizes launch nicknames", () => {
    expect(normalizeNickname(" Mom ")).toBe("mom");
    expect(normalizeNickname("Design GCS")).toBe("design gcs");
    expect(normalizeNickname("team:core")).toBe("team:core");
    expect(normalizeNickname("")).toBe(undefined);
    expect(normalizeNickname("-bad")).toBe(undefined);
    expect(normalizeNickname("x".repeat(41))).toBe(undefined);
  });
});

describe("binding value encoding", () => {
  it("round-trips user and group bindings", () => {
    const user = serializeBindingValue({
      kind: "user",
      target: "demo.user",
      pinned: true,
      tag: " Family ",
    });
    expect(parseBindingValue(user)).toEqual({
      kind: "user",
      target: "demo.user",
      pinned: true,
      tag: "Family",
    });

    const group = serializeBindingValue({
      kind: "group",
      target: "12345678901",
      pinned: false,
    });
    expect(parseBindingValue(group)).toEqual({
      kind: "group",
      target: "12345678901",
      pinned: false,
    });
  });

  it("rejects invalid payloads", () => {
    expect(parseBindingValue("{nope")).toBe(undefined);
    expect(
      parseBindingValue(
        JSON.stringify({ kind: "user", target: "bad name", pinned: true }),
      ),
    ).toBe(undefined);
    expect(
      parseBindingValue(
        JSON.stringify({ kind: "group", target: "abc", pinned: false }),
      ),
    ).toBe(undefined);
  });
});

describe("collectBindings and search", () => {
  const items = {
    "binding:mom": JSON.stringify({
      kind: "user",
      target: "mom.handle",
      pinned: true,
      tag: "Family",
    }),
    "binding:design-gcs": JSON.stringify({
      kind: "group",
      target: "12345678901",
      pinned: false,
    }),
    "binding:bad": "nope",
    unrelated: true,
  };

  it("collects and sorts pinned nicknames first", () => {
    expect(collectBindings(items).map((item) => item.nickname)).toEqual([
      "mom",
      "design-gcs",
    ]);
    expect(
      sortBindings([
        {
          nickname: "zeta",
          kind: "user",
          target: "z",
          pinned: false,
        },
        {
          nickname: "alpha",
          kind: "group",
          target: "12345",
          pinned: true,
        },
      ]).map((item) => item.nickname),
    ).toEqual(["alpha", "zeta"]);
  });

  it("finds nicknames and matches search terms including gcs", () => {
    const bindings = collectBindings(items);
    expect(findBindingByNickname(bindings, "MOM")?.target).toBe("mom.handle");
    expect(matchesBindingQuery(bindings[1], "gcs")).toBe(true);
    expect(matchesBindingQuery(bindings[0], "family")).toBe(true);
    expect(matchesBindingQuery(bindings[0], "missing")).toBe(false);
  });
});
