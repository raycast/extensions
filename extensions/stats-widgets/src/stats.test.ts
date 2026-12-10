import { expect, test } from "vitest";
import {
  compressedMemoryBytes,
  cpuTimeShare,
  cpuUsage,
  formatGigabytes,
  isCharging,
  parseBattery,
  parseMemoryPressure,
  roundToStep,
  sumCpuTimes,
  usedMemoryBytes,
} from "./stats";

const VM_STAT = `Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                                     4989.
Pages active:                                 232884.
Pages wired down:                             275542.
Pages purgeable:                                  26.
File-backed pages:                            141851.
Anonymous pages:                              323518.
Pages stored in compressor:                  1017025.
Pages occupied by compressor:                 390960.
`;

test("cpu usage is the busy share of time between two samples", () => {
  const before = sumCpuTimes([{ times: { user: 100, nice: 0, sys: 50, idle: 850, irq: 0 } }]);
  const after = sumCpuTimes([{ times: { user: 130, nice: 0, sys: 70, idle: 900, irq: 0 } }]);
  expect(cpuUsage(before, after)).toBeCloseTo(0.5);
  expect(cpuUsage(after, after)).toBe(0);
  expect(cpuTimeShare(before, after, "user")).toBeCloseTo(0.3);
  expect(cpuTimeShare(before, after, "sys")).toBeCloseTo(0.2);
});

test("used memory is app + wired + compressed, like Activity Monitor", () => {
  expect(usedMemoryBytes(VM_STAT)).toBe((323518 - 26 + 275542 + 390960) * 16384);
  expect(formatGigabytes(usedMemoryBytes(VM_STAT))).toBe("15.1");
  expect(compressedMemoryBytes(VM_STAT)).toBe(390960 * 16384);
});

test("unexpected vm_stat output fails loudly", () => {
  expect(() => usedMemoryBytes("nonsense")).toThrow("Anonymous pages");
});

test("readings that display the same round to the same value", () => {
  expect(roundToStep(0.2312, 0.01)).toBe(roundToStep(0.2349, 0.01));
  expect(roundToStep(0.2312, 0.01)).not.toBe(roundToStep(0.2351, 0.01));
});

test("memory pressure and swap are read from sysctl output", () => {
  const sysctl = "2\ntotal = 3072.00M  used = 1873.25M  free = 1198.75M  (encrypted)\n";
  expect(parseMemoryPressure(sysctl)).toEqual({ level: "warning", swapUsedBytes: 1873.25 * 1024 ** 2 });
  expect(() => parseMemoryPressure("nonsense")).toThrow("Unexpected sysctl output");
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
