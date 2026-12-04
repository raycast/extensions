import { describe, expect, it } from "vitest";
import { discussionRows } from "../src/lib/discussions";
import { parseFeedPage } from "../src/lib/feed";

const origin = "https://app.tinkerer.club";
describe("discussion widget", () => {
  it("uses feed order and stable IDs with plain excerpts, even without a permalink", () => {
    const { posts } = parseFeedPage(
      {
        items: [
          { id: "join", type: "MEMBER_JOINED" },
          { id: "a", type: "SHORT", content: "<p>First   line</p>", commentsCount: 3, author: { name: "Ada" } },
          { id: "a", type: "SHORT", content: "Duplicate" },
          { id: "b", type: "SHORT", title: "A title", url: "/posts/b" },
          { id: "article", type: "ARTICLE", title: "Long read" },
        ],
      },
      origin,
    );
    expect(discussionRows(posts)).toEqual([
      { id: "a", title: "First line", author: "Ada", replies: 3, url: undefined },
      { id: "b", title: "A title", author: "Tinkerer", replies: undefined, url: origin + "/posts/b" },
    ]);
  });
  it("shows a verified zero and leaves an omitted reply count blank", () => {
    const { posts } = parseFeedPage(
      {
        items: [
          { id: "a", type: "SHORT", replyCount: 0 },
          { id: "b", type: "SHORT" },
        ],
      },
      origin,
    );
    expect(discussionRows(posts).map((p) => p.replies)).toEqual([0, undefined]);
  });
});
