import { describe, expect, it } from "vitest";
import { listFields } from "../src/lib/fields";
import { mergeLayers } from "../src/lib/merge";
import { fixture, loadBundledSchema } from "./helpers";

const schema = loadBundledSchema("config");

describe("listFields", () => {
  it("lists a section's settings with values and hides unused outdated keys", () => {
    const rows = listFields(schema, { update: "auto" }, { keys: ["update", "autoupdate", "share"] });
    expect(rows.map((r) => [r.key, r.value])).toEqual([
      ["update", "auto"],
      ["share", undefined],
    ]);
  });

  it("shows outdated keys that are in use, with their replacement", () => {
    const rows = listFields(schema, fixture("v1-config.jsonc"), { keys: ["update", "autoupdate"] });
    const outdated = rows.find((r) => r.key === "autoupdate");
    expect(outdated?.outdated?.replacement).toBe("update");
  });

  it("lists nested settings and flags outdated nested keys", () => {
    const rows = listFields(schema, fixture("v1-config.jsonc"), { basePath: ["compaction"] });
    expect(rows.find((r) => r.key === "auto")?.value).toBe(false);
    expect(rows.find((r) => r.key === "prune")?.outdated).toBeDefined();
  });

  it("reports effective values and their source", () => {
    const merged = mergeLayers([
      { id: "global", data: { share: "manual" } },
      { id: "project", data: {} },
    ]);
    const [row] = listFields(schema, {}, { keys: ["share"], merged });
    expect(row).toMatchObject({ value: undefined, effective: "manual", source: "global" });
  });

  it("surfaces keys the schema doesn't know", () => {
    const rows = listFields(schema, { modle: "typo" }, { keys: ["modle"] });
    expect(rows).toEqual([expect.objectContaining({ key: "modle", unknown: true })]);
  });
});
