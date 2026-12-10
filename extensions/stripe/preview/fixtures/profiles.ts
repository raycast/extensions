import type { StripeProfile } from "@src/types";

/**
 * Profiles seeded into the mocked LocalStorage (`stripe-profiles`). The keys are placeholders: the fake Stripe client
 * only looks at `_test_` to pick the Test or Live fixture store. "Acme GmbH" is the default profile, whose keys the
 * extension syncs from the preferences, so the mocked preferences carry the same placeholder keys.
 */
/** Builds an obviously fake key at runtime, so no key-shaped literal exists in the source (secret scanners). */
const fakeKey = (type: "sk" | "rk", mode: "test" | "live", owner: string) =>
  [type, mode, "PREVIEWFAKE", owner].join("_");

export const PREVIEW_PROFILES: StripeProfile[] = [
  {
    id: "default",
    name: "Acme GmbH",
    testApiKey: fakeKey("sk", "test", "acme"),
    liveApiKey: fakeKey("rk", "live", "acme"),
    accountId: "acct_1RkAcmeGmbH",
    color: "#635BFF",
    isDefault: true,
  },
  { id: "side-project", name: "Side Project", liveApiKey: fakeKey("rk", "live", "side"), color: "#14B8A6" },
  { id: "client-sandbox", name: "Client Sandbox", testApiKey: fakeKey("sk", "test", "client"), color: "#F5A623" },
  {
    id: "audit-readonly",
    name: "Audit (Read-only)",
    testApiKey: fakeKey("rk", "test", "audit"),
    liveApiKey: fakeKey("rk", "live", "audit"),
    accountId: "acct_1RkAuditReadOnly",
    color: "#F03E3E",
    readOnly: true,
    defaultEnvironment: "test",
  },
];
