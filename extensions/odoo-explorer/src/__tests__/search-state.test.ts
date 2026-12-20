import { describe, expect, it } from "vitest";
import { isPrimaryResultsLoading, shouldShowNoResultsEmptyView } from "../lib/search-state";

describe("search loading state (PERF-01)", () => {
  it("does not block primary results on menu loading", () => {
    expect(isPrimaryResultsLoading({ configsLoaded: true, resultsLoading: false })).toBe(false);
    expect(isPrimaryResultsLoading({ configsLoaded: true, resultsLoading: true })).toBe(true);
    expect(isPrimaryResultsLoading({ configsLoaded: false, resultsLoading: false })).toBe(true);
  });

  it("waits for menus before declaring no results, without blocking record results", () => {
    expect(
      shouldShowNoResultsEmptyView({ queryReady: true, primaryLoading: false, menusLoading: true, totalMatches: 0 }),
    ).toBe(false);
    expect(
      shouldShowNoResultsEmptyView({ queryReady: true, primaryLoading: false, menusLoading: false, totalMatches: 0 }),
    ).toBe(true);
    expect(
      shouldShowNoResultsEmptyView({ queryReady: true, primaryLoading: false, menusLoading: false, totalMatches: 1 }),
    ).toBe(false);
    expect(
      shouldShowNoResultsEmptyView({ queryReady: false, primaryLoading: false, menusLoading: false, totalMatches: 0 }),
    ).toBe(false);
    expect(
      shouldShowNoResultsEmptyView({ queryReady: true, primaryLoading: true, menusLoading: false, totalMatches: 0 }),
    ).toBe(false);
  });
});

import { ALL_MODEL_CONFIGS } from "../models/registry";
import { getInitialListingModels } from "../lib/search-state";

describe("Search Odoo initial listing models", () => {
  it("excludes CRM Leads, Project Tasks and Helpdesk Tickets from the initial shortcut list", () => {
    expect(getInitialListingModels(ALL_MODEL_CONFIGS).map((config) => config.model)).toEqual([
      "sale.order",
      "account.move",
      "res.partner",
      "product.product",
      "purchase.order",
    ]);
  });

  it("keeps the excluded models available in the registry and direct commands", () => {
    const models = ALL_MODEL_CONFIGS.map((config) => config.model);
    expect(models).toEqual(expect.arrayContaining(["crm.lead", "project.task", "helpdesk.ticket"]));
  });
});
