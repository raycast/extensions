import assert from "node:assert/strict";
import test from "node:test";

import { fetchKimiUsage } from "./fetcher.ts";

const limits = [
  {
    window: { duration: 300, timeUnit: "TIME_UNIT_MINUTE" },
    detail: { limit: "100", used: "37", remaining: "63", resetTime: "2026-12-22T23:11:13.987143Z" },
  },
];

async function fetchWith(body: unknown) {
  const originalFetch = globalThis.fetch;
  const proxyKeys = ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"];
  const originalProxies = proxyKeys.map((key) => [key, process.env[key]] as const);
  proxyKeys.forEach((key) => delete process.env[key]);
  globalThis.fetch = async () => new Response(JSON.stringify(body));
  try {
    return await fetchKimiUsage("sk-kimi-test");
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of originalProxies) {
      if (value !== undefined) process.env[key] = value;
    }
  }
}

test("fetchKimiUsage reads the monthly quota from the usages ratio", async () => {
  const { usage, error } = await fetchWith({
    limits,
    usages: { limit_month_total: { used_ratio: 0.1993, reset_time: "2027-01-10T11:13:02Z" } },
  });

  assert.equal(error, null);
  assert.equal(usage?.limit, 100);
  assert.equal(usage?.used, 20);
  assert.equal(usage?.remaining, 80);
  assert.equal(usage?.resetTime, "2027-01-10T11:13:02Z");
  assert.equal(usage?.rateLimit?.windowMinutes, 300);
  assert.equal(usage?.rateLimit?.remaining, 63);
});

test("fetchKimiUsage still reads the legacy usage object", async () => {
  const { usage, error } = await fetchWith({
    usage: { limit: "2048", used: "214", remaining: "1834", resetTime: "2027-01-10T11:13:02Z" },
    limits,
  });

  assert.equal(error, null);
  assert.equal(usage?.limit, 2048);
  assert.equal(usage?.remaining, 1834);
});

test("fetchKimiUsage reports a parse error when no quota is present", async () => {
  const { usage, error } = await fetchWith({ limits });

  assert.equal(usage, null);
  assert.equal(error?.type, "parse_error");
});
