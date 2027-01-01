import { describe, expect, it } from "vitest";
import { stringToHexColor } from "./color";

describe("stringToHexColor", () => {
  it("matches the previous color-hash output", () => {
    expect(stringToHexColor("my-project")).toBe("#927de8");
    expect(stringToHexColor("Gram")).toBe("#7dcbe8");
    expect(stringToHexColor("hello world")).toBe("#7de888");
  });

  it("is deterministic and returns lowercase six-digit hex", () => {
    const color = stringToHexColor("Gram");
    expect(color).toMatch(/^#[0-9a-f]{6}$/);
    expect(stringToHexColor("Gram")).toBe(color);
  });

  it("handles empty and unicode strings", () => {
    expect(stringToHexColor("")).toBe("#7d89e8");
    expect(stringToHexColor("émoji 🚀")).toBe("#e17de8");
  });
});
