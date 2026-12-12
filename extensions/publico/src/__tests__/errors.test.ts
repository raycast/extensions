import { describe, it, expect } from "vitest";
import {
  FeedError,
  getErrorMessage,
  getShortErrorMessage,
} from "../utils/errors";

describe("getErrorMessage", () => {
  it("returns the message of an Error", () => {
    expect(getErrorMessage(new Error("boom"))).toBe("boom");
  });

  it("stringifies non-Error thrown values", () => {
    expect(getErrorMessage("plain string")).toBe("plain string");
    expect(getErrorMessage(42)).toBe("42");
  });

  it("returns null for absent errors", () => {
    expect(getErrorMessage(null)).toBeNull();
    expect(getErrorMessage(undefined)).toBeNull();
  });
});

describe("getShortErrorMessage", () => {
  it("prefers a feed error's short message", () => {
    const error = new FeedError("Unable to load politica: long", "Short.");
    expect(getShortErrorMessage(error)).toBe("Short.");
    expect(getErrorMessage(error)).toBe("Unable to load politica: long");
  });

  it("falls back to the full message for other errors", () => {
    expect(getShortErrorMessage(new Error("boom"))).toBe("boom");
  });

  it("returns null for absent errors", () => {
    expect(getShortErrorMessage(undefined)).toBeNull();
  });
});
