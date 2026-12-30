import { afterEach, describe, expect, it, vi } from "vitest";

import { playstationAdapter } from "@/adapters/playstation";

afterEach(() => {
  vi.unstubAllGlobals();
});

function status(statusType: string, startDate = "2026-11-19T05:56:50Z") {
  return {
    statusId: `${statusType}-1`,
    statusType,
    startDate,
    modifiedDate: startDate,
    message: { messages: { "en-GB": "The store has problems." } },
  };
}

function country(
  countryCode: string,
  countryName: string,
  storeStatus: unknown[],
  countryStatus: unknown[] = [],
) {
  return {
    countryCode,
    countryName,
    status: countryStatus,
    services: [
      {
        serviceId: "Store",
        serviceName: "PlayStation Store",
        status: storeStatus,
      },
      { serviceId: "Gaming", serviceName: "Gaming And Social", status: [] },
    ],
  };
}

function stubRegions(regions: Record<string, unknown[]>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: Parameters<typeof fetch>[0]) => {
      const region = String(input).match(/region\/(\w+)\.json$/)?.[1] ?? "";
      return regions[region]
        ? Response.json({ countries: regions[region] })
        : new Response("missing", { status: 404 });
    }),
  );
}

function fetchSnapshot(url: string) {
  return playstationAdapter.fetchSnapshot({ url, includeHistory: true });
}

describe("playstationAdapter", () => {
  it("reports the country in the URL, not problems in other countries", async () => {
    stubRegions({
      SCEA: [country("US", "United States", [])],
      // The feed repeats a service problem at the country level.
      SCEE: [
        country("GB", "United Kingdom", [status("Outage")], [status("Outage")]),
      ],
    });

    const us = await fetchSnapshot("https://status.playstation.com/en-US/");
    const gb = await fetchSnapshot("https://status.playstation.com/en-gb/");

    expect(us.pageName).toBe("PlayStation Network (United States)");
    expect(us.indicator).toBe("none");
    expect(us.incidents).toEqual([]);

    expect(gb.pageName).toBe("PlayStation Network (United Kingdom)");
    expect(gb.indicator).toBe("critical");
    expect(gb.incidents).toMatchObject([
      { name: "PlayStation Store: Outage", body: "The store has problems." },
    ]);
    expect(gb.components.map((c) => c.status)).toEqual([
      "major_outage",
      "operational",
    ]);
  });

  it("applies a country-wide problem to all services", async () => {
    stubRegions({
      SCEA: [country("US", "United States", [], [status("Degraded")])],
    });

    const snapshot = await fetchSnapshot("https://status.playstation.com");

    expect(snapshot.components.map((c) => c.status)).toEqual([
      "degraded_performance",
      "degraded_performance",
    ]);
    expect(snapshot.incidents).toHaveLength(1);
  });

  it("does not report maintenance that did not start", async () => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    stubRegions({
      SCEA: [country("US", "United States", [status("Maintenance", tomorrow)])],
    });

    const snapshot = await fetchSnapshot("https://status.playstation.com");

    expect(snapshot.indicator).toBe("none");
    expect(snapshot.incidents).toEqual([]);
  });
});
