import { describe, expect, it, vi } from "vitest";
import { MemoryCache } from "../lib/cache";
import { OdooClient } from "../lib/client";
import { isAbortError, OdooError } from "../lib/errors";
import { OdooTransport } from "../lib/transport/types";
import { ModelConfig } from "../lib/types";
import { CONTACT_CONFIG } from "../models/contact";
import { SALE_ORDER_CONFIG } from "../models/sale-order";
import { testProfile } from "./helpers";

function fakeTransport(overrides: Record<string, unknown> = {}): OdooTransport {
  return {
    mode: "json2",
    searchRead: vi.fn(async () => []),
    nameSearch: vi.fn(async () => []),
    fieldsGet: vi.fn(async () => ({})),
    read: vi.fn(async () => []),
    searchCount: vi.fn(async () => 0),
    loadMenus: vi.fn(async () => ({})),
    testConnection: vi.fn(async () => undefined),
    ...overrides,
  } as unknown as OdooTransport;
}

const saleOrderConfig: ModelConfig = {
  model: "sale.order",
  title: "Sale Orders",
  titleField: "name",
  subtitleFields: ["partner_id"],
  searchFields: ["name", "partner_id"],
  listFields: ["name", "state"],
  orderBy: "date_order desc, id desc",
  filters: [
    { key: "all", title: "All", domain: [] },
    { key: "confirmed", title: "Confirmed", domain: [["state", "=", "sale"]] },
  ],
  columns: [{ field: "amount_total", format: "money" }],
};

describe("OdooClient.searchRecords", () => {
  it("composes domain, deduplicated fields, order and limit", async () => {
    const searchRead = vi.fn(async () => [{ id: 1, name: "SO001" }]);
    const transport = fakeTransport({ searchRead });
    const client = new OdooClient({ profile: testProfile, transport });

    const result = await client.searchRecords(saleOrderConfig, "abc", "confirmed", 25);
    expect(result).toEqual([{ id: 1, name: "SO001" }]);
    expect(searchRead).toHaveBeenCalledWith(
      "sale.order",
      ["&", ["state", "=", "sale"], "|", ["name", "ilike", "abc"], ["partner_id", "ilike", "abc"]],
      {
        fields: ["name", "state", "partner_id", "amount_total"],
        limit: 25,
        order: "date_order desc, id desc",
      },
      undefined,
    );
  });

  it("returns the unfiltered recent list for an empty query", async () => {
    const searchRead = vi.fn(async () => []);
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ searchRead }) });
    await client.searchRecords(saleOrderConfig, "", "all", 50);
    expect(searchRead).toHaveBeenCalledWith("sale.order", [], expect.objectContaining({ limit: 50 }), undefined);
  });

  it("drops fields and search fields that are missing from the model metadata", async () => {
    const searchRead = vi.fn(async () => []);
    const fieldsGet = vi.fn(async () => ({
      name: { string: "Name", type: "char" },
      partner_id: { string: "Customer", type: "many2one" },
      state: { string: "Status", type: "selection" },
    }));
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ searchRead, fieldsGet }) });
    await client.searchRecords(saleOrderConfig, "abc", "all", 25);
    expect(searchRead).toHaveBeenCalledWith(
      "sale.order",
      ["|", ["name", "ilike", "abc"], ["partner_id", "ilike", "abc"]],
      {
        fields: ["name", "state", "partner_id"],
        limit: 25,
        order: "date_order desc, id desc",
      },
      undefined,
    );
  });

  it("still searches when field metadata cannot be loaded", async () => {
    const searchRead = vi.fn(async () => []);
    const fieldsGet = vi.fn(async () => {
      throw new OdooError("forbidden", "no access to fields_get");
    });
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ searchRead, fieldsGet }) });
    await client.searchRecords(saleOrderConfig, "", "all", 25);
    expect(searchRead).toHaveBeenCalledWith(
      "sale.order",
      [],
      {
        fields: ["name", "state", "partner_id", "amount_total"],
        limit: 25,
        order: "date_order desc, id desc",
      },
      undefined,
    );
  });
});

describe("OdooClient optional fields", () => {
  const productConfig: ModelConfig = {
    model: "product.product",
    title: "Products",
    titleField: "name",
    searchFields: ["name"],
    listFields: ["name", "qty_available"],
    orderBy: "name asc",
    filters: [{ key: "all", title: "All", domain: [] }],
    columns: [{ field: "qty_available", label: "On Hand" }],
    optionalFields: ["qty_available", "virtual_available"],
  };

  it("retries without optional fields when reading them is forbidden", async () => {
    const searchRead = vi
      .fn()
      .mockRejectedValueOnce(
        new OdooError("forbidden", "You are not allowed to access 'Stock Move' (stock.move) records"),
      )
      .mockResolvedValueOnce([{ id: 1, name: "Desk" }]);
    const fieldsGet = vi.fn(async () => ({
      name: { string: "Name", type: "char" },
      qty_available: { string: "Quantity On Hand", type: "float" },
    }));
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ searchRead, fieldsGet }) });

    const result = await client.searchRecords(productConfig, "", "all", 25);
    expect(result).toEqual([{ id: 1, name: "Desk" }]);
    expect(searchRead).toHaveBeenCalledTimes(2);
    expect(searchRead).toHaveBeenNthCalledWith(
      1,
      "product.product",
      [],
      { fields: ["name", "qty_available"], limit: 25, order: "name asc" },
      undefined,
    );
    expect(searchRead).toHaveBeenNthCalledWith(
      2,
      "product.product",
      [],
      { fields: ["name"], limit: 25, order: "name asc" },
      undefined,
    );

    await client.searchRecords(productConfig, "", "all", 25);
    expect(searchRead).toHaveBeenCalledTimes(3);
    expect(searchRead).toHaveBeenLastCalledWith(
      "product.product",
      [],
      { fields: ["name"], limit: 25, order: "name asc" },
      undefined,
    );
  });

  it("still throws forbidden errors when no optional fields are involved", async () => {
    const searchRead = vi.fn(async () => {
      throw new OdooError("forbidden", "Access denied");
    });
    const fieldsGet = vi.fn(async () => ({ name: { string: "Name", type: "char" } }));
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ searchRead, fieldsGet }) });

    await expect(client.searchRecords(productConfig, "", "all", 25)).rejects.toMatchObject({ kind: "forbidden" });
    expect(searchRead).toHaveBeenCalledTimes(1);
  });

  it("retries record reads without optional fields when they are forbidden", async () => {
    const read = vi
      .fn()
      .mockRejectedValueOnce(
        new OdooError("forbidden", "You are not allowed to access 'Stock Move' (stock.move) records"),
      )
      .mockResolvedValueOnce([{ id: 5, name: "Desk" }]);
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ read }) });

    const record = await client.getRecord("product.product", 5, ["name", "qty_available"], undefined, [
      "qty_available",
    ]);
    expect(record).toEqual({ id: 5, name: "Desk" });
    expect(read).toHaveBeenNthCalledWith(1, "product.product", [5], ["name", "qty_available"], undefined);
    expect(read).toHaveBeenNthCalledWith(2, "product.product", [5], ["name"], undefined);
  });
});

describe("OdooClient multi-company detection", () => {
  const companyConfig: ModelConfig = {
    model: "sale.order",
    title: "Sale Orders",
    titleField: "name",
    searchFields: ["name"],
    listFields: ["name", "state"],
    orderBy: "id desc",
    filters: [{ key: "all", title: "All", domain: [] }],
    columns: [],
    companyField: "company_id",
  };
  const fields = {
    name: { string: "Name", type: "char" },
    state: { string: "Status", type: "selection" },
    company_id: { string: "Company", type: "many2one" },
  };

  it("requests company_id and shows company names when multiple companies are accessible", async () => {
    const searchRead = vi.fn(async (model: string) => {
      if (model === "res.company") {
        return [{ id: 1 }, { id: 2 }];
      }
      return [{ id: 1, name: "SO001", company_id: [2, "Company B"] }];
    });
    const fieldsGet = vi.fn(async () => fields);
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ searchRead, fieldsGet }) });

    await client.searchRecords(companyConfig, "", "all", 25);
    expect(searchRead).toHaveBeenNthCalledWith(1, "res.company", [], { fields: ["id"], limit: 2 }, undefined);
    expect(searchRead).toHaveBeenNthCalledWith(
      2,
      "sale.order",
      [],
      { fields: ["name", "state", "company_id"], limit: 25, order: "id desc" },
      undefined,
    );
  });

  it("does not request company_id for single-company users", async () => {
    const searchRead = vi.fn(async (model: string) => {
      if (model === "res.company") {
        return [{ id: 1 }];
      }
      return [{ id: 1, name: "SO001" }];
    });
    const fieldsGet = vi.fn(async () => fields);
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ searchRead, fieldsGet }) });

    await client.searchRecords(companyConfig, "", "all", 25);
    expect(searchRead).toHaveBeenNthCalledWith(
      2,
      "sale.order",
      [],
      { fields: ["name", "state"], limit: 25, order: "id desc" },
      undefined,
    );
  });

  it("caches multi-company detection per client", async () => {
    const searchRead = vi.fn(async (model: string) => (model === "res.company" ? [{ id: 1 }, { id: 2 }] : []));
    const fieldsGet = vi.fn(async () => fields);
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ searchRead, fieldsGet }) });

    await client.searchRecords(companyConfig, "", "all", 25);
    await client.searchRecords(companyConfig, "", "all", 25);
    const companyCalls = searchRead.mock.calls.filter((call) => call[0] === "res.company");
    expect(companyCalls).toHaveLength(1);
  });

  it("falls back to single-company behavior when company detection fails", async () => {
    const searchRead = vi.fn(async (model: string) => {
      if (model === "res.company") {
        throw new OdooError("forbidden", "Access denied");
      }
      return [{ id: 1, name: "SO001" }];
    });
    const fieldsGet = vi.fn(async () => fields);
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ searchRead, fieldsGet }) });

    const result = await client.searchRecords(companyConfig, "", "all", 25);
    expect(result).toEqual([{ id: 1, name: "SO001" }]);
    expect(searchRead).toHaveBeenLastCalledWith(
      "sale.order",
      [],
      { fields: ["name", "state"], limit: 25, order: "id desc" },
      undefined,
    );
  });
});

describe("OdooClient.fieldsGet", () => {
  it("caches field metadata and avoids repeat calls", async () => {
    const fieldsGet = vi.fn(async () => ({ name: { string: "Name", type: "char" } }));
    const cache = new MemoryCache();
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ fieldsGet }), cache });

    const first = await client.fieldsGet("sale.order");
    const second = await client.fieldsGet("sale.order");
    expect(first).toEqual(second);
    expect(fieldsGet).toHaveBeenCalledTimes(1);
    expect(cache.get("fields:sale.order")).toEqual(first);
  });

  it("deduplicates concurrent metadata requests", async () => {
    let resolveFields: (value: Record<string, { string: string; type: string }>) => void = () => undefined;
    const fieldsGet = vi.fn(
      () =>
        new Promise<Record<string, { string: string; type: string }>>((resolve) => {
          resolveFields = resolve;
        }),
    );
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ fieldsGet }) });
    const first = client.fieldsGet("sale.order");
    const second = client.fieldsGet("sale.order");
    await new Promise((resolve) => setTimeout(resolve, 0));
    resolveFields({ name: { string: "Name", type: "char" } });
    const [a, b] = await Promise.all([first, second]);
    expect(a).toEqual(b);
    expect(fieldsGet).toHaveBeenCalledTimes(1);
  });

  it("adds model context to transport errors", async () => {
    const fieldsGet = vi.fn(async () => {
      throw new OdooError("not_found", "Object helpdesk.ticket doesn't exist");
    });
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ fieldsGet }) });
    await expect(client.fieldsGet("helpdesk.ticket")).rejects.toMatchObject({
      kind: "not_found",
      model: "helpdesk.ticket",
    });
  });
});

describe("OdooClient.getMenus", () => {
  const rawMenus = {
    root: { id: "root", name: "root", children: [1] },
    1: {
      id: 1,
      name: "Sales",
      children: [],
      actionID: 10,
      actionModel: "ir.actions.act_window",
      actionPath: "sales",
    },
  };

  it("normalizes menus and caches them across calls", async () => {
    const loadMenus = vi.fn(async () => rawMenus);
    const cache = new MemoryCache();
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ loadMenus }), cache });

    const first = await client.getMenus();
    const second = await client.getMenus();
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ id: 1, name: "Sales", path: "Sales", actionId: 10, modern: true });
    expect(second).toEqual(first);
    expect(loadMenus).toHaveBeenCalledTimes(1);
    expect(cache.get("menus:v2")).toEqual(first);
  });

  it("uses cached menus without hitting the transport", async () => {
    const loadMenus = vi.fn(async () => rawMenus);
    const cache = new MemoryCache();
    cache.set("menus:v2", [
      { id: 1, name: "Cached", path: "Cached", actionId: 10, actionModel: "ir.actions.act_window", modern: true },
    ]);
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ loadMenus }), cache });

    const menus = await client.getMenus();
    expect(menus[0].name).toBe("Cached");
    expect(loadMenus).not.toHaveBeenCalled();
  });
});

describe("OdooClient other methods", () => {
  it("reads a record and reports missing records", async () => {
    const read = vi.fn(async () => [{ id: 5, name: "SO005" }]);
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ read }) });
    expect(await client.getRecord("sale.order", 5, ["name"])).toEqual({ id: 5, name: "SO005" });

    const emptyClient = new OdooClient({
      profile: testProfile,
      transport: fakeTransport({ read: vi.fn(async () => []) }),
    });
    await expect(emptyClient.getRecord("sale.order", 5, ["name"])).rejects.toMatchObject({
      kind: "not_found",
      model: "sale.order",
    });
  });

  it("returns the detected transport mode from testConnection", async () => {
    const transport = fakeTransport({ mode: "jsonrpc" });
    const client = new OdooClient({ profile: testProfile, transport });
    expect(await client.testConnection()).toEqual({ mode: "jsonrpc" });
    expect(transport.testConnection).toHaveBeenCalled();
  });

  it("rethrows abort errors untouched", async () => {
    const abort = new Error("aborted");
    abort.name = "AbortError";
    const client = new OdooClient({
      profile: testProfile,
      transport: fakeTransport({
        searchRead: vi.fn(async () => {
          throw abort;
        }),
      }),
    });
    try {
      await client.searchRead("sale.order", [], { fields: ["id"] });
      throw new Error("expected rejection");
    } catch (error) {
      expect(isAbortError(error)).toBe(true);
      expect(error).toBe(abort);
    }
  });

  it("passes through nameSearch and searchCount", async () => {
    const nameSearch = vi.fn(async () => [[1, "SO001"]] as Array<[number, string]>);
    const searchCount = vi.fn(async () => 4);
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ nameSearch, searchCount }) });
    expect(await client.nameSearch("sale.order", "SO", { limit: 3 })).toEqual([[1, "SO001"]]);
    expect(await client.searchCount("sale.order", [])).toBe(4);
  });
});

describe("COR-05 search query safety", () => {
  const configWithoutSearchFields: ModelConfig = {
    model: "sale.order",
    title: "Sale Orders",
    titleField: "name",
    searchFields: ["name", "partner_id"],
    listFields: ["state"],
    orderBy: "id desc",
    filters: [{ key: "all", title: "All", domain: [] }],
    columns: [],
  };

  it("returns no results for a non-empty query when no configured search fields are available", async () => {
    const searchRead = vi.fn(async () => [{ id: 1, name: "SO001" }]);
    const fieldsGet = vi.fn(async () => ({ state: { string: "Status", type: "selection" } }));
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ searchRead, fieldsGet }) });

    const result = await client.searchRecords(configWithoutSearchFields, "abc", "all", 25);
    expect(result).toEqual([]);
    expect(searchRead).not.toHaveBeenCalled();
  });

  it("preserves empty-query behavior when no configured search fields are available", async () => {
    const searchRead = vi.fn(async () => [{ id: 1, state: "sale" }]);
    const fieldsGet = vi.fn(async () => ({ state: { string: "Status", type: "selection" } }));
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ searchRead, fieldsGet }) });

    const result = await client.searchRecords(configWithoutSearchFields, "   ", "all", 25);
    expect(result).toEqual([{ id: 1, state: "sale" }]);
    expect(searchRead).toHaveBeenCalledWith(
      "sale.order",
      [],
      { fields: ["state"], limit: 25, order: "id desc" },
      undefined,
    );
  });
});

describe("SEC-02 existing profile enforcement", () => {
  it("blocks an existing remote HTTP profile before any request is sent", async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, text: async () => "[]" }) as unknown as Response);
    const client = new OdooClient({
      profile: { ...testProfile, url: "http://legacy.example.com" },
      fetchImpl,
    });

    await expect(client.testConnection()).rejects.toMatchObject({ kind: "insecure_url" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("allows loopback HTTP only when the explicit development exception is enabled", async () => {
    const fetchImpl = vi.fn(
      async () =>
        ({
          ok: true,
          status: 200,
          text: async () => "[]",
        }) as unknown as Response,
    );
    const client = new OdooClient({
      profile: { ...testProfile, url: "http://127.0.0.1:8069" },
      fetchImpl,
      allowInsecureLoopback: true,
    });

    await expect(client.testConnection()).resolves.toEqual({ mode: "json2" });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe("COR-04 metadata-aware filter application", () => {
  it("falls back to All when the selected filter references a missing field", async () => {
    const searchRead = vi.fn(async () => []);
    const fieldsGet = vi.fn(async () => ({
      name: { string: "Name", type: "char" },
      email: { string: "Email", type: "char" },
      phone: { string: "Phone", type: "char" },
      city: { string: "City", type: "char" },
      is_company: { string: "Company", type: "boolean" },
      display_name: { string: "Display Name", type: "char" },
    }));
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ searchRead, fieldsGet }) });

    await client.searchRecords(CONTACT_CONFIG, "", "customers", 25);
    expect(searchRead).toHaveBeenCalledWith(
      "res.partner",
      [],
      { fields: ["name", "email", "phone", "city", "display_name"], limit: 25, order: "name asc, id asc" },
      undefined,
    );
  });

  it("does not send the unsupported Sale Orders Done domain on Odoo 17+", async () => {
    const searchRead = vi.fn(async () => []);
    const fieldsGet = vi.fn(async () => ({
      name: { string: "Name", type: "char" },
      partner_id: { string: "Customer", type: "many2one" },
      client_order_ref: { string: "Customer Reference", type: "char" },
      state: {
        string: "Status",
        type: "selection",
        selection: [
          ["draft", "Quotation"],
          ["sent", "Quotation Sent"],
          ["sale", "Sales Order"],
          ["cancel", "Cancelled"],
        ],
      },
      display_name: { string: "Display Name", type: "char" },
    }));
    const client = new OdooClient({ profile: testProfile, transport: fakeTransport({ searchRead, fieldsGet }) });

    await client.searchRecords(SALE_ORDER_CONFIG, "", "done", 25);
    expect(searchRead).toHaveBeenCalledWith(
      "sale.order",
      [],
      {
        fields: ["name", "partner_id", "client_order_ref", "state", "display_name"],
        limit: 25,
        order: "date_order desc, id desc",
      },
      undefined,
    );
  });
});

describe("COR-06 record-not-found error metadata", () => {
  it("marks missing records with their record id", async () => {
    const client = new OdooClient({
      profile: testProfile,
      transport: fakeTransport({ read: vi.fn(async () => []) }),
    });
    try {
      await client.getRecord("sale.order", 5, ["name"]);
      throw new Error("expected rejection");
    } catch (error) {
      expect(error).toMatchObject({ kind: "not_found", model: "sale.order", recordId: 5 });
    }
  });
});

describe("PERF-01 menu loading independence", () => {
  it("does not block record searches on a pending menu request", async () => {
    const never = new Promise<unknown>(() => undefined);
    const searchRead = vi.fn(async () => [{ id: 1, name: "SO001" }]);
    const fieldsGet = vi.fn(async () => ({ name: { string: "Name", type: "char" } }));
    const loadMenus = vi.fn(async () => never);
    const client = new OdooClient({
      profile: testProfile,
      transport: fakeTransport({ searchRead, fieldsGet, loadMenus }),
    });

    const menusPromise = client.getMenus();
    const records = await client.searchRecords(SALE_ORDER_CONFIG, "SO", "all", 25);
    expect(records).toEqual([{ id: 1, name: "SO001" }]);
    expect(loadMenus).toHaveBeenCalledTimes(1);
    void menusPromise;
  });
});
