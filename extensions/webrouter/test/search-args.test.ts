import assert from "node:assert/strict";
import test from "node:test";
import { buildSearchArgs, normalizeDomain, parseDomains } from "../src/search-args.ts";

test("normalizeDomain trims and extracts hostnames from URLs or hosts", () => {
  assert.equal(normalizeDomain(""), undefined);
  assert.equal(normalizeDomain("   "), undefined);
  assert.equal(normalizeDomain("docs.python.org"), "docs.python.org");
  assert.equal(normalizeDomain("  DOCS.PYTHON.ORG. "), "docs.python.org");
  assert.equal(normalizeDomain("https://docs.python.org/3/library/asyncio.html"), "docs.python.org");
  assert.equal(normalizeDomain("http://example.com:8080/path"), "example.com");
  assert.equal(normalizeDomain("--bad-flag"), undefined);
});

test("parseDomains handles single, comma/space-separated, and duplicate domains", () => {
  assert.deepEqual(parseDomains(undefined), []);
  assert.deepEqual(parseDomains("  "), []);
  assert.deepEqual(parseDomains("docs.python.org"), ["docs.python.org"]);
  assert.deepEqual(parseDomains("docs.python.org, pypi.org docs.python.org"), ["docs.python.org", "pypi.org"]);
});

test("buildSearchArgs omits --include-domain when domain is blank and includes it otherwise", () => {
  assert.deepEqual(buildSearchArgs("asyncio tutorial", 10), ["search", "asyncio tutorial", "-n", "10"]);
  assert.deepEqual(buildSearchArgs("asyncio tutorial", 10, "   "), ["search", "asyncio tutorial", "-n", "10"]);
  assert.deepEqual(buildSearchArgs("asyncio tutorial", 10, "docs.python.org"), [
    "search",
    "asyncio tutorial",
    "-n",
    "10",
    "--include-domain",
    "docs.python.org",
  ]);
  assert.deepEqual(buildSearchArgs("asyncio tutorial", 10, "https://docs.python.org/3/, pypi.org"), [
    "search",
    "asyncio tutorial",
    "-n",
    "10",
    "--include-domain",
    "docs.python.org",
    "--include-domain",
    "pypi.org",
  ]);
});
