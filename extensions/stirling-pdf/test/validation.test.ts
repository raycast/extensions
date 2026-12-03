import { expect, test } from "vitest";
import {
  isPageList,
  isPositiveInteger,
  isSize,
  isSplitPoints,
  protectionProblems,
  sortSplitPoints,
} from "../src/lib/validation";

test.each(["1", "1,3,5-9", " 2, 5 ", "3-", "all", "2n+1", "n"])("accepts pages %s", (value) => {
  expect(isPageList(value)).toBe(true);
});

test.each(["", " ", ",", "1,,2", "a", "1;2", "-3", "1-2-3"])("rejects pages %j", (value) => {
  expect(isPageList(value)).toBe(false);
});

test.each([
  ["10MB", true],
  ["500 kb", true],
  ["1.5", true],
  ["0MB", false],
  ["MB", false],
  ["10TB", false],
])("size %s is %s", (value, expected) => {
  expect(isSize(value)).toBe(expected);
});

test.each([
  ["3", true],
  ["0", false],
  ["1.5", false],
  ["", false],
])("whole number %j is %s", (value, expected) => {
  expect(isPositiveInteger(value)).toBe(expected);
});

test("split points are plain pages, sent in ascending order", () => {
  expect(isSplitPoints("5, 2")).toBe(true);
  expect(isSplitPoints("2-5")).toBe(false);
  expect(sortSplitPoints("10,5,2,5")).toBe("2,5,10");
});

test.each([
  ["nothing entered", {}, { password: "Enter a password" }],
  ["a typo in the confirmation", { password: "a", confirmation: "b" }, { confirmation: "Does not match" }],
  [
    "restrictions nobody can lift",
    { password: "a", confirmation: "a", preventPrinting: true },
    { ownerPassword: "Needed for restrictions" },
  ],
  [
    "one password for both roles",
    { password: "a", confirmation: "a", ownerPassword: "a" },
    { ownerPassword: "Must be different" },
  ],
  ["an open password", { password: "a", confirmation: "a" }, {}],
  ["restrictions only", { ownerPassword: "o", preventModify: true }, {}],
])("protection with %s", (_label, entered, expected) => {
  const empty = { password: "", confirmation: "", ownerPassword: "" };
  const open = { preventPrinting: false, preventModify: false, preventExtractContent: false };
  expect(protectionProblems({ ...empty, ...open, ...entered })).toEqual(expected);
});
