import { describe, expect, it } from "vitest";
import {
  ACTIVE_PROFILE_KEY,
  PROFILES_KEY,
  deleteProfile,
  findDuplicateName,
  getActiveProfile,
  getProfileById,
  listProfiles,
  profileToInput,
  saveProfile,
  setActiveProfile,
  validateProfileInput,
} from "../lib/profiles";
import { MemoryStore } from "../lib/storage";

const input = {
  name: "Production",
  url: "mycompany.odoo.com/",
  database: "prod",
  login: "admin",
  apiKey: "secret-key",
};

describe("validateProfileInput", () => {
  it("normalizes the URL and trims required fields", () => {
    const result = validateProfileInput(input);
    expect(result.valid).toBe(true);
    expect(result.normalizedUrl).toBe("https://mycompany.odoo.com");
  });

  it("reports missing fields and invalid URLs", () => {
    const result = validateProfileInput({ name: "", url: "ftp://x", database: "", login: "", apiKey: "" });
    expect(result.valid).toBe(false);
    expect(result.errors.name).toBeDefined();
    expect(result.errors.url).toBeDefined();
    expect(result.errors.database).toBeDefined();
    expect(result.errors.login).toBeDefined();
    expect(result.errors.apiKey).toBeDefined();
  });
});

describe("profile URL security", () => {
  it("rejects remote HTTP profiles and explains how to resolve the issue", () => {
    const result = validateProfileInput({ ...input, url: "http://example.com" });
    expect(result.valid).toBe(false);
    expect(result.errors.url).toContain("HTTPS");
  });

  it("rejects loopback HTTP unless explicitly allowed", () => {
    const rejected = validateProfileInput({ ...input, url: "http://localhost:8069" });
    expect(rejected.valid).toBe(false);
    expect(rejected.errors.url).toContain("Allow HTTP for localhost");

    const allowed = validateProfileInput({ ...input, url: "http://localhost:8069" }, { allowInsecureLoopback: true });
    expect(allowed.valid).toBe(true);
    expect(allowed.normalizedUrl).toBe("http://localhost:8069");
  });

  it("refuses to save insecure profiles and allows explicit loopback development profiles", async () => {
    const store = new MemoryStore();
    await expect(saveProfile(store, { ...input, url: "http://example.com" })).rejects.toThrow(/HTTPS/);
    await expect(saveProfile(store, { ...input, url: "http://localhost:8069" })).rejects.toThrow(
      /Allow HTTP for localhost/,
    );

    const saved = await saveProfile(store, { ...input, url: "http://localhost:8069" }, undefined, {
      allowInsecureLoopback: true,
    });
    expect(saved.url).toBe("http://localhost:8069");
  });

  it("validates existing stored profiles before use", async () => {
    const store = new MemoryStore();
    await store.setItem(
      PROFILES_KEY,
      JSON.stringify([
        {
          id: "legacy",
          name: "Legacy",
          url: "http://legacy.example.com",
          database: "prod",
          login: "admin",
          apiKey: "secret",
          createdAt: "2025-01-01T00:00:00.000Z",
        },
      ]),
    );
    const [legacy] = await listProfiles(store);
    expect(validateProfileInput(profileToInput(legacy)).valid).toBe(false);
  });
});

describe("profile CRUD", () => {
  it("creates a profile, normalizes values and activates it when first", async () => {
    const store = new MemoryStore();
    const saved = await saveProfile(store, input);
    expect(saved.id).toBeTruthy();
    expect(saved.url).toBe("https://mycompany.odoo.com");
    expect(saved.name).toBe("Production");
    expect(await getActiveProfile(store)).toEqual(saved);
    expect(await listProfiles(store)).toHaveLength(1);
  });

  it("updates an existing profile while preserving id and createdAt", async () => {
    const store = new MemoryStore();
    const first = await saveProfile(store, input);
    const second = await saveProfile(store, { ...input, name: "Staging", url: "staging.example.com" });
    const updated = await saveProfile(store, { ...input, name: "Production 2" }, first.id);
    expect(updated.id).toBe(first.id);
    expect(updated.createdAt).toBe(first.createdAt);
    expect(updated.name).toBe("Production 2");
    expect(await listProfiles(store)).toHaveLength(2);
    expect((await getActiveProfile(store))?.id).toBe(first.id);
    expect((await getActiveProfile(store))?.name).toBe("Production 2");
    expect(await getProfileById(store, second.id)).toEqual(second);
  });

  it("rejects duplicate names and invalid input", async () => {
    const store = new MemoryStore();
    await saveProfile(store, input);
    await expect(saveProfile(store, { ...input, name: " production " })).rejects.toThrow("already exists");
    await expect(saveProfile(store, { ...input, name: "Other", url: "" })).rejects.toThrow("Odoo URL is required");
    expect(findDuplicateName(await listProfiles(store), "PRODUCTION")).toBeDefined();
  });

  it("switches the active profile and rejects unknown ids", async () => {
    const store = new MemoryStore();
    const first = await saveProfile(store, input);
    const second = await saveProfile(store, { ...input, name: "Staging" });
    await setActiveProfile(store, second.id);
    expect((await getActiveProfile(store))?.id).toBe(second.id);
    await expect(setActiveProfile(store, "missing")).rejects.toThrow("Profile not found");
    expect(first.id).not.toBe(second.id);
  });

  it("deletes profiles and moves the active pointer", async () => {
    const store = new MemoryStore();
    const first = await saveProfile(store, input);
    const second = await saveProfile(store, { ...input, name: "Staging" });
    await setActiveProfile(store, first.id);
    await deleteProfile(store, first.id);
    expect((await getActiveProfile(store))?.id).toBe(second.id);
    await deleteProfile(store, second.id);
    expect(await listProfiles(store)).toEqual([]);
    expect(await getActiveProfile(store)).toBeNull();
    expect(await store.getItem(ACTIVE_PROFILE_KEY)).toBeUndefined();
  });

  it("falls back to the first profile when the active pointer is stale", async () => {
    const store = new MemoryStore();
    const first = await saveProfile(store, input);
    await store.setItem(ACTIVE_PROFILE_KEY, "stale-id");
    expect((await getActiveProfile(store))?.id).toBe(first.id);
  });

  it("ignores corrupted stored data", async () => {
    const store = new MemoryStore();
    await store.setItem(PROFILES_KEY, "not json");
    expect(await listProfiles(store)).toEqual([]);
    await store.setItem(PROFILES_KEY, JSON.stringify([{ id: "x" }, null, 42]));
    expect(await listProfiles(store)).toEqual([]);
  });

  it("converts a profile back to form input", async () => {
    const store = new MemoryStore();
    const saved = await saveProfile(store, input);
    expect(profileToInput(saved)).toEqual({
      name: saved.name,
      url: saved.url,
      database: saved.database,
      login: saved.login,
      apiKey: saved.apiKey,
    });
  });
});

describe("profile credential URL rejection (SEC-04)", () => {
  it("rejects URLs containing embedded credentials", () => {
    const result = validateProfileInput({ ...input, url: "https://user:pass@example.com/odoo" });
    expect(result.valid).toBe(false);
    expect(result.errors.url).toMatch(/embedded credentials/);
  });

  it("refuses to save profiles with embedded credentials", async () => {
    const store = new MemoryStore();
    await expect(saveProfile(store, { ...input, url: "https://user:pass@example.com" })).rejects.toThrow(
      /embedded credentials/,
    );
  });
});
