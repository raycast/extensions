import { describe, expect, it } from "vitest";

import { truncate } from "./text";

describe("truncate", () => {
  it("keeps a text up to the maximum length", () => {
    expect(truncate("GitHub", 6)).toBe("GitHub");
  });

  it("cuts a longer text to the maximum length, ending it with …", () => {
    expect(truncate("GitHub", 5)).toBe("GitH…");
  });

  it("leaves out the spaces before the …", () => {
    expect(truncate("Git Hub", 5)).toBe("Git…");
  });
});
