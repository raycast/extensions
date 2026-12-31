import { describe, expect, it } from "vitest";

import { getEntryPath, getMissingGroups, validateTitle } from "./entry-creation";

describe("getEntryPath", () => {
  // the CLI searches a relative path in every group
  it("is absolute", () => {
    expect(getEntryPath("Work/Servers", "GitHub")).toBe("/Work/Servers/GitHub");
    expect(getEntryPath("", "GitHub")).toBe("/GitHub");
  });
});

describe("getMissingGroups", () => {
  it("lists the missing levels, parents first", () => {
    expect(getMissingGroups(["", "Work"], "Work/Servers/Linux")).toEqual(["Work/Servers", "Work/Servers/Linux"]);
  });

  it("is empty for an existing group or the root group", () => {
    expect(getMissingGroups(["", "Work"], "Work")).toEqual([]);
    expect(getMissingGroups([""], "")).toEqual([]);
  });
});

describe("validateTitle", () => {
  const groups = [
    { path: "", titles: ["Root Entry"] },
    { path: "Work", titles: ["GitHub", ""] },
  ];

  it("accepts an empty title, but not one with /", () => {
    expect(validateTitle("", "", groups)).toBeUndefined();
    expect(validateTitle("a/b", "Work", groups)).toBe(
      "This extension can't create titles with /. Use the KeePassXC app instead",
    );
  });

  it("refuses a title already used in the group", () => {
    expect(validateTitle("GitHub", "Work", groups)).toBe(
      "Title already used in this group. Choose another or use the KeePassXC app",
    );
    expect(validateTitle("", "Work", groups)).toBe(
      "Title already used in this group. Choose another or use the KeePassXC app",
    );
    expect(validateTitle("GitHub", "", groups)).toBeUndefined();
    expect(validateTitle("GitHub", "Work/New", groups)).toBeUndefined();
  });
});
