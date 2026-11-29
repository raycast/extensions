import { describe, expect, it } from "vitest";

import { parseTweetUrl } from "../src/lib/tweet-url";

describe("parseTweetUrl", () => {
  it.each([
    "https://x.com/BarackObama/status/266031293945503744",
    "https://twitter.com/BarackObama/status/266031293945503744?s=20",
    "mobile.x.com/BarackObama/status/266031293945503744/photo/1",
  ])("parses %s", (input) => {
    expect(parseTweetUrl(input)).toEqual({ username: "BarackObama", tweetId: "266031293945503744" });
  });

  it.each(["", "https://example.com/a/status/1", "https://x.com/BarackObama", "not a url"])("rejects %s", (input) => {
    expect(parseTweetUrl(input)).toBeNull();
  });
});
