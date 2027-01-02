import { describe, expect, it } from "vitest";
import { PatternList } from "../src/core/patterns";

describe("PatternList", () => {
  it.each(["*.sln;*.slnx", "*.sln; *.slnx", "*.sln, *.slnx", " *.sln ;; *.slnx ; "])("splits %j on ; and ,", (text) => {
    expect(PatternList.parse(text).patterns).toEqual(["*.sln", "*.slnx"]);
  });

  it.each([
    ["Foo.sln", true],
    ["FOO.SLN", true],
    ["Foo.slnx", true],
    ["Foo.sln.bak", false],
    ["Foo.csproj", false],
  ])("matches %s case-insensitively and as a whole name: %s", (name, expected) => {
    expect(PatternList.parse("*.sln;*.slnx").matches(name)).toBe(expected);
  });

  it("supports ? and escapes", () => {
    expect(PatternList.parse("a?.txt").matches("ab.txt")).toBe(true);
    expect(PatternList.parse("a?.txt").matches("abc.txt")).toBe(false);
    expect(PatternList.parse("a\\*.txt").matches("a*.txt")).toBe(true);
    expect(PatternList.parse("a\\*.txt").matches("ab.txt")).toBe(false);
    expect(PatternList.parse("(x)+.txt").matches("(x)+.txt")).toBe(true);
  });

  it("gives an empty list for empty text", () => {
    expect(PatternList.parse(null).isEmpty).toBe(true);
    expect(PatternList.parse("  ").isEmpty).toBe(true);
    expect(PatternList.parse("").matches("a.sln")).toBe(false);
  });
});
