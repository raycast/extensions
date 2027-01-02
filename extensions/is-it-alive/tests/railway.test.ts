import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchSnapshot } from "@/adapters";
import { railwayAdapter } from "@/adapters/railway";

afterEach(() => {
  vi.unstubAllGlobals();
});

function component(id: string, name: string, status: string) {
  return {
    id,
    name,
    uptimePercentage: "100.00%",
    months: [
      {
        days: [{ date: "2026-10-21", status, incidents: [] }],
      },
    ],
  };
}

const STATUS = {
  entries: [
    {
      type: "group",
      data: {
        id: "group-railway",
        name: "Railway",
        components: [
          component("dashboard", "Dashboard", "operational"),
          component("api", "API", "partial"),
        ],
      },
    },
    {
      type: "group",
      data: {
        id: "group-us-east",
        name: "US East (Virginia, USA)",
        components: [component("builds-us-east", "Builds", "major")],
      },
    },
    {
      type: "group",
      data: {
        id: "group-eu-west",
        name: "EU West (Amsterdam, Netherlands)",
        components: [component("builds-eu-west", "Builds", "operational")],
      },
    },
    {
      type: "component",
      data: component("payments", "Payments & Billing", "operational"),
    },
  ],
  activeIncidents: [
    {
      id: "incident-1",
      title: "Railway Platform Outage",
      status: "IDENTIFIED",
      createdAt: "2026-10-21T07:24:24.727677+00:00",
      updates: [
        {
          status: "IDENTIFIED",
          message: "Builds are down.",
          createdAt: "2026-10-21T07:24:24.727677+00:00",
        },
      ],
      components: [
        {
          id: "builds-us-east",
          name: "Builds",
          groupName: "US East (Virginia, USA)",
          impact: "MAJOR_OUTAGE",
        },
        {
          id: "api",
          name: "API",
          groupName: "Railway",
          impact: "PARTIAL_OUTAGE",
        },
      ],
    },
  ],
  generatedAt: "2026-10-22T00:00:00Z",
};

describe("railwayAdapter", () => {
  it("reports a major outage incident as critical across grouped components", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(STATUS)),
    );

    const snapshot = await railwayAdapter.fetchSnapshot({
      url: "https://status.railway.com",
      includeHistory: true,
    });

    expect(snapshot.indicator).toBe("critical");
    expect(snapshot.incidents.map((i) => i.impact)).toEqual(["critical"]);
    expect(
      snapshot.components.map(({ group, name, status }) => ({
        group,
        name,
        status,
      })),
    ).toEqual([
      { group: "Railway", name: "Dashboard", status: "operational" },
      { group: "Railway", name: "API", status: "partial_outage" },
      {
        group: "US East (Virginia, USA)",
        name: "Builds",
        status: "major_outage",
      },
      {
        group: "EU West (Amsterdam, Netherlands)",
        name: "Builds",
        status: "operational",
      },
      { group: undefined, name: "Payments & Billing", status: "operational" },
    ]);
    expect(
      snapshot.components.find((c) => c.id === "api")?.historyDays,
    ).toEqual([{ date: "2026-10-21", level: "partial" }]);
  });

  it("hides other regions' components but keeps incidents touching global components", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(STATUS)),
    );

    const snapshot = await fetchSnapshot({
      url: "https://status.railway.com",
      provider: "railway",
      monitoredRegions: ["EU West (Amsterdam, Netherlands)"],
    });

    expect(snapshot.components.map((c) => c.id)).toEqual([
      "dashboard",
      "api",
      "builds-eu-west",
      "payments",
    ]);
    expect(snapshot.incidents.map((i) => i.id)).toEqual(["incident-1"]);
    expect(snapshot.indicator).toBe("critical");
  });

  it("filters by region when each service group lists the regions", async () => {
    const usEast = {
      ...component("compute-us-east", "US East (Virginia, USA)", "major"),
      uptimePercentage: "90.00%",
    };
    const euWest = component(
      "compute-eu-west",
      "EU West (Amsterdam, Netherlands)",
      "operational",
    );
    const [incident] = STATUS.activeIncidents;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          ...STATUS,
          entries: [
            {
              type: "group",
              data: {
                id: "compute",
                name: "Compute",
                components: [usEast, euWest],
              },
            },
          ],
          activeIncidents: [
            {
              ...incident,
              components: [
                {
                  id: usEast.id,
                  name: usEast.name,
                  groupName: "Compute",
                  impact: "MAJOR_OUTAGE",
                },
              ],
            },
          ],
        }),
      ),
    );

    const snapshot = await fetchSnapshot({
      url: "https://status.railway.com",
      provider: "railway",
      monitoredRegions: ["EU West (Amsterdam, Netherlands)"],
    });

    expect(snapshot.components.map((c) => c.id)).toEqual(["compute-eu-west"]);
    expect(snapshot.incidents).toEqual([]);
    expect(snapshot.indicator).toBe("none");
    expect(snapshot.uptimePercent).toBe(100);
  });

  it("hides an incident that only affects unmonitored regions", async () => {
    const [incident] = STATUS.activeIncidents;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          ...STATUS,
          activeIncidents: [
            { ...incident, components: incident.components.slice(0, 1) },
          ],
        }),
      ),
    );

    const snapshot = await fetchSnapshot({
      url: "https://status.railway.com",
      provider: "railway",
      monitoredRegions: ["EU West (Amsterdam, Netherlands)"],
    });

    expect(snapshot.incidents).toEqual([]);
    expect(snapshot.indicator).toBe("none");
  });
});
