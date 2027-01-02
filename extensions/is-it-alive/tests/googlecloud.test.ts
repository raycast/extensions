import { afterEach, describe, expect, it, vi } from "vitest";

import { googleCloudAdapter } from "@/adapters/googlecloud";

afterEach(() => {
  vi.unstubAllGlobals();
});

const PRODUCTS = [
  { id: "p1", title: "Gmail" },
  { id: "p2", title: "Calendar" },
];

function stubDashboard(baseUrl: string, statusImpact: string) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: Parameters<typeof fetch>[0]) => {
      switch (String(input)) {
        case `${baseUrl}/products.json`:
          return Response.json({ products: PRODUCTS });
        case `${baseUrl}/incidents.json`:
          return Response.json([
            {
              id: "i1",
              begin: new Date().toISOString(),
              external_desc: "Something happened",
              status_impact: statusImpact,
              affected_products: [PRODUCTS[0]],
            },
          ]);
        default:
          return new Response("missing", { status: 404 });
      }
    }),
  );
}

describe("googleCloudAdapter", () => {
  it.each([
    ["https://status.cloud.google.com/products/vertex-ai", true],
    ["https://www.google.com/appsstatus/dashboard/", true],
    ["https://status.search.google.com", true],
    ["https://www.google.com/search", false],
  ])("detects Google dashboards: %s", async (url, expected) => {
    await expect(googleCloudAdapter.detect?.(url)).resolves.toBe(expected);
  });

  it("lists every Workspace product, not only the affected ones", async () => {
    const url = "https://www.google.com/appsstatus/dashboard";
    stubDashboard(url, "SERVICE_OUTAGE");

    const snapshot = await googleCloudAdapter.fetchSnapshot({
      url,
      includeHistory: true,
    });

    expect(snapshot.pageName).toBe("Google Workspace");
    expect(snapshot.indicator).toBe("critical");
    expect(
      snapshot.components.map(({ name, status }) => ({ name, status })),
    ).toEqual([
      { name: "Gmail", status: "major_outage" },
      { name: "Calendar", status: "operational" },
    ]);
  });

  it("does not report a Google Search ranking update as an incident", async () => {
    const url = "https://status.search.google.com";
    stubDashboard(url, "SERVICE_INFORMATION");

    const snapshot = await googleCloudAdapter.fetchSnapshot({
      url,
      includeHistory: true,
    });

    expect(snapshot.indicator).toBe("none");
    expect(snapshot.incidents).toEqual([]);
    expect(
      snapshot.components.every(({ status }) => status === "operational"),
    ).toBe(true);
  });
});
