import assert from "node:assert/strict";
import test from "node:test";
import { unreadQuery, unreadSearchUrl } from "../src/lib/unread.ts";

test("the browser opens the same unrestricted unread search for the connected account", () => {
  const email = "work+archive@example.com";
  const url = new URL(unreadSearchUrl(email));
  assert.equal(url.origin, "https://mail.google.com");
  assert.equal(url.searchParams.get("authuser"), email);
  assert.equal(unreadQuery, "is:unread");
  assert.equal(decodeURIComponent(url.hash), "#search/" + unreadQuery);
});
