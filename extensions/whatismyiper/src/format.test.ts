// Run with `npm test` (Node 22+). Not part of the Raycast bundle.
import assert from "node:assert/strict";
import test from "node:test";
import {
  asLabel,
  countryName,
  flag,
  formatCount,
  formatTtl,
  hostFromInput,
  isHostName,
  isIpAddress,
  listMatch,
  normalizeAsn,
  vpnListMatch,
  place,
} from "./format.ts";

test("a list match never turns 'not checked' into 'no'", () => {
  assert.equal(listMatch(true), "Listed");
  assert.equal(listMatch(false), "Not listed");
  assert.equal(listMatch(null), "Not checked");
  assert.equal(listMatch(undefined), "Not checked");
  // The API never sends false for the VPN list: null is a miss or no data.
  assert.equal(vpnListMatch(true), "Listed");
  assert.equal(vpnListMatch(null), "No match or not checked");
});

test("AS numbers in the forms people type", () => {
  assert.equal(normalizeAsn("13335"), "13335");
  assert.equal(normalizeAsn("AS13335"), "13335");
  assert.equal(normalizeAsn(" as 13335 "), "13335");
  assert.equal(normalizeAsn("4294967296"), null);
  assert.equal(normalizeAsn("cloudflare"), null);
});

test("IP addresses, host names and pasted URLs", () => {
  assert.ok(isIpAddress("1.1.1.1"));
  assert.ok(isIpAddress("2606:4700:4700::1111"));
  assert.ok(!isIpAddress("1.1.1"));
  assert.ok(isHostName("example.com"));
  assert.ok(isHostName("sub.example.co.uk."));
  assert.ok(!isHostName("localhost"));
  assert.ok(!isHostName("bad_name.com"));
  assert.equal(hostFromInput("https://example.com/path?q=1"), "example.com");
  assert.equal(hostFromInput("http://[2606:4700::1111]/"), "2606:4700::1111");
  assert.equal(hostFromInput(" 8.8.8.8 "), "8.8.8.8");
});

test("place and network labels", () => {
  assert.equal(
    place({ city: "Mountain View", region: "California", country: "United States", country_code: "US" }),
    "Mountain View, California, United States",
  );
  // /api/v1/ip from Cloudflare data has a country code but no country name.
  assert.equal(place({ city: null, region: null, country: null, country_code: "DE" }), "Germany");
  assert.equal(
    place({ city: "Singapore", region: "Singapore", country: null, country_code: "SG" }),
    "Singapore, Singapore",
  );
  assert.equal(place(null), null);
  assert.equal(countryName(null), null);
  assert.equal(asLabel(15169, "Google LLC"), "AS15169 Google LLC");
  assert.equal(asLabel(null, null), null);
  assert.equal(flag("us"), "🇺🇸");
  assert.equal(flag(null), "");
});

test("numbers and TTLs", () => {
  assert.equal(formatCount("1525744173457756584004724719616"), "1,525,744,173,457,756,584,004,724,719,616");
  assert.equal(formatCount(null), null);
  assert.equal(formatTtl(30), "30s");
  assert.equal(formatTtl(300), "5m");
  assert.equal(formatTtl(7200), "2h");
  assert.equal(formatTtl(172800), "2d");
});
