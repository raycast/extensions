import { describe, expect, it } from "vitest";
import {
  DEFAULT_ENABLED_MODELS,
  DEFAULT_MODEL_ORDER,
  MODEL_SETTINGS_KEY,
  defaultModelSettings,
  loadModelSettings,
  moveModel,
  resolveEnabledModels,
  sanitizeModelSettings,
  saveModelSettings,
  setLastUsedModel,
  toggleModel,
} from "../lib/model-settings";
import { MemoryStore } from "../lib/storage";
import { ALL_MODEL_CONFIGS } from "../models/registry";

describe("model settings defaults", () => {
  it("enables the five most important models in priority order", () => {
    expect(DEFAULT_ENABLED_MODELS).toEqual([
      "sale.order",
      "account.move",
      "res.partner",
      "product.product",
      "purchase.order",
    ]);
    expect(defaultModelSettings()).toEqual({ enabled: DEFAULT_ENABLED_MODELS });
  });

  it("covers every registered model in the default order", () => {
    expect(DEFAULT_MODEL_ORDER).toEqual(ALL_MODEL_CONFIGS.map((config) => config.model));
    expect(new Set(DEFAULT_MODEL_ORDER).size).toBe(DEFAULT_MODEL_ORDER.length);
    for (const model of DEFAULT_ENABLED_MODELS) {
      expect(DEFAULT_MODEL_ORDER).toContain(model);
    }
  });

  it("resolves enabled configs in the configured order", () => {
    const settings = { enabled: ["product.product", "sale.order", "helpdesk.ticket"] };
    expect(resolveEnabledModels(settings).map((config) => config.model)).toEqual([
      "product.product",
      "sale.order",
      "helpdesk.ticket",
    ]);
  });

  it("falls back to the default models when none resolve", () => {
    const resolved = resolveEnabledModels({ enabled: ["unknown.model"] });
    expect(resolved.map((config) => config.model)).toEqual(DEFAULT_ENABLED_MODELS);
  });
});

describe("sanitizeModelSettings", () => {
  it("drops unknown and duplicate models and keeps order", () => {
    const result = sanitizeModelSettings({
      enabled: ["sale.order", "unknown.model", "sale.order", "crm.lead"],
      lastUsedModel: "crm.lead",
    });
    expect(result).toEqual({ enabled: ["sale.order", "crm.lead"], lastUsedModel: "crm.lead" });
  });

  it("falls back to defaults for empty or invalid input", () => {
    expect(sanitizeModelSettings(null)).toEqual(defaultModelSettings());
    expect(sanitizeModelSettings({ enabled: [] })).toEqual(defaultModelSettings());
    expect(sanitizeModelSettings({ enabled: ["unknown"] })).toEqual(defaultModelSettings());
    expect(sanitizeModelSettings({ enabled: ["sale.order"], lastUsedModel: "nope" })).toEqual({
      enabled: ["sale.order"],
    });
  });
});

describe("model settings persistence", () => {
  it("round-trips settings and sanitizes on save", async () => {
    const store = new MemoryStore();
    const saved = await saveModelSettings(store, {
      enabled: ["sale.order", "crm.lead", "sale.order", "bogus"],
      lastUsedModel: "crm.lead",
    });
    expect(saved).toEqual({ enabled: ["sale.order", "crm.lead"], lastUsedModel: "crm.lead" });
    expect(await loadModelSettings(store)).toEqual(saved);
  });

  it("returns defaults when nothing is stored or data is corrupted", async () => {
    const store = new MemoryStore();
    expect(await loadModelSettings(store)).toEqual(defaultModelSettings());
    await store.setItem(MODEL_SETTINGS_KEY, "not json");
    expect(await loadModelSettings(store)).toEqual(defaultModelSettings());
  });
});

describe("toggleModel and moveModel", () => {
  it("disables an enabled model and appends a newly enabled one", () => {
    const settings = defaultModelSettings();
    const disabled = toggleModel(settings, "res.partner");
    expect(disabled.enabled).not.toContain("res.partner");
    expect(disabled.enabled).toHaveLength(4);
    const enabledAgain = toggleModel(disabled, "res.partner");
    expect(enabledAgain.enabled[enabledAgain.enabled.length - 1]).toBe("res.partner");
  });

  it("refuses to disable the last enabled model and rejects unknown models", () => {
    const onlyOne = { enabled: ["sale.order"] };
    expect(() => toggleModel(onlyOne, "sale.order")).toThrow("At least one model must stay enabled");
    expect(() => toggleModel(onlyOne, "unknown.model")).toThrow("Unknown model");
  });

  it("reorders enabled models and ignores boundary moves", () => {
    const settings = defaultModelSettings();
    const moved = moveModel(settings, "sale.order", "down");
    expect(moved.enabled.slice(0, 2)).toEqual(["account.move", "sale.order"]);
    expect(moveModel(settings, "sale.order", "up")).toBe(settings);
    expect(moveModel(settings, "purchase.order", "down")).toBe(settings);
    expect(moveModel(settings, "crm.lead", "up")).toBe(settings);
  });
});

describe("setLastUsedModel", () => {
  it("records known models and ignores unknown ones", () => {
    const settings = defaultModelSettings();
    expect(setLastUsedModel(settings, "crm.lead").lastUsedModel).toBe("crm.lead");
    expect(setLastUsedModel(settings, "nope")).toBe(settings);
  });
});
