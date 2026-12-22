import assert from "node:assert/strict";
import { homedir } from "node:os";
import test from "node:test";
import { parseFolderQuery } from "../src/folder-query.ts";

test("exclusions respect folder boundaries and reset on clear", () => {
  const root = homedir() + "/GitHub";
  const query = parseFolderQuery("a -path:~/GitHub/");
  assert.equal(query.term, "a");
  assert.ok(query.excludes(root));
  assert.ok(query.excludes(root + "/repo"));
  assert.ok(!query.excludes(root + "2"));
  assert.ok(!parseFolderQuery("").excludes(root));
});

test("multiple normalized paths and quoted spaces preserve exact search", () => {
  const query = parseFolderQuery('-path:"~/My Files" [my folder] -path:/tmp/foo/../bar');
  assert.equal(query.term, "[my folder]");
  assert.ok(query.excludes(homedir() + "/My Files/a"));
  assert.ok(query.excludes("/tmp/bar"));
  assert.ok(!query.excludes("/tmp/foo"));
});

test("leaves literal text alone and handles an exclusion without a search term", () => {
  assert.equal(parseFolderQuery("a-path:/b -path:").term, "a-path:/b -path:");
  assert.equal(parseFolderQuery("-path:~/GitHub").term, "");
});
