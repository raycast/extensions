import { describe, expect, it } from "vitest";
import { isAbortError, OdooError } from "../lib/errors";
import { FetchLike } from "../lib/transport/http";
import { Json2Transport } from "../lib/transport/json2";
import { createMockFetch, headersOf, testProfile } from "./helpers";

function makeTransport(handler: Parameters<typeof createMockFetch>[0]) {
  const mock = createMockFetch(handler);
  const transport = new Json2Transport({ profile: testProfile, fetchImpl: mock.fetchImpl });
  return { transport, ...mock };
}

describe("Json2Transport requests", () => {
  it("sends search_read to /json/2 with bearer auth and database header", async () => {
    const { transport, calls } = makeTransport(() => ({ status: 200, body: [{ id: 1, name: "SO001" }] }));
    const result = await transport.searchRead("sale.order", [["state", "=", "sale"]], {
      fields: ["name", "state"],
      limit: 10,
      order: "date_order desc",
    });
    expect(result).toEqual([{ id: 1, name: "SO001" }]);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://example.odoo.com/json/2/sale.order/search_read");
    const headers = headersOf(calls[0].init);
    expect(headers.Authorization).toBe("bearer secret-key");
    expect(headers["X-Odoo-Database"]).toBe("testdb");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(calls[0].body).toEqual({
      domain: [["state", "=", "sale"]],
      fields: ["name", "state"],
      limit: 10,
      order: "date_order desc",
    });
  });

  it("omits optional search parameters when absent", async () => {
    const { transport, calls } = makeTransport(() => ({ status: 200, body: [] }));
    await transport.searchRead("res.partner", [], { fields: ["name"] });
    expect(calls[0].body).toEqual({ domain: [], fields: ["name"] });
  });

  it("passes offset and context when provided", async () => {
    const { transport, calls } = makeTransport(() => ({ status: 200, body: [] }));
    await transport.searchRead("res.partner", [], {
      fields: ["name"],
      offset: 20,
      context: { lang: "en_US" },
    });
    expect(calls[0].body).toMatchObject({ offset: 20, context: { lang: "en_US" } });
  });

  it("calls name_search, fields_get, read and search_count with top-level params", async () => {
    const { transport, calls } = makeTransport((call) => {
      if (call.url.endsWith("/name_search")) {
        return { status: 200, body: [[1, "Azure Interior"]] };
      }
      if (call.url.endsWith("/fields_get")) {
        return { status: 200, body: { name: { string: "Name", type: "char" } } };
      }
      if (call.url.endsWith("/read")) {
        return { status: 200, body: [{ id: 1, name: "SO001" }] };
      }
      return { status: 200, body: 3 };
    });

    expect(await transport.nameSearch("res.partner", "az", { limit: 5 })).toEqual([[1, "Azure Interior"]]);
    expect(calls[0].body).toEqual({ name: "az", limit: 5 });

    const fields = await transport.fieldsGet("res.partner");
    expect(fields).toEqual({ name: { string: "Name", type: "char" } });
    expect(calls[1].url).toContain("/json/2/res.partner/fields_get");
    expect(calls[1].body).toHaveProperty("attributes");

    expect(await transport.read("sale.order", [1], ["name"])).toEqual([{ id: 1, name: "SO001" }]);
    expect(calls[2].body).toEqual({ ids: [1], fields: ["name"] });

    expect(await transport.searchCount("sale.order", [["state", "=", "sale"]])).toBe(3);
    expect(calls[3].url).toContain("/json/2/sale.order/search_count");
    expect(calls[3].body).toEqual({ domain: [["state", "=", "sale"]] });
  });

  it("loads the web menu tree through load_web_menus", async () => {
    const { transport, calls } = makeTransport(() => ({ status: 200, body: { root: { id: "root", children: [] } } }));
    const menus = await transport.loadMenus();
    expect(menus).toEqual({ root: { id: "root", children: [] } });
    expect(calls[0].url).toBe("https://example.odoo.com/json/2/ir.ui.menu/load_web_menus");
    expect(calls[0].body).toEqual({ debug: false });
  });

  it("omits the database header when the profile has no database", async () => {
    const mock = createMockFetch(() => ({ status: 200, body: [] }));
    const transport = new Json2Transport({
      profile: { ...testProfile, database: "" },
      fetchImpl: mock.fetchImpl,
    });
    await transport.searchRead("res.company", [], { fields: ["id"], limit: 1 });
    expect(headersOf(mock.calls[0].init)["X-Odoo-Database"]).toBeUndefined();
  });
});

describe("Json2Transport errors", () => {
  it("maps HTTP 401 to auth", async () => {
    const { transport } = makeTransport(() => ({ status: 401, body: { message: "Unauthorized" } }));
    await expect(transport.searchRead("sale.order", [], { fields: ["id"] })).rejects.toMatchObject({
      kind: "auth",
      status: 401,
    });
  });

  it("maps AccessError to forbidden", async () => {
    const { transport } = makeTransport(() => ({
      status: 403,
      body: { name: "odoo.exceptions.AccessError", message: "Access denied" },
    }));
    await expect(transport.searchRead("sale.order", [], { fields: ["id"] })).rejects.toMatchObject({
      kind: "forbidden",
    });
  });

  it("maps missing models to not_found with the model name", async () => {
    const { transport } = makeTransport(() => ({
      status: 404,
      body: { message: "Object helpdesk.ticket doesn't exist" },
    }));
    await expect(transport.searchRead("helpdesk.ticket", [], { fields: ["id"] })).rejects.toMatchObject({
      kind: "not_found",
      model: "helpdesk.ticket",
    });
  });

  it("maps Odoo Online plan restrictions", async () => {
    const { transport } = makeTransport(() => ({
      status: 403,
      body: { message: "External API is not available on your subscription plan" },
    }));
    await expect(transport.searchRead("res.company", [], { fields: ["id"] })).rejects.toMatchObject({
      kind: "plan_restricted",
    });
  });

  it("maps server errors and non-JSON responses", async () => {
    const server = makeTransport(() => ({ status: 500, body: { message: "boom" } }));
    await expect(server.transport.searchRead("sale.order", [], { fields: ["id"] })).rejects.toMatchObject({
      kind: "server",
    });

    const html = makeTransport(() => ({ status: 200, text: "<html>not json</html>" }));
    await expect(html.transport.searchRead("sale.order", [], { fields: ["id"] })).rejects.toMatchObject({
      kind: "validation",
    });
  });

  it("maps network failures and timeouts", async () => {
    const mock = createMockFetch(() => {
      throw new TypeError("fetch failed");
    });
    const transport = new Json2Transport({ profile: testProfile, fetchImpl: mock.fetchImpl });
    await expect(transport.searchRead("sale.order", [], { fields: ["id"] })).rejects.toMatchObject({ kind: "network" });
  });

  it("propagates abort errors instead of wrapping them", async () => {
    const fetchImpl: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      });
    const transport = new Json2Transport({ profile: testProfile, fetchImpl });
    const controller = new AbortController();
    const pending = transport.searchRead("sale.order", [], { fields: ["id"] }, controller.signal);
    controller.abort();
    try {
      await pending;
      throw new Error("expected rejection");
    } catch (error) {
      expect(isAbortError(error)).toBe(true);
      expect(error).not.toBeInstanceOf(OdooError);
    }
  });
});

describe("Json2Transport security controls", () => {
  it("rejects remote HTTP and loopback HTTP without the explicit exception before fetching", () => {
    expect(() => new Json2Transport({ profile: { ...testProfile, url: "http://example.odoo.com" } })).toThrow(/HTTPS/);
    expect(() => new Json2Transport({ profile: { ...testProfile, url: "http://localhost:8069" } })).toThrow(
      /Allow HTTP for localhost/,
    );
    expect(
      () =>
        new Json2Transport({
          profile: { ...testProfile, url: "http://localhost:8069" },
          allowInsecureLoopback: true,
        }),
    ).not.toThrow();
  });

  it("does not follow redirects and returns an actionable error", async () => {
    const { transport, calls } = makeTransport(() => ({
      status: 307,
      headers: { location: "https://evil.example/collect" },
    }));
    await expect(transport.searchRead("sale.order", [], { fields: ["id"] })).rejects.toMatchObject({
      kind: "redirect",
      status: 307,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].init?.redirect).toBe("manual");
    await expect(transport.searchRead("sale.order", [], { fields: ["id"] })).rejects.toThrow(
      /Update the Odoo URL in your profile/,
    );
  });

  it("blocks HTTPS-to-HTTP redirects", async () => {
    const { transport, calls } = makeTransport(() => ({
      status: 308,
      headers: { location: "http://example.odoo.com/json/2/sale.order/search_read" },
    }));
    await expect(transport.searchRead("sale.order", [], { fields: ["id"] })).rejects.toMatchObject({
      kind: "redirect",
      status: 308,
    });
    expect(calls).toHaveLength(1);
  });
});

describe("Json2Transport error sanitization (SEC-06)", () => {
  it("sanitizes and truncates server error messages before exposing them", async () => {
    const long = `<script>alert(1)</script><b>Bad</b> ${"a".repeat(500)}`;
    const { transport } = makeTransport(() => ({ status: 400, body: { message: long } }));
    try {
      await transport.searchRead("sale.order", [], { fields: ["id"] });
      throw new Error("expected rejection");
    } catch (error) {
      const err = error as OdooError;
      expect(err.kind).toBe("validation");
      expect(err.message).not.toContain("<script");
      expect(err.message).not.toContain("<b>");
      expect(err.message.length).toBeLessThanOrEqual(300);
    }
  });
});
