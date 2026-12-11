import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatBytes, formatDuration, formatLatency, formatSpeed, speedQuantity } from "../src/lib/format";

describe("formatSpeed", () => {
  it("shows two decimals below 100 of a unit", () => {
    assert.equal(formatSpeed(9.87e6), "9.87 Mbps");
    assert.equal(formatSpeed(97.66e6), "97.66 Mbps");
    assert.equal(formatSpeed(12.345e3), "12.35 Kbps");
  });

  it("drops decimals from 100 Mbps", () => {
    assert.equal(formatSpeed(131.6e6), "132 Mbps");
  });

  it("switches to Gbps from 1000 Mbps", () => {
    assert.deepEqual(speedQuantity(1.2345e9), { value: "1.23", unit: "Gbps" });
  });

  it("is undefined without a value", () => {
    assert.equal(formatSpeed(undefined), undefined);
  });
});

describe("formatLatency", () => {
  it("shows one decimal below 100 ms", () => {
    assert.equal(formatLatency(4.94), "4.9 ms");
    assert.equal(formatLatency(0), "0.0 ms");
  });

  it("drops decimals from 100 ms", () => {
    assert.equal(formatLatency(237.4), "237 ms");
  });
});

describe("formatBytes", () => {
  it("picks the largest unit that fits", () => {
    assert.equal(formatBytes(1e5), "100 kB");
    assert.equal(formatBytes(25e6), "25 MB");
    assert.equal(formatBytes(50e9), "50 GB");
  });
});

describe("formatDuration", () => {
  it("shows seconds with one decimal", () => {
    assert.equal(formatDuration(33_240), "33.2 s");
  });
});
