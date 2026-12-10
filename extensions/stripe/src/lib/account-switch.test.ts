import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  COMMAND_TITLES,
  buildNavigationTitle,
  decodeAccountScope,
  encodeAccountScope,
  environmentsWithKeys,
  formatAccountScope,
  getCommandBaseTitle,
  listAccountScopes,
  NAVIGATION_TITLE_MAX,
  truncateText,
} from "@src/lib/account-switch";
import type { StripeProfile } from "@src/types";

/** Builds fake Stripe-shaped keys at runtime so no key-shaped literal lives in the source. */
const fakeKey = (type: "sk" | "rk", mode: "test" | "live", body: string) => [type, mode, body].join("_");

const profiles: StripeProfile[] = [
  {
    id: "default",
    name: "Acme GmbH",
    testApiKey: fakeKey("sk", "test", "FAKE0acmeacmeacme1234"),
    liveApiKey: fakeKey("rk", "live", "FAKE0acmeacmeacme5678"),
    accountId: "acct_123",
  },
  { id: "side", name: "Side Project", liveApiKey: fakeKey("rk", "live", "FAKE0sidesidesideABCD") },
  { id: "empty", name: "No Keys" },
  { id: "client:sandbox", name: "Client Sandbox", testApiKey: fakeKey("sk", "test", "FAKE0clientclientWXYZ") },
];

describe("encode/decodeAccountScope", () => {
  it("round-trips", () => {
    expect(decodeAccountScope(encodeAccountScope("default", "live"))).toEqual({
      profileId: "default",
      environment: "live",
    });
  });

  it("keeps ids that contain ':' by splitting on the last one", () => {
    expect(decodeAccountScope(encodeAccountScope("a:b:c", "test"))).toEqual({
      profileId: "a:b:c",
      environment: "test",
    });
  });

  it.each([undefined, null, "", "default", ":live", "default:", "default:prod", "default:LIVE"])(
    "rejects %j",
    (value) => {
      expect(decodeAccountScope(value)).toBeNull();
    },
  );
});

describe("environmentsWithKeys", () => {
  it("lists Live before Test and only environments with a key", () => {
    expect(environmentsWithKeys(profiles[0])).toEqual(["live", "test"]);
    expect(environmentsWithKeys(profiles[1])).toEqual(["live"]);
    expect(environmentsWithKeys(profiles[2])).toEqual([]);
    expect(environmentsWithKeys({ testApiKey: "   " })).toEqual([]);
    expect(environmentsWithKeys(null)).toEqual([]);
  });
});

describe("formatAccountScope", () => {
  it("joins name and environment", () => {
    expect(formatAccountScope("Acme", "live")).toBe("Acme · Live");
    expect(formatAccountScope(undefined, "test")).toBe("Test");
  });
});

describe("buildNavigationTitle", () => {
  it("appends account and environment to the base", () => {
    expect(buildNavigationTitle("Charges", "Acme", "live")).toBe("Charges · Acme · Live");
  });

  it("falls back to the scope when there is no base", () => {
    expect(buildNavigationTitle(undefined, "Acme", "test")).toBe("Acme · Test");
    expect(buildNavigationTitle("  ", undefined, "test")).toBe("Test");
  });

  it("strips a legacy account suffix so it appears once", () => {
    expect(buildNavigationTitle("Charges - Acme (Live)", "Acme", "live")).toBe("Charges · Acme · Live");
    expect(buildNavigationTitle("Connected Accounts - A.B (c) (Test)", "A.B (c)", "test")).toBe(
      "Connected Accounts · A.B (c) · Test",
    );
  });

  it("keeps unrelated titles intact", () => {
    expect(buildNavigationTitle("Payment Link - Pro Plan", "Acme", "live")).toBe(
      "Payment Link - Pro Plan · Acme · Live",
    );
  });

  it("shortens long titles but always keeps the account and environment", () => {
    // The context (a customer) wins over the generic first part.
    expect(buildNavigationTitle("Payments · sarah@brightlabs.io", "Acme GmbH", "live")).toBe(
      "sarah@brightlabs.io · Acme GmbH · Live",
    );
    expect(buildNavigationTitle("Payments · a-very-long-customer-name@example.com", "Acme GmbH", "test")).toBe(
      "Payments · Acme GmbH · Test",
    );
    expect(buildNavigationTitle("Create Payment Link - Enterprise Plan", "Acme GmbH", "live")).toBe(
      "Create Payment Link… · Acme GmbH · Live",
    );
    expect(buildNavigationTitle("Charges", "Brightlabs International GmbH", "live")).toBe(
      "Brightlabs International GmbH · Live",
    );
    const long = buildNavigationTitle("Charges", "Brightlabs International Holdings Group GmbH & Co. KG", "live");
    expect(long.length).toBeLessThanOrEqual(NAVIGATION_TITLE_MAX);
    expect(long.endsWith("… · Live")).toBe(true);
  });
});

describe("truncateText", () => {
  it("keeps short text and ends cut text with an ellipsis", () => {
    expect(truncateText("Acme", 10)).toBe("Acme");
    expect(truncateText("Acme GmbH Holdings", 10)).toBe("Acme GmbH…");
    expect(truncateText("Acme GmbH Holdings", 10)).toHaveLength(10);
  });
});

describe("COMMAND_TITLES", () => {
  it("matches the commands declared in package.json", () => {
    const manifest = JSON.parse(readFileSync(resolve(__dirname, "../../package.json"), "utf8")) as {
      commands: { name: string; title: string }[];
    };
    const fromManifest = Object.fromEntries(manifest.commands.map((command) => [command.name, command.title]));
    expect(COMMAND_TITLES).toEqual(fromManifest);
  });

  it("drops a leading 'View ' for the navigation title", () => {
    expect(getCommandBaseTitle("charges")).toBe("Charges");
    expect(getCommandBaseTitle("manage-customers")).toBe("Manage Customers & Subscriptions");
    expect(getCommandBaseTitle("unknown")).toBeUndefined();
    expect(getCommandBaseTitle(undefined)).toBeUndefined();
  });
});

describe("listAccountScopes", () => {
  const entries = listAccountScopes(profiles, "default", "test");

  it("lists every profile × environment with a key", () => {
    expect(entries.map((entry) => entry.value)).toEqual([
      "default:live",
      "default:test",
      "side:live",
      "client:sandbox:test",
    ]);
  });

  it("marks only the active one", () => {
    expect(entries.filter((entry) => entry.isActive).map((entry) => entry.value)).toEqual(["default:test"]);
  });

  it("shows masked keys only", () => {
    const acmeLive = entries[0];
    expect(acmeLive.subtitle).toBe(`acct_123 · ${["rk", "live", ""].join("_")}…5678`);
    for (const entry of entries) {
      expect(entry.subtitle).not.toContain("FAKE0");
    }
  });

  it("adds name and environment keywords", () => {
    expect(entries[2].keywords).toEqual(expect.arrayContaining(["Live", "live", "Side", "Project"]));
  });
});
