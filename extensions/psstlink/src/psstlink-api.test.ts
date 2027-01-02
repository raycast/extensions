import { buildShareUrl } from "./psstlink-api";

describe("buildShareUrl", () => {
  it("builds a url with fragment key", () => {
    expect(buildShareUrl("https://psstlink.com", "abc123", "keyPart")).toBe("https://psstlink.com/s/abc123#keyPart");
  });
});
