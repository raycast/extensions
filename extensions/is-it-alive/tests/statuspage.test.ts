import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchStatus } from "@/adapters";
import { statuspageAdapter } from "@/adapters/statuspage";
import { resolveUptimePercent } from "@/lib/uptime-chart";

afterEach(() => {
  vi.unstubAllGlobals();
});

const ORIGIN = "https://status.example.com";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function summary(componentIds: string[]) {
  return {
    page: { name: "Example", url: ORIGIN },
    status: { indicator: "none", description: "All Systems Operational" },
    components: [
      { id: "group-1", name: "Group", status: "operational", group: true },
      ...componentIds.map((id) => ({ id, name: id, status: "operational" })),
    ],
    incidents: [],
  };
}

function stubStatuspage(
  componentIds: string[],
  showcase: (ids: string[]) => Response,
) {
  const fetchMock = vi.fn(async (input: Parameters<typeof fetch>[0]) => {
    const url = new URL(String(input));
    switch (url.pathname) {
      case "/api/v2/summary.json":
        return jsonResponse(summary(componentIds));
      case "/api/v2/incidents.json":
        return jsonResponse({ incidents: [] });
      case "/uptime_showcase":
        return showcase(url.searchParams.get("components")?.split(",") ?? []);
      default:
        return new Response("missing", { status: 404 });
    }
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("statuspageAdapter", () => {
  it("reports the page's own 90-day uptime from the lazy uptime showcase", async () => {
    stubStatuspage(["api"], () =>
      jsonResponse({
        timelines: {
          api: {
            component: { code: "api", name: "api" },
            days: [
              { date: "2026-07-01", outages: { m: 120 } },
              { date: "2026-07-02", outages: { p: 600 } },
              { date: "2026-07-03", outages: { d: 300 } },
              { date: "2026-07-04", outages: {} },
            ],
          },
        },
        values: [{ component: "api", ninety: 99.54, sixty: 99.7, thirty: 1 }],
      }),
    );

    const snapshot = await statuspageAdapter.fetchSnapshot({
      url: ORIGIN,
      includeHistory: true,
    });

    expect(snapshot.components).toEqual([
      {
        id: "api",
        name: "api",
        status: "operational",
        uptimePercent: 99.54,
        historyDays: [
          { date: "2026-07-01", level: "major" },
          { date: "2026-07-02", level: "partial" },
          { date: "2026-07-03", level: "degraded" },
          { date: "2026-07-04", level: "operational" },
        ],
      },
    ]);
    expect(snapshot.uptimePercent).toBe(99.54);
  });

  it("requests the showcase in batches the server accepts", async () => {
    const ids = Array.from({ length: 61 }, (_, i) => `c${i}`);
    const requested: string[][] = [];
    stubStatuspage(ids, (batch) => {
      requested.push(batch);
      return jsonResponse({ timelines: {}, values: [] });
    });

    await statuspageAdapter.fetchSnapshot({
      url: ORIGIN,
      includeHistory: true,
    });

    expect(requested.map((batch) => batch.length)).toEqual([60, 1]);
  });

  it("shows days without incidents as unknown, with no uptime, when the page has no uptime showcase", async () => {
    stubStatuspage(["api"], () => new Response("missing", { status: 404 }));

    const snapshot = await statuspageAdapter.fetchSnapshot({
      url: ORIGIN,
      includeHistory: true,
    });

    const [component] = snapshot.components;
    expect(component.historyDays).toHaveLength(90);
    expect(component.historyDays?.every((d) => d.level === "unknown")).toBe(
      true,
    );
    expect(
      resolveUptimePercent(component.historyDays, component.uptimePercent),
    ).toBeNull();
    expect(snapshot.uptimePercent).toBeUndefined();
  });

  it("builds full history from the status timeline when the page has no uptime showcase", async () => {
    const today = new Date().toLocaleDateString("en-CA");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: Parameters<typeof fetch>[0]) => {
        switch (new URL(String(input)).pathname) {
          case "/api/v2/summary.json":
            return jsonResponse(summary(["api"]));
          case "/api/v3/status-timeline":
            return jsonResponse({
              result: {
                days: [
                  {
                    date: today,
                    incidents: [
                      { id: "i1", impact: "major", component_ids: ["api"] },
                    ],
                  },
                ],
              },
            });
          default:
            return new Response("missing", { status: 404 });
        }
      }),
    );

    const snapshot = await statuspageAdapter.fetchSnapshot({
      url: ORIGIN,
      includeHistory: true,
    });

    const days = snapshot.components[0].historyDays ?? [];
    expect(days).toHaveLength(90);
    expect(days.at(-1)).toEqual({ date: today, level: "partial" });
    expect(days.slice(0, -1).every((d) => d.level === "operational")).toBe(
      true,
    );
  });

  it("summarizes Cloudflare data centers as one row per continent", async () => {
    const component = (
      id: string,
      groupId: string | null,
      status = "operational",
    ) => ({
      id,
      name: id,
      status,
      group_id: groupId,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: Parameters<typeof fetch>[0]) => {
        switch (new URL(String(input)).pathname) {
          case "/api/v2/summary.json":
            return jsonResponse({
              page: {
                name: "Cloudflare",
                url: "https://www.cloudflarestatus.com",
              },
              status: {
                indicator: "minor",
                description: "Minor Service Outage",
              },
              components: [
                {
                  id: "services",
                  name: "Cloudflare Sites and Services",
                  status: "operational",
                  group: true,
                },
                {
                  id: "europe",
                  name: "Europe",
                  status: "operational",
                  group: true,
                },
                {
                  id: "asia",
                  name: "Asia",
                  status: "operational",
                  group: true,
                },
                {
                  id: "oceania",
                  name: "Oceania",
                  status: "operational",
                  group: true,
                },
                component("cdn", "services"),
                component("lisbon", "europe"),
                component("madrid", "europe", "under_maintenance"),
                component("prishtina", "europe", "major_outage"),
                component("tokyo", "asia"),
                component("sydney", "oceania", "under_maintenance"),
              ],
              incidents: [],
            });
          case "/uptime_showcase":
            return jsonResponse({ timelines: {}, values: [] });
          default:
            return jsonResponse({ incidents: [] });
        }
      }),
    );

    const snapshot = await statuspageAdapter.fetchSnapshot({
      url: "https://www.cloudflarestatus.com",
      includeHistory: true,
    });

    expect(
      snapshot.components.map(({ name, group, status, members }) => ({
        name,
        group,
        status,
        members,
      })),
    ).toEqual([
      {
        name: "cdn",
        group: "Cloudflare Sites and Services",
        status: "operational",
        members: undefined,
      },
      {
        name: "Europe",
        group: "Regions",
        // Only one of three is down: maintenance does not count.
        status: "degraded_performance",
        members: [
          { name: "prishtina", status: "major_outage" },
          { name: "madrid", status: "under_maintenance" },
          { name: "lisbon", status: "operational" },
        ],
      },
      {
        name: "Asia",
        group: "Regions",
        status: "operational",
        members: [{ name: "tokyo", status: "operational" }],
      },
      {
        name: "Oceania",
        group: "Regions",
        status: "under_maintenance",
        members: [{ name: "sydney", status: "under_maintenance" }],
      },
    ]);
  });

  it("reads only the summary for the list status", async () => {
    const fetchMock = stubStatuspage(["api"], () =>
      jsonResponse({ timelines: {}, values: [] }),
    );

    const snapshot = await fetchStatus({ url: ORIGIN, provider: "statuspage" });

    expect(snapshot.overallDescription).toBe("All Systems Operational");
    expect(
      fetchMock.mock.calls.map((call) => new URL(String(call[0])).pathname),
    ).toEqual(["/api/v2/summary.json"]);
  });
});
