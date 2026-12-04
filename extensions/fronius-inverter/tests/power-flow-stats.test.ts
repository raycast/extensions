import { describe, expect, it } from "vitest";
import { powerFlowStats } from "../src/power-flow-stats";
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
    expect(powerFlowStats({ ...site, StateOfCharge_Relative: 0 })).toEqual([
      { title: "Solar", value: "0 W" },
      { title: "Grid", value: "−1.2 kW" },
      { title: "Home", value: "500 W" },
      { title: "Battery", value: "0%", fraction: 0 },
    ]);
  });
  it("omits missing or invalid readings without losing grid import", () => {
    expect(powerFlowStats({ ...site, P_PV: null, P_Grid: 12, P_Load: NaN, StateOfCharge_Relative: 101 })).toEqual([
      { title: "Grid", value: "+12 W" },
    ]);
  });
});
