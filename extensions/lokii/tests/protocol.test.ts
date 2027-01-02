import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { WireResponse, composeEffectiveQuery, normalizeSearchResponse, splitTopLevelOrClauses } from "../src/lib/protocol";

interface ContractFixture {
  responses: {
    paginated_with_offline_and_display_name: WireResponse;
    excluded_hint: WireResponse;
    protocol_error: WireResponse;
  };
}

function loadWireContractFixture(): ContractFixture {
  const fixturePath = path.resolve(__dirname, "../../tests/fixtures/query-wire-contract.json");
  return JSON.parse(fs.readFileSync(fixturePath, "utf8")) as ContractFixture;
}

test("normalizeSearchResponse satisfies shared Rust query.sock wire contract fixture", () => {
  const fixture = loadWireContractFixture();
  const paginated = normalizeSearchResponse(fixture.responses.paginated_with_offline_and_display_name);

  assert.equal(paginated.items.length, 3);
  assert.equal(paginated.items[0].isDir, true);
  assert.equal(paginated.items[0].isOffline, false);
  assert.equal(paginated.items[0].displayName, "微信");
  assert.equal(paginated.items[1].isOffline, true);
  assert.equal(paginated.items[1].displayName, undefined);
  assert.equal(paginated.items[2].displayName, undefined);
  assert.equal(paginated.hasMore, true);
  assert.equal(paginated.nextCursor, "cursor-token-2");
  assert.equal(paginated.truncated, false);
  assert.equal(paginated.isCaseSensitive, false);
  assert.equal(paginated.effectiveMode, "auto");
  assert.equal(paginated.effectiveSort, "size_desc");

  const excluded = normalizeSearchResponse(fixture.responses.excluded_hint);
  assert.equal(excluded.items.length, 0);
  assert.equal(excluded.hint, "/System");
  assert.equal(excluded.hasMore, false);
});

test("splitTopLevelOrClauses ignores pipes inside quotes and inline regex literals", () => {
  assert.deepEqual(splitTopLevelOrClauses("foo | bar | baz"), ["foo ", " bar ", " baz"]);
  assert.deepEqual(splitTopLevelOrClauses('"a | b" | report'), ['"a | b" ', " report"]);
  assert.deepEqual(splitTopLevelOrClauses("/foo|bar/i | *.swift"), ["/foo|bar/i ", " *.swift"]);
  assert.deepEqual(splitTopLevelOrClauses("!/a|b/ report | notes"), ["!/a|b/ report ", " notes"]);
  assert.deepEqual(splitTopLevelOrClauses("src/main.rs | src/lib.rs"), ["src/main.rs ", " src/lib.rs"]);
});

test("composeEffectiveQuery preserves query when fileType is all and injects into each OR branch otherwise", () => {
  assert.equal(composeEffectiveQuery("  report  ", "all"), "report");
  assert.equal(composeEffectiveQuery("   ", "all"), "");
  assert.equal(composeEffectiveQuery("", "folder"), "type:folder");
  assert.equal(composeEffectiveQuery("report", "doc"), "type:doc report");
  assert.equal(composeEffectiveQuery("foo | bar", "code"), "type:code foo | type:code bar");
  assert.equal(composeEffectiveQuery("/foo|bar/i | baz", "image"), "type:image /foo|bar/i | type:image baz");
});
