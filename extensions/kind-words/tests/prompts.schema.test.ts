import { describe, expect, it } from "vitest";
import { validate, prompts } from "../src/data/prompts.schema";

const valid = (over: Record<string, unknown> = {}) => ({
  id: "prompt-001",
  kind: "person",
  text: "Who answered a question you were embarrassed to ask?",
  context: "Think about the last week at work.",
  examples: ["Dana, about the billing service."],
  ...over,
});

describe("prompts validate", () => {
  it("accepts a valid array", () => {
    expect(() => validate([valid()])).not.toThrow();
  });

  it("returns parsed entries with all fields", () => {
    expect(validate([valid()])[0]).toMatchObject({
      id: "prompt-001",
      kind: "person",
      text: expect.any(String),
      context: expect.any(String),
      examples: expect.any(Array),
    });
  });

  it("rejects non-array root and non-object entries", () => {
    expect(() => validate("nope")).toThrow(/expected an array/);
    expect(() => validate(null)).toThrow(/expected an array/);
    expect(() => validate([null])).toThrow(/entry is not an object/);
  });

  it("rejects missing/empty id", () => {
    expect(() => validate([valid({ id: undefined })])).toThrow(/invalid id/);
    expect(() => validate([valid({ id: "" })])).toThrow(/invalid id/);
  });

  it("rejects an unknown kind", () => {
    expect(() => validate([valid({ kind: "place" })])).toThrow(/invalid kind/);
    expect(() => validate([valid({ kind: undefined })])).toThrow(/invalid kind/);
  });

  it("rejects missing/empty text and context", () => {
    expect(() => validate([valid({ text: "   " })])).toThrow(/invalid text/);
    expect(() => validate([valid({ context: "" })])).toThrow(/invalid context/);
  });

  it("accepts 0 to 3 examples and rejects more or blank ones", () => {
    expect(() => validate([valid({ examples: [] })])).not.toThrow();
    expect(() => validate([valid({ examples: ["a", "b", "c"] })])).not.toThrow();
    expect(() => validate([valid({ examples: ["a", "b", "c", "d"] })])).toThrow(/invalid examples/);
    expect(() => validate([valid({ examples: ["good", " "] })])).toThrow(/invalid examples/);
    expect(() => validate([valid({ examples: "string" })])).toThrow(/invalid examples/);
  });

  it("rejects duplicate id", () => {
    expect(() => validate([valid({ id: "prompt-100" }), valid({ id: "prompt-100" })])).toThrow(/duplicate id/);
  });
});

describe("prompts corpus", () => {
  it("covers people and experiences", () => {
    expect(prompts.filter((p) => p.kind === "person").length).toBeGreaterThanOrEqual(15);
    expect(prompts.filter((p) => p.kind === "experience").length).toBeGreaterThanOrEqual(8);
  });

  it("has unique ids", () => {
    const ids = prompts.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
