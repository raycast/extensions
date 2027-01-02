import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  HandoffEnvironment,
  LOKII_RELEASES_URL,
  buildLokiiSearchUrl,
  buildQuicklinkDescriptor,
  handoffToLokii,
  percentEncodeQueryValue,
} from "../src/lib/lokii-handoff";
import { QuerySort } from "../src/lib/protocol";

interface WireSortFixture {
  deep_link_sorts: {
    supported: QuerySort[];
    omitted: QuerySort[];
  };
}

function loadSortContract(): WireSortFixture["deep_link_sorts"] {
  const fixturePath = path.resolve(__dirname, "../../tests/fixtures/query-wire-contract.json");
  const raw = JSON.parse(fs.readFileSync(fixturePath, "utf8")) as WireSortFixture;
  return raw.deep_link_sorts;
}

test("percentEncodeQueryValue matches RFC 3986 unreserved encoding for spaces, slashes, and CJK", () => {
  assert.equal(percentEncodeQueryValue("AZaz09-_.~"), "AZaz09-_.~");
  assert.equal(percentEncodeQueryValue("/Users/me/my report.pdf"), "%2FUsers%2Fme%2Fmy%20report.pdf");
  assert.equal(percentEncodeQueryValue("开发规范 100%"), "%E5%BC%80%E5%8F%91%E8%A7%84%E8%8C%83%20100%25");
});

test("buildLokiiSearchUrl matches shared deep_link_sorts wire contract", () => {
  assert.equal(buildLokiiSearchUrl({}), "lokii://search");

  const contract = loadSortContract();
  for (const sort of contract.supported) {
    assert.equal(buildLokiiSearchUrl({ q: "x", sort }), `lokii://search?q=x&sort=${sort}`);
  }
  for (const sort of contract.omitted) {
    assert.equal(buildLokiiSearchUrl({ q: "x", sort }), "lokii://search?q=x");
  }

  assert.equal(
    buildLokiiSearchUrl({
      q: "report 2026",
      select: "/Users/me/report 2026.pdf",
      window: "standard",
      mode: "fuzzy",
      caseSensitivity: "sensitive",
      matchPath: true,
      sort: "size_desc",
    }),
    "lokii://search?q=report%202026&select=%2FUsers%2Fme%2Freport%202026.pdf&window=standard&mode=fuzzy&case=sensitive&match_path=1&sort=size_desc",
  );
});

test("buildQuicklinkDescriptor formats empty and populated searches", () => {
  assert.deepEqual(buildQuicklinkDescriptor({ query: "  ", window: "floating", sort: "path_asc" }), {
    name: "Open Lokii Search",
    link: "lokii://search?window=floating",
  });
  assert.deepEqual(buildQuicklinkDescriptor({ query: "ext:pdf", window: "standard", sort: "size_desc" }), {
    name: "Lokii: ext:pdf",
    link: "lokii://search?q=ext%3Apdf&window=standard&sort=size_desc",
  });
});

test("handoffToLokii handles install checks, URL launch, and open failures", async () => {
  const opened: string[] = [];
  const notInstalledCalls: string[] = [];
  const openFailedErrors: unknown[] = [];

  const envInstalled: HandoffEnvironment = {
    findInstalledApp: async () => ({ name: "Lokii", path: "/Applications/Lokii.app" }),
    openUrl: async (url) => {
      opened.push(url);
    },
    notifyNotInstalled: async (url) => {
      notInstalledCalls.push(url);
    },
    notifyOpenFailed: async (err) => {
      openFailedErrors.push(err);
    },
  };

  const ok = await handoffToLokii({ q: "notes", window: "standard" }, envInstalled, { checkInstalled: true });
  assert.equal(ok, true);
  assert.deepEqual(opened, ["lokii://search?q=notes&window=standard"]);
  assert.equal(notInstalledCalls.length, 0);

  const envMissing: HandoffEnvironment = {
    ...envInstalled,
    findInstalledApp: async () => undefined,
  };
  const missingOk = await handoffToLokii({ q: "notes", window: "standard" }, envMissing, { checkInstalled: true });
  assert.equal(missingOk, false);
  assert.deepEqual(notInstalledCalls, [LOKII_RELEASES_URL]);

  const envFailingOpen: HandoffEnvironment = {
    ...envInstalled,
    openUrl: async () => {
      throw new Error("open failed");
    },
  };
  const failOk = await handoffToLokii({ q: "notes" }, envFailingOpen);
  assert.equal(failOk, false);
  assert.equal(openFailedErrors.length, 1);
});
