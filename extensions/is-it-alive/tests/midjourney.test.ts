import { afterEach, describe, expect, it, vi } from "vitest";

import { midjourneyAdapter } from "@/adapters/midjourney";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("midjourneyAdapter", () => {
  it("reports each headline with a problem as an incident", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          overall_status: "error",
          headlines: [
            {
              label: "Image Generation",
              message: "You **cannot** create images right now.",
              status: "error",
            },
            {
              label: "Website",
              message: "The Website **is running**",
              status: "success",
            },
          ],
          fetched: "2026-12-30T01:33:03Z",
        }),
      ),
    );

    const snapshot = await midjourneyAdapter.fetchSnapshot({
      url: "https://status.midjourney.com",
      includeHistory: true,
    });

    expect(snapshot.indicator).toBe("critical");
    expect(snapshot.incidents.map(({ name }) => name)).toEqual([
      "You cannot create images right now.",
    ]);
    expect(
      snapshot.components.map(({ name, status }) => ({ name, status })),
    ).toEqual([
      { name: "Image Generation", status: "major_outage" },
      { name: "Website", status: "operational" },
    ]);
  });
});
