import { describe, expect, it } from "vitest";
import { IMPORT_EXPORT_OPERATION_SPECS } from "../src/ui/import-export";

describe("import/export operations", () => {
  it("lists every operation in the intended order", () => {
    expect(IMPORT_EXPORT_OPERATION_SPECS.map((operation) => operation.id)).toEqual([
      "import-json",
      "import-clipboard",
      "export-clipboard",
      "refresh-catalog",
      "reset-defaults",
    ]);
  });

  it("never launches a JSON import implicitly: it is a selectable row like the others", () => {
    const ids = IMPORT_EXPORT_OPERATION_SPECS.map((operation) => operation.id);
    expect(ids).toContain("import-json");
    const jsonOperation = IMPORT_EXPORT_OPERATION_SPECS.find((operation) => operation.id === "import-json");
    expect(jsonOperation?.destructive).toBeUndefined();
    expect(jsonOperation?.title).toMatch(/JSON/);
  });

  it("marks only the reset operation as destructive", () => {
    const destructiveIds = IMPORT_EXPORT_OPERATION_SPECS.filter((operation) => operation.destructive).map((o) => o.id);
    expect(destructiveIds).toEqual(["reset-defaults"]);
  });

  it("gives every operation a subtitle that explains what it does", () => {
    for (const operation of IMPORT_EXPORT_OPERATION_SPECS) {
      expect(operation.subtitle.length).toBeGreaterThan(0);
    }
  });

  it("keeps a stable, unique operation id for each row", () => {
    const ids = IMPORT_EXPORT_OPERATION_SPECS.map((operation) => operation.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
