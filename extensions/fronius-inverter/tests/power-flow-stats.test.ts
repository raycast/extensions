import { describe, expect, it } from "vitest";
import { hotWaterStats, powerFlowStats } from "../src/power-flow-stats";
import type { SiteData } from "../src/types";

const site: SiteData = {
  P_PV: 0,
  P_Grid: -1234,
  P_Load: -500,
  P_Akku: null,
  E_Total: null,
  rel_Autonomy: null,
  rel_SelfConsumption: null,
};

describe("power flow card", () => {
  it("keeps night-time zero, grid direction and a zero-percent battery", () => {
    expect(powerFlowStats({ ...site, StateOfCharge_Relative: 0 })).toMatchObject([
      { title: "Solar", value: "0 W" },
      { title: "Exporting", amount: -1234, value: "−1.2 kW" },
      { title: "Home", value: "500 W" },
      { title: "Battery", value: "0%", amount: 0 },
    ]);
  });
  it("omits missing or invalid readings without losing grid import", () => {
    expect(powerFlowStats({ ...site, P_PV: null, P_Grid: 12, P_Load: NaN, StateOfCharge_Relative: 101 })).toMatchObject(
      [{ title: "Importing", amount: 12, value: "+12 W" }],
    );
  });
});

it("keeps each reported inverter battery identifiable when site charge is missing", () => {
  const values = powerFlowStats(site, { "1": { SOC: 0 }, "2": { SOC: 55 }, "3": { SOC: 105 } });
  expect(values.filter((r) => r.group === "battery").map((r) => [r.id, r.amount])).toEqual([
    ["battery/1", 0],
    ["battery/2", 55],
  ]);
});
it("keeps missing Ohmpilot measurements separate from zero heater draw", () => {
  expect(
    hotWaterStats({
      Site: site,
      Smartloads: { Ohmpilots: { "0": { P_AC_Total: 0, Temperature: null }, "1": { Temperature: 29.5 } } },
    }).map((r) => [r.id, r.amount]),
  ).toEqual([
    ["heater/0", 0],
    ["temperature/1", 29.5],
  ]);
});
