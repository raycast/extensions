import test from "node:test";
import assert from "node:assert/strict";
import { isValidUrl } from "../src/url.ts";
import manifest from "../package.json" with { type: "json" };

test("both commands use the same protocol defaults", () => {
  assert.deepEqual(manifest.commands[1].preferences, manifest.commands[0].preferences);
});

test("only enabled protocols and configured app schemes are accepted", () => {
  const prefs = { allowHttps: true, allowTel: true, customSchemes: "obsidian://, SLACK:, vscode" };
  for (const url of ["https://example.com", "tel:123", "obsidian://open", "slack://channel", "vscode://file"]) {
    assert.ok(isValidUrl(url, prefs));
  }
  for (const url of ["", "not a url", "http://example.com", "file:///tmp", "javascript:alert(1)"]) {
    assert.ok(!isValidUrl(url, prefs));
  }
});
