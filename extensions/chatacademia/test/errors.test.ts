import { describe, expect, it } from "vitest";
import { errorDetail } from "../src/lib/errors";
import { ChatAcademiaError, errorForHttpStatus } from "../src/lib/mcp-protocol";

describe("errorDetail", () => {
  it("drops a repeated title", () => {
    expect(errorDetail(errorForHttpStatus(429, ""))).toBe("Wait a minute and try again.");
  });
  it("keeps other messages", () => {
    expect(errorDetail(new ChatAcademiaError("Your plan has ended.", "plan"))).toBe("Your plan has ended.");
  });
});
