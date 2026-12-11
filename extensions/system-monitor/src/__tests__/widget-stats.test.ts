import { expect, test } from "vitest";
import { cpuTimeShare, cpuUsage, roundToStep, sumCpuTimes } from "../lib/widget-stats";

test("cpu usage is the busy share of time between two samples", () => {
  const before = sumCpuTimes([{ times: { user: 100, nice: 0, sys: 50, idle: 850, irq: 0 } }]);
  const after = sumCpuTimes([{ times: { user: 130, nice: 0, sys: 70, idle: 900, irq: 0 } }]);
  expect(cpuUsage(before, after)).toBeCloseTo(0.5);
  expect(cpuUsage(after, after)).toBe(0);
  expect(cpuTimeShare(before, after, "user")).toBeCloseTo(0.3);
  expect(cpuTimeShare(before, after, "sys")).toBeCloseTo(0.2);
});

test("readings that display the same round to the same value", () => {
  expect(roundToStep(0.2312, 0.01)).toBe(roundToStep(0.2349, 0.01));
  expect(roundToStep(0.2312, 0.01)).not.toBe(roundToStep(0.2351, 0.01));
});
