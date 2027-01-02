import assert from "node:assert/strict";
import test from "node:test";
import { parseExtensionConfig, parseFileTypeFilter, parseQuerySort, parseWindowMode } from "../src/lib/config";

test("parseExtensionConfig applies safe defaults and normalizes invalid or blank values", () => {
  assert.deepEqual(parseExtensionConfig({}), {
    defaultSort: "relevance",
    defaultWindow: "standard",
    includeOffline: true,
    showDetailByDefault: false,
    socketPath: undefined,
  });

  assert.deepEqual(
    parseExtensionConfig({
      defaultSort: "size_desc",
      defaultWindow: "floating",
      includeOffline: false,
      showDetailByDefault: true,
      socketPath: "  ~/custom/lokii.sock  ",
    }),
    {
      defaultSort: "size_desc",
      defaultWindow: "floating",
      includeOffline: false,
      showDetailByDefault: true,
      socketPath: "~/custom/lokii.sock",
    },
  );

  assert.deepEqual(
    parseExtensionConfig({
      defaultSort: "unknown_sort",
      defaultWindow: "popup",
      socketPath: "   ",
    }),
    {
      defaultSort: "relevance",
      defaultWindow: "standard",
      includeOffline: true,
      showDetailByDefault: false,
      socketPath: undefined,
    },
  );
});

test("parseQuerySort, parseFileTypeFilter, and parseWindowMode validate against canonical options", () => {
  assert.equal(parseQuerySort("path_asc"), "path_asc");
  assert.equal(parseQuerySort("invalid"), undefined);
  assert.equal(parseFileTypeFilter("code"), "code");
  assert.equal(parseFileTypeFilter("invalid"), undefined);
  assert.equal(parseWindowMode("floating"), "floating");
  assert.equal(parseWindowMode(undefined), "standard");
});
