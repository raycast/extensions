import { describe, expect, it, vi } from "vitest";
import type { WidgetReading } from "../src/power-flow-stats";
vi.mock("@raycast/api", () => ({
  Cache: class {
    private entries = new Map<string, string>();
    get(key: string) {
      return this.entries.get(key);
    }
    set(key: string, value: string) {
      this.entries.set(key, value);
    }
  },
}));
import { SAMPLE_INTERVAL as interval, updateTrends } from "../src/widget-trends";

const solar = (amount: number): WidgetReading[] => [
  { id: "solar", group: "solar", title: "Solar", value: amount + " W", amount },
];
describe("observed chart history", () => {
  it("uses the last real sample per bin, preserves zero and drops gaps", () => {
    const read = (time: number, n: number) => updateTrends("source", "power", time, solar(n)).solar;
    expect(read(interval, 0)).toEqual([0]);
    expect(read(interval + 1, 2)).toEqual([2]);
    expect(read(2 * interval, 0)).toEqual([2, 0]);
    expect(read(4 * interval, 8)).toEqual([8]);
    expect(updateTrends("other", "power", 5 * interval, solar(3)).solar).toEqual([3]);
  });
  it("breaks an individual series on a missing measurement and bounds its window", () => {
    for (let i = 1; i <= 16; i++) updateTrends("window", "water", i * interval, solar(i));
    expect(updateTrends("window", "water", 17 * interval, solar(17)).solar).toEqual(
      Array.from({ length: 12 }, (_, i) => 6 + i),
    );
    updateTrends("window", "water", 18 * interval, []);
    expect(updateTrends("window", "water", 19 * interval, solar(19)).solar).toEqual([19]);
  });
});
