import { describe, expect, it } from "vitest";

import { createEntry } from "../../test/support/factories";
import { getGroupLabel, getGroups, isExpired } from "./entry-listing";

describe("getGroups", () => {
  it("lists each group once, sorted, without the root group", () => {
    const entries = ["Work", "", "personal", "Work"].map((group) => createEntry({ group }));
    expect(getGroups(entries)).toEqual(["personal", "Work"]);
  });
});

describe("isExpired", () => {
  it.each([
    ["2020-01-01T00:00:00Z", true],
    ["2999-01-01T00:00:00Z", false],
    ["", false],
  ])("is %s expired: %s", (expiryTime, expected) => {
    expect(isExpired(createEntry({ expiryTime }))).toBe(expected);
  });
});

describe("getGroupLabel", () => {
  it.each([
    ["Work", "Work"],
    ["Personal/Banking", "…/Banking"],
    ["Personal/Banking/A Very Long Group Name For The Credit Cards", "…/A Very Lo…"],
    ["A Very Long Group Name", "A Very Long…"],
  ])("labels %s as %s", (group, label) => {
    expect(getGroupLabel(group)).toBe(label);
  });

  it("labels a group by the given maximum length", () => {
    expect(getGroupLabel("Personal/Banking", 18)).toBe("Personal/Banking");
  });
});
