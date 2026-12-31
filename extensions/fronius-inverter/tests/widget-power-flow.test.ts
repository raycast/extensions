import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { fetchPowerFlowRealtimeData } from "../src/api";
import { readWidgetPowerFlow } from "../src/widget-power-flow";

vi.mock("../src/api", () => ({ fetchPowerFlowRealtimeData: vi.fn() }));

it("shares an inverter response across concurrent cards and keeps distinct sources separate", async () => {
  const supportPath = await mkdtemp(join(tmpdir(), "fronius-widgets-"));
  const sample = {
    Head: { Timestamp: new Date().toISOString(), Status: { Code: 0, Reason: "", UserMessage: "" } },
    Body: {
      Data: {
        Site: {
          E_Total: null,
          P_PV: 0,
          P_Load: null,
          P_Grid: null,
          P_Akku: null,
          rel_Autonomy: null,
          rel_SelfConsumption: null,
        },
        Inverters: {},
      },
    },
  };
  vi.mocked(fetchPowerFlowRealtimeData).mockResolvedValue(sample);
  try {
    const results = await Promise.all([
      readWidgetPowerFlow("http://one", supportPath),
      readWidgetPowerFlow("http://one", supportPath),
    ]);
    expect(results).toEqual([sample, sample]);
    expect(fetchPowerFlowRealtimeData).toHaveBeenCalledTimes(1);
    await readWidgetPowerFlow("http://two", supportPath);
    expect(fetchPowerFlowRealtimeData).toHaveBeenCalledTimes(2);
  } finally {
    await rm(supportPath, { recursive: true, force: true });
  }
});
