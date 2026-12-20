import { describe, expect, it } from "vitest";
import { buildRecordDomain, buildSearchDomain, combineDomains, getAvailableFilters, getFilter } from "../lib/domain";
import { CONTACT_CONFIG } from "../models/contact";
import { CRM_LEAD_CONFIG } from "../models/crm-lead";
import { PRODUCT_CONFIG } from "../models/product";
import { PROJECT_TASK_CONFIG } from "../models/project-task";
import { PURCHASE_ORDER_CONFIG } from "../models/purchase-order";
import { SALE_ORDER_CONFIG } from "../models/sale-order";
import { ModelConfig } from "../lib/types";

const config: ModelConfig = {
  model: "sale.order",
  title: "Sale Orders",
  titleField: "name",
  searchFields: ["name", "partner_id"],
  listFields: ["name", "partner_id", "state"],
  orderBy: "date_order desc, id desc",
  filters: [
    { key: "all", title: "All", domain: [] },
    { key: "confirmed", title: "Confirmed", domain: [["state", "=", "sale"]] },
  ],
  columns: [],
};

describe("combineDomains", () => {
  it("returns empty for no or empty domains", () => {
    expect(combineDomains([])).toEqual([]);
    expect(combineDomains([[], []])).toEqual([]);
  });

  it("returns the single non-empty domain unchanged", () => {
    expect(combineDomains([[], [["state", "=", "sale"]]])).toEqual([["state", "=", "sale"]]);
  });

  it("combines two domains with an explicit AND", () => {
    expect(combineDomains([[["state", "=", "sale"]], [["name", "ilike", "abc"]]])).toEqual([
      "&",
      ["state", "=", "sale"],
      ["name", "ilike", "abc"],
    ]);
  });

  it("preserves OR grouping when combining", () => {
    expect(combineDomains([["|", ["name", "ilike", "a"], ["name", "ilike", "b"]], [["state", "=", "sale"]]])).toEqual([
      "&",
      "|",
      ["name", "ilike", "a"],
      ["name", "ilike", "b"],
      ["state", "=", "sale"],
    ]);
  });

  it("uses a prefix chain for three domains", () => {
    expect(combineDomains([[["a", "=", 1]], [["b", "=", 2]], [["c", "=", 3]]])).toEqual([
      "&",
      "&",
      ["a", "=", 1],
      ["b", "=", 2],
      ["c", "=", 3],
    ]);
  });
});

describe("buildSearchDomain", () => {
  it("returns empty for blank queries or no fields", () => {
    expect(buildSearchDomain(["name"], "")).toEqual([]);
    expect(buildSearchDomain(["name"], "   ")).toEqual([]);
    expect(buildSearchDomain([], "abc")).toEqual([]);
  });

  it("builds a single ilike condition", () => {
    expect(buildSearchDomain(["name"], "SO001")).toEqual([["name", "ilike", "SO001"]]);
  });

  it("builds an OR chain across fields", () => {
    expect(buildSearchDomain(["name", "partner_id", "client_order_ref"], "azure")).toEqual([
      "|",
      "|",
      ["name", "ilike", "azure"],
      ["partner_id", "ilike", "azure"],
      ["client_order_ref", "ilike", "azure"],
    ]);
  });
});

describe("buildRecordDomain", () => {
  it("returns the filter domain when the query is empty", () => {
    expect(buildRecordDomain(config, "", "confirmed")).toEqual([["state", "=", "sale"]]);
  });

  it("combines filter and search domains", () => {
    expect(buildRecordDomain(config, "abc", "confirmed")).toEqual([
      "&",
      ["state", "=", "sale"],
      "|",
      ["name", "ilike", "abc"],
      ["partner_id", "ilike", "abc"],
    ]);
  });

  it("returns only the search domain when the filter is empty", () => {
    expect(buildRecordDomain(config, "abc", "all")).toEqual([
      "|",
      ["name", "ilike", "abc"],
      ["partner_id", "ilike", "abc"],
    ]);
  });

  it("falls back to the first filter for unknown keys", () => {
    expect(getFilter(config, "missing").key).toBe("all");
    expect(getFilter(config, undefined).key).toBe("all");
  });
});

describe("metadata-aware filters (COR-01 to COR-04)", () => {
  const selection = (values: string[]) => values.map((value) => [value, value] as [string, string]);

  it("hides Sale Orders Done on Odoo 17+ and keeps it when state supports done", () => {
    const modern = getAvailableFilters(SALE_ORDER_CONFIG, {
      state: { string: "State", type: "selection", selection: selection(["draft", "sent", "sale", "cancel"]) },
      invoice_status: {
        string: "Invoice Status",
        type: "selection",
        selection: selection(["upselling", "invoiced", "to invoice", "no"]),
      },
    });
    expect(modern.map((filter) => filter.key)).not.toContain("done");
    expect(modern.map((filter) => filter.key)).toContain("quotations");

    const legacy = getAvailableFilters(SALE_ORDER_CONFIG, {
      state: { string: "State", type: "selection", selection: selection(["draft", "sent", "sale", "done", "cancel"]) },
      invoice_status: { string: "Invoice Status", type: "selection", selection: selection(["to invoice"]) },
    });
    expect(legacy.map((filter) => filter.key)).toContain("done");
  });

  it("hides Purchase Orders Done on Odoo 19 and keeps it when state supports done", () => {
    const odoo19 = getAvailableFilters(PURCHASE_ORDER_CONFIG, {
      state: {
        string: "Status",
        type: "selection",
        selection: selection(["draft", "sent", "to approve", "purchase", "cancel"]),
      },
      invoice_status: { string: "Billing Status", type: "selection", selection: selection(["to invoice"]) },
    });
    expect(odoo19.map((filter) => filter.key)).not.toContain("done");

    const odoo17 = getAvailableFilters(PURCHASE_ORDER_CONFIG, {
      state: {
        string: "Status",
        type: "selection",
        selection: selection(["draft", "sent", "to approve", "purchase", "done", "cancel"]),
      },
      invoice_status: { string: "Billing Status", type: "selection", selection: selection(["to invoice"]) },
    });
    expect(odoo17.map((filter) => filter.key)).toContain("done");
  });

  it("hides Project Task state filters when state is unavailable (Odoo 14-16)", () => {
    const available = getAvailableFilters(PROJECT_TASK_CONFIG, {
      name: { string: "Name", type: "char" },
      project_id: { string: "Project", type: "many2one" },
    });
    expect(available.map((filter) => filter.key)).toEqual(["all"]);
  });

  it("hides Contacts Customers/Vendors without Accounting fields", () => {
    const available = getAvailableFilters(CONTACT_CONFIG, {
      name: { string: "Name", type: "char" },
      email: { string: "Email", type: "char" },
      phone: { string: "Phone", type: "char" },
      is_company: { string: "Company", type: "boolean" },
    });
    expect(available.map((filter) => filter.key)).not.toContain("customers");
    expect(available.map((filter) => filter.key)).not.toContain("vendors");
    expect(available.map((filter) => filter.key)).toContain("companies");
    expect(available.map((filter) => filter.key)).toContain("contacts");
  });

  it("keeps Product Goods filter when type selection uses consu instead of product", () => {
    const available = getAvailableFilters(PRODUCT_CONFIG, {
      type: { string: "Type", type: "selection", selection: selection(["consu", "service", "combo"]) },
    });
    expect(available.map((filter) => filter.key)).toContain("goods");
    expect(available.map((filter) => filter.key)).toContain("services");
  });

  it("supports dotted filter fields when the base field exists", () => {
    const withStage = getAvailableFilters(CRM_LEAD_CONFIG, {
      type: { string: "Type", type: "selection", selection: selection(["lead", "opportunity"]) },
      stage_id: { string: "Stage", type: "many2one" },
      active: { string: "Active", type: "boolean" },
    });
    expect(withStage.map((filter) => filter.key)).toContain("won");

    const withoutStage = getAvailableFilters(CRM_LEAD_CONFIG, {
      type: { string: "Type", type: "selection", selection: selection(["lead", "opportunity"]) },
      active: { string: "Active", type: "boolean" },
    });
    expect(withoutStage.map((filter) => filter.key)).not.toContain("won");
  });

  it("falls back to All when metadata is unavailable or no filter is supported", () => {
    expect(getAvailableFilters(SALE_ORDER_CONFIG).map((filter) => filter.key)).toContain("done");
    const onlyAll = getAvailableFilters(SALE_ORDER_CONFIG, { unrelated: { string: "X", type: "char" } });
    expect(onlyAll.map((filter) => filter.key)).toEqual(["all"]);
  });
});
