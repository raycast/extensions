import assert from "node:assert/strict";
import test from "node:test";
import { numbered } from "../src/titles.ts";

test("tabs that share a title get a number, so no two menu items at one level look the same", () => {
  const tab = (id: string, title: string) => ({ spaceId: "s", spaceName: "S", id, title, url: `https://example.com/${id}` });
  assert.deepEqual(
    numbered([tab("1", "Inbox"), tab("2", "Docs"), tab("3", "Inbox"), tab("4", "Inbox")]).map((x) => x.title),
    ["Inbox", "Docs", "Inbox (2)", "Inbox (3)"],
  );
});
