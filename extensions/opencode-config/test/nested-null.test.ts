import { describe, expect, it } from "vitest";
import { applyChanges, parseConfigText } from "../src/lib/config-file";

describe("applyChanges with non-object parents", () => {
  it("replaces a null parent with an object", () => {
    const text = applyChanges('{ "theme": null }\n', [{ path: ["theme", "mode"], value: "dark" }]);
    expect(parseConfigText(text).data).toEqual({ theme: { mode: "dark" } });
  });

  it("replaces a boolean parent with an object", () => {
    const text = applyChanges('{ "formatter": true }\n', [
      { path: ["formatter", "prettier", "disabled"], value: true },
    ]);
    expect(parseConfigText(text).data).toEqual({ formatter: { prettier: { disabled: true } } });
  });

  it("removing below a missing parent is a no-op", () => {
    expect(applyChanges('{ "a": 1 }\n', [{ path: ["b", "c"], value: undefined }])).toBe('{ "a": 1 }\n');
  });
});
