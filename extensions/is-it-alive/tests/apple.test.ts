import { afterEach, describe, expect, it, vi } from "vitest";

import { appleAdapter } from "@/adapters/apple";

afterEach(() => {
  vi.unstubAllGlobals();
});

const HOUR = 60 * 60 * 1000;

function event(statusType: string, eventStatus: string, startsIn: number) {
  return {
    messageId: `${statusType}-${eventStatus}`,
    statusType,
    eventStatus,
    message: "Users are experiencing a problem with this service.",
    usersAffected: "Some users are affected",
    epochStartDate: Date.now() + startsIn,
    epochEndDate: eventStatus === "resolved" ? Date.now() - HOUR : null,
  };
}

function stubStatus(body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify(body), {
          headers: { "Content-Type": "text/javascript" },
        }),
    ),
  );
}

const INPUT = {
  url: "https://www.apple.com/support/systemstatus",
  includeHistory: true,
};

describe("appleAdapter", () => {
  it.each([
    ["https://www.apple.com/support/systemstatus/", true],
    ["https://www.apple.com/uk/support/systemstatus/", true],
    ["https://www.apple.com/support", false],
  ])("detects the system status page: %s", async (url, expected) => {
    await expect(appleAdapter.detect?.(url)).resolves.toBe(expected);
  });

  it("reports only events that are active now", async () => {
    stubStatus({
      drpost: false,
      drMessage: null,
      services: [
        {
          serviceName: "App Store",
          events: [event("Outage", "ongoing", -HOUR)],
        },
        {
          serviceName: "iCloud Mail",
          events: [event("Issue", "resolved", -2 * HOUR)],
        },
        {
          serviceName: "Apple Pay",
          events: [event("Maintenance", "upcoming", HOUR)],
        },
      ],
    });

    const snapshot = await appleAdapter.fetchSnapshot(INPUT);

    expect(snapshot.indicator).toBe("critical");
    expect(snapshot.incidents.map(({ name }) => name)).toEqual([
      "App Store: Outage",
    ]);
    expect(
      snapshot.components.map(({ name, status }) => ({ name, status })),
    ).toEqual([
      { name: "App Store", status: "major_outage" },
      { name: "iCloud Mail", status: "operational" },
      { name: "Apple Pay", status: "operational" },
    ]);
  });

  it("reports a global outage message as critical", async () => {
    stubStatus({
      drpost: true,
      drMessage: "Many services are down.",
      services: [],
    });

    const snapshot = await appleAdapter.fetchSnapshot(INPUT);

    expect(snapshot.indicator).toBe("critical");
    expect(snapshot.overallDescription).toBe("Many services are down.");
  });
});
