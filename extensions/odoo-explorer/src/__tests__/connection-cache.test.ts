import { beforeEach, describe, expect, it } from "vitest";
import {
  CONNECTION_CACHE_TTL_MS,
  clearConnectionVerificationCache,
  connectionCacheKeys,
  invalidateConnectionVerification,
  isConnectionVerified,
  markConnectionVerified,
} from "../lib/connection-cache";
import { Profile } from "../lib/types";

const profile: Profile = {
  id: "profile-1",
  name: "Test",
  url: "https://example.odoo.com",
  database: "testdb",
  login: "admin",
  apiKey: "secret-key",
  createdAt: "2026-01-01T00:00:00.000Z",
};

beforeEach(() => {
  clearConnectionVerificationCache();
});

describe("connection verification cache (SEC-05)", () => {
  it("caches verification per profile without retaining the raw API key", () => {
    markConnectionVerified(profile, 1_000);
    expect(isConnectionVerified(profile, 1_000)).toBe(true);
    expect(connectionCacheKeys()).toEqual(["profile-1"]);
    expect(JSON.stringify(connectionCacheKeys())).not.toContain("secret-key");
    expect(connectionCacheKeys().join("|")).not.toContain("secret-key");
  });

  it("invalidates when credentials change", () => {
    markConnectionVerified(profile, 1_000);
    expect(isConnectionVerified({ ...profile, apiKey: "new-key" }, 1_000)).toBe(false);
    expect(isConnectionVerified({ ...profile, url: "https://other.odoo.com" }, 1_000)).toBe(false);
    expect(isConnectionVerified({ ...profile, login: "other" }, 1_000)).toBe(false);
  });

  it("expires and prunes entries after the TTL", () => {
    markConnectionVerified(profile, 1_000);
    expect(isConnectionVerified(profile, 1_000 + CONNECTION_CACHE_TTL_MS - 1)).toBe(true);
    expect(isConnectionVerified(profile, 1_000 + CONNECTION_CACHE_TTL_MS)).toBe(false);
    expect(connectionCacheKeys()).toEqual([]);
  });

  it("supports explicit invalidation on edit/delete", () => {
    markConnectionVerified(profile, 1_000);
    invalidateConnectionVerification(profile.id);
    expect(isConnectionVerified(profile, 1_000)).toBe(false);
    expect(connectionCacheKeys()).toEqual([]);
  });
});
