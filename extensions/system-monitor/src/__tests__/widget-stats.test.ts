import { expect, test } from "vitest";
import { cpuTimeShare, cpuUsage, isCharging, parseBattery, roundToStep, sumCpuTimes } from "../lib/widget-stats";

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

test("battery charge, state and time left are read from pmset output", () => {
  const discharging =
    "Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t62%; discharging; 3:41 remaining present: true\n";
  const pluggedIn =
    "Now drawing from 'AC Power'\n -InternalBattery-0 (id=1)\t80%; AC attached; not charging present: true\n";
  expect(parseBattery(discharging)).toEqual({
    fraction: 0.62,
    status: "discharging",
    timeRemaining: "3:41",
    onAcPower: false,
  });
  expect(parseBattery(pluggedIn)).toEqual({
    fraction: 0.8,
    status: "AC attached",
    timeRemaining: undefined,
    onAcPower: true,
  });
  expect(parseBattery("Now drawing from 'AC Power'\n")).toBeUndefined();

  const charging = parseBattery(
    "Now drawing from 'AC Power'\n -InternalBattery-0 (id=1)\t45%; charging; 1:20 remaining present: true\n",
  );
  expect(charging).toMatchObject({ status: "charging", timeRemaining: "1:20" });
  expect(
    [charging, parseBattery(discharging), parseBattery(pluggedIn)].map((battery) => battery && isCharging(battery)),
  ).toEqual([true, false, false]);
});
