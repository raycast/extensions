import { describe, expect, it } from "vitest";
import { sectionOfKey, sectionsFor } from "../src/lib/sections";
import { loadBundledSchema } from "./helpers";

describe("sectionsFor", () => {
  for (const [kind, file] of [
    ["opencode", "config"],
    ["cli", "cli"],
  ] as const) {
    it(`assigns every ${kind} schema key to exactly one section`, () => {
      const schema = loadBundledSchema(file);
      const sections = sectionsFor(kind, schema);
      const keys = sections.flatMap((s) => s.keys);
      const expected = Object.keys(schema.properties!).filter((k) => k !== "$schema");
      expect(new Set(keys).size).toBe(keys.length);
      expect([...keys].sort()).toEqual([...expected].sort());
    });
  }

  it("puts outdated keys next to their replacement", () => {
    const schema = loadBundledSchema("config");
    expect(sectionOfKey("opencode", schema, "provider")?.id).toBe("providers");
    expect(sectionOfKey("opencode", schema, "autoupdate")?.id).toBe("general");
    expect(sectionOfKey("opencode", schema, "permission")?.id).toBe("permissions");
  });

  it("collects keys it doesn't know into Other", () => {
    const schema = { properties: { model: {}, brandNew: {} } };
    const sections = sectionsFor("opencode", schema);
    expect(sections.map((s) => s.id)).toEqual(["general", "other"]);
    expect(sections[1].keys).toEqual(["brandNew"]);
  });
});
