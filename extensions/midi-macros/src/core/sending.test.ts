import { describe, expect, it } from "vitest";
import { parseSendResults } from "./sending";

const sent = { isSent: true };
const failed = { isSent: false, error: "Destination 7 is not connected" };

describe("parseSendResults", () => {
  it("returns well-formed results unchanged", () => {
    expect(parseSendResults([sent, failed], 2)).toEqual([sent, failed]);
  });

  it("rejects a value that is not a list", () => {
    expect(() => parseSendResults(null, 0)).toThrow("Unexpected send results from Swift");
  });

  it("rejects a list that does not have one result per message", () => {
    expect(() => parseSendResults([sent], 2)).toThrow("Unexpected send results from Swift");
  });

  it.each([
    ["a missing state", {}],
    ["a failure without a reason", { isSent: false }],
    ["a null entry", null],
  ])("rejects a list containing %s", (_, entry) => {
    expect(() => parseSendResults([entry], 1)).toThrow("Unexpected send results from Swift");
  });
});
