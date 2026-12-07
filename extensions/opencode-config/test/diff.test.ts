import { describe, expect, it } from "vitest";
import { applyChanges } from "../src/lib/config-file";
import { unifiedDiff } from "../src/lib/diff";

describe("unifiedDiff", () => {
  it("shows changed lines with context", () => {
    const before = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"].join("\n");
    const after = ["a", "b", "c", "d", "E", "f", "g", "h", "i", "j"].join("\n");
    const diff = unifiedDiff(before, after, 1);
    expect(diff.text).toBe(["  d", "- e", "+ E", "  f"].join("\n"));
    expect(diff).toMatchObject({ added: 1, removed: 1 });
  });

  it("separates distant hunks", () => {
    const lines = Array.from({ length: 20 }, (_, i) => `line ${i}`);
    const after = [...lines];
    after[2] = "changed 2";
    after[17] = "changed 17";
    const diff = unifiedDiff(lines.join("\n"), after.join("\n"), 1);
    expect(diff.text.split("\n").filter((l) => l === "@@")).toHaveLength(1);
  });

  it("is empty for identical text", () => {
    expect(unifiedDiff("x\ny", "x\ny").text).toBe("");
  });
});

describe("applyChanges insertAt", () => {
  it("can insert a property first", () => {
    const text = applyChanges('{\n  "a": 1\n}\n', [{ path: ["$schema"], value: "s", insertAt: 0 }]);
    expect(text.indexOf('"$schema"')).toBeLessThan(text.indexOf('"a"'));
  });
});
