import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { duplicateEnvs, expiryState, filterAndRank, KeyMeta, normalizeKeys, parseQuery, subtitleFor } from "./search";

const NOW = Date.parse("2026-12-01T00:00:00Z");
const day = (n: number) => new Date(NOW + n * 86_400_000).toISOString();

const keys: KeyMeta[] = normalizeKeys([
  { id: "neon-api", provider: "neon", label: "Neon API", purpose: "branches", env: "NEON_API_KEY", last4: "aaaa" },
  { id: "db-peregrine", provider: "neon", label: "DB", purpose: "peregrine prod", env: "DATABASE_URL", last4: "bbbb" },
  { id: "db-outbox", provider: "neon", label: "DB", purpose: "outbox", env: "DATABASE_URL", last4: "cccc" },
  { id: "cf-token", provider: "cloudflare", label: "CF", env: "CLOUDFLARE_API_TOKEN", expires_at: day(10) },
  { id: "cf-r2", provider: "cloudflare", label: null, env: "CLOUDFLARE_R2_KEY", expires_at: day(-3) },
  { id: "neonish", provider: "other", label: "mentions neon_api_key_extra", env: "NEON_API_KEY_EXTRA" },
  { id: "sonar-1", provider: "sonar", env: null, expires_at: day(100) },
  { provider: "nope" }, // no id: dropped
  "garbage",
]);

const ids = (list: KeyMeta[]) => list.map((k) => k.id);

describe("normalizeKeys", () => {
  it("drops entries without an id and fills defaults", () => {
    assert.equal(keys.length, 7);
    const sonar = keys.find((k) => k.id === "sonar-1")!;
    assert.deepEqual(sonar.scopes, []);
    assert.equal(sonar.label, null);
    assert.equal(sonar.last4, "");
  });
  it("rejects non-arrays", () => {
    assert.throws(() => normalizeKeys({}));
  });
});

describe("parseQuery", () => {
  it("parses tokens and free text", () => {
    assert.deepEqual(parseQuery("  env:Database p:Neon provider:x exp:30 Foo bar "), {
      env: ["database"],
      provider: ["neon", "x"],
      expDays: 30,
      terms: ["foo", "bar"],
    });
  });
  it("ignores empty tokens and treats bad exp as text", () => {
    assert.deepEqual(parseQuery("env: exp:soon"), { env: [], provider: [], expDays: null, terms: ["exp:soon"] });
  });
});

describe("filterAndRank", () => {
  it("returns everything sorted by id for an empty query", () => {
    assert.deepEqual(ids(filterAndRank(keys, "", NOW)), [...ids(keys)].sort());
  });
  it("ranks exact env, then env prefix, then the rest", () => {
    assert.deepEqual(ids(filterAndRank(keys, "neon_api_key", NOW)), ["neon-api", "neonish"]);
  });
  it("ranks prefix matches above plain substring matches", () => {
    // "neon" is an env prefix of neon-api / neonish; db-* match only via provider.
    assert.deepEqual(ids(filterAndRank(keys, "neon", NOW)), ["neon-api", "neonish", "db-outbox", "db-peregrine"]);
  });
  it("requires every free-text word", () => {
    assert.deepEqual(ids(filterAndRank(keys, "db outbox", NOW)), ["db-outbox"]);
  });
  it("filters by env substring", () => {
    assert.deepEqual(ids(filterAndRank(keys, "env:database_url", NOW)), ["db-outbox", "db-peregrine"]);
  });
  it("filters by provider with p: and provider:", () => {
    assert.deepEqual(ids(filterAndRank(keys, "p:cloud", NOW)), ["cf-r2", "cf-token"]);
    assert.deepEqual(ids(filterAndRank(keys, "provider:sonar", NOW)), ["sonar-1"]);
  });
  it("exp: includes already expired keys and excludes keys without expiry", () => {
    assert.deepEqual(ids(filterAndRank(keys, "exp:14", NOW)), ["cf-r2", "cf-token"]);
    assert.deepEqual(ids(filterAndRank(keys, "exp:0", NOW)), ["cf-r2"]);
  });
});

describe("subtitles and expiry", () => {
  it("falls back to purpose when env is shared", () => {
    const dupes = duplicateEnvs(keys);
    assert.deepEqual([...dupes], ["database_url"]);
    const peregrine = keys.find((k) => k.id === "db-peregrine")!;
    assert.equal(subtitleFor(peregrine, dupes), "peregrine prod");
    const neon = keys.find((k) => k.id === "neon-api")!;
    assert.equal(subtitleFor(neon, dupes), "Neon API");
  });
  it("classifies expiry", () => {
    const kind = (id: string) =>
      expiryState(
        keys.find((k) => k.id === id)!,
        NOW,
      ).kind;
    assert.equal(kind("cf-r2"), "expired");
    assert.equal(kind("cf-token"), "soon");
    assert.equal(kind("sonar-1"), "ok");
    assert.equal(kind("neon-api"), "none");
  });
});
