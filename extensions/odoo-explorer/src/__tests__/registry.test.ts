import { describe, expect, it } from "vitest";
import { ALL_MODEL_CONFIGS, getModelConfig } from "../models/registry";
import { SALE_ORDER_CONFIG } from "../models/sale-order";

describe("model registry", () => {
  it("has unique models and valid configs", () => {
    const models = ALL_MODEL_CONFIGS.map((config) => config.model);
    expect(new Set(models).size).toBe(models.length);
    expect(models).toContain("sale.order");

    for (const config of ALL_MODEL_CONFIGS) {
      expect(config.filters.length).toBeGreaterThan(0);
      expect(config.filters[0].key).toBe("all");
      expect(config.filters[0].domain).toEqual([]);
      expect(config.searchFields.length).toBeGreaterThan(0);
      expect(config.listFields).toContain(config.titleField);
      expect(config.columns.length).toBeGreaterThan(0);
      expect(config.orderBy).toBeTruthy();
    }
  });

  it("marks company-scoped models for multi-company display and excludes contacts", () => {
    const byModel = new Map(ALL_MODEL_CONFIGS.map((config) => [config.model, config]));
    expect(byModel.get("res.partner")?.companyField).toBeUndefined();
    for (const model of [
      "sale.order",
      "account.move",
      "product.product",
      "purchase.order",
      "crm.lead",
      "project.task",
      "helpdesk.ticket",
    ]) {
      expect(byModel.get(model)?.companyField).toBe("company_id");
    }
  });

  it("finds configs by model name", () => {
    expect(getModelConfig("sale.order")).toBe(SALE_ORDER_CONFIG);
    expect(getModelConfig("missing.model")).toBeUndefined();
  });

  it("keeps row display compact and avoids duplicate identifiers", () => {
    for (const config of ALL_MODEL_CONFIGS) {
      const listFields = new Set(config.listFields);
      expect(listFields.has(config.titleField)).toBe(true);
      for (const field of config.subtitleFields ?? []) {
        expect(listFields.has(field)).toBe(true);
      }
      expect(config.columns.length).toBeLessThanOrEqual(2);
      const shown = new Set([config.titleField, ...(config.subtitleFields ?? [])]);
      for (const column of config.columns) {
        expect(listFields.has(column.field)).toBe(true);
        expect(shown.has(column.field)).toBe(false);
        shown.add(column.field);
      }
    }
  });

  it("keeps sensitive monetary and stock fields out of list rows and list requests", () => {
    const sensitive = new Set([
      "amount_total",
      "amount_residual",
      "list_price",
      "standard_price",
      "qty_available",
      "virtual_available",
      "expected_revenue",
      "currency_id",
      "company_currency",
    ]);
    for (const config of ALL_MODEL_CONFIGS) {
      for (const field of config.listFields) {
        expect(sensitive.has(field)).toBe(false);
      }
      for (const column of config.columns) {
        expect(sensitive.has(column.field)).toBe(false);
      }
    }
  });
});
