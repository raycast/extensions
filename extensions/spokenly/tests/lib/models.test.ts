import { describe, it, expect } from "vitest";
import { MODEL_REGISTRY, getModel } from "../../src/lib/models";

describe("MODEL_REGISTRY", () => {
  it("contains Parakeet Ultra and current Soniox IDs", () => {
    expect(getModel("parakeetUltra")?.label).toBe("Parakeet Ultra");
    expect(getModel("soniox-async")?.label).toBe("Soniox");
  });

  it("contains both Whisper and cloud providers", () => {
    expect(MODEL_REGISTRY.some((m) => m.provider === "Whisper")).toBe(true);
    expect(MODEL_REGISTRY.some((m) => m.provider === "OpenAI")).toBe(true);
  });

  it("all entries have non-empty id and label", () => {
    for (const m of MODEL_REGISTRY) {
      expect(m.id).toBeTruthy();
      expect(m.label).toBeTruthy();
    }
  });

  it("no duplicate ids", () => {
    const ids = MODEL_REGISTRY.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("getModel", () => {
  it("returns a registered model", () => {
    expect(getModel("parakeetTDT06")?.label).toContain("Parakeet");
  });

  it("returns undefined for an unknown model", () => {
    expect(getModel("completelyBogusModelIdXyz")).toBeUndefined();
  });
});
