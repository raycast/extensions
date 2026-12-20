import { describe, expect, it } from "vitest";
import { JsonRpcTransport } from "../lib/transport/jsonrpc";
import { createMockFetch, MockCall, MockResponse, testProfile } from "./helpers";

type Params = { service: string; method: string; args: unknown[] };

function makeTransport(
  handler: (call: MockCall, params: Params) => MockResponse,
  options: { authResult?: number | false } = {},
) {
  const authResult = options.authResult ?? 7;
  const mock = createMockFetch((call) => {
    const params = (call.body?.params ?? {}) as Params;
    if (params.service === "common" && params.method === "authenticate") {
      return { status: 200, body: { result: authResult } };
    }
    return handler(call, params);
  });
  const transport = new JsonRpcTransport({ profile: testProfile, fetchImpl: mock.fetchImpl });
  return { transport, ...mock };
}

describe("JsonRpcTransport", () => {
  it("authenticates once and executes search_read through execute_kw", async () => {
    const { transport, calls } = makeTransport(() => ({ status: 200, body: { result: [{ id: 1, name: "SO001" }] } }));

    const first = await transport.searchRead("sale.order", [["state", "=", "sale"]], {
      fields: ["name"],
      limit: 10,
      order: "date_order desc",
    });
    const second = await transport.searchRead("sale.order", [], { fields: ["name"] });

    expect(first).toEqual([{ id: 1, name: "SO001" }]);
    expect(second).toEqual([{ id: 1, name: "SO001" }]);
    expect(calls).toHaveLength(3);

    expect(calls[0].url).toBe("https://example.odoo.com/jsonrpc");
    expect(calls[0].body?.params).toEqual({
      service: "common",
      method: "authenticate",
      args: ["testdb", "admin", "secret-key"],
    });

    expect(calls[1].body?.params).toEqual({
      service: "object",
      method: "execute_kw",
      args: [
        "testdb",
        7,
        "secret-key",
        "sale.order",
        "search_read",
        [[["state", "=", "sale"]]],
        { fields: ["name"], limit: 10, order: "date_order desc" },
      ],
    });
  });

  it("maps helper methods to the right Odoo methods and arguments", async () => {
    const { transport, calls } = makeTransport((_call, params) => {
      const modelMethod = params.args[4] as string;
      if (modelMethod === "name_search") {
        return { status: 200, body: { result: [[1, "Azure Interior"]] } };
      }
      if (modelMethod === "fields_get") {
        return { status: 200, body: { result: { name: { string: "Name", type: "char" } } } };
      }
      if (modelMethod === "read") {
        return { status: 200, body: { result: [{ id: 1, name: "SO001" }] } };
      }
      return { status: 200, body: { result: 3 } };
    });

    expect(await transport.nameSearch("res.partner", "az", { limit: 5 })).toEqual([[1, "Azure Interior"]]);
    expect(calls[1].body?.params).toEqual({
      service: "object",
      method: "execute_kw",
      args: ["testdb", 7, "secret-key", "res.partner", "name_search", [], { name: "az", limit: 5 }],
    });

    expect(await transport.fieldsGet("res.partner")).toEqual({ name: { string: "Name", type: "char" } });
    expect((calls[2].body?.params as Params).args[3]).toBe("res.partner");
    expect((calls[2].body?.params as Params).args[4]).toBe("fields_get");

    expect(await transport.read("sale.order", [1], ["name"])).toEqual([{ id: 1, name: "SO001" }]);
    expect((calls[3].body?.params as Params).args[4]).toBe("read");
    expect((calls[3].body?.params as Params).args[5]).toEqual([[1]]);
    expect((calls[3].body?.params as Params).args[6]).toEqual({ fields: ["name"] });

    expect(await transport.searchCount("sale.order", [["state", "=", "sale"]])).toBe(3);
    expect((calls[4].body?.params as Params).args[4]).toBe("search_count");
    expect((calls[4].body?.params as Params).args[5]).toEqual([[["state", "=", "sale"]]]);
  });

  it("fails with auth when authenticate returns false", async () => {
    const { transport } = makeTransport(() => ({ status: 200, body: { result: [] } }), { authResult: false });
    await expect(transport.searchRead("sale.order", [], { fields: ["id"] })).rejects.toMatchObject({ kind: "auth" });
  });

  it("maps JSON-RPC error envelopes", async () => {
    const access = makeTransport(() => ({
      status: 200,
      body: { error: { data: { name: "odoo.exceptions.AccessError", message: "Access denied" } } },
    }));
    await expect(access.transport.searchRead("sale.order", [], { fields: ["id"] })).rejects.toMatchObject({
      kind: "forbidden",
      model: "sale.order",
    });

    const missing = makeTransport(() => ({
      status: 200,
      body: { error: { data: { name: "builtins.KeyError", message: "Object helpdesk.ticket doesn't exist" } } },
    }));
    await expect(missing.transport.searchRead("helpdesk.ticket", [], { fields: ["id"] })).rejects.toMatchObject({
      kind: "not_found",
      model: "helpdesk.ticket",
    });

    const validation = makeTransport(() => ({
      status: 200,
      body: { error: { data: { name: "odoo.exceptions.ValidationError", message: "Bad domain" } } },
    }));
    await expect(validation.transport.searchRead("sale.order", [], { fields: ["id"] })).rejects.toMatchObject({
      kind: "validation",
    });
  });

  it("maps HTTP errors and malformed responses", async () => {
    const unauthorized = makeTransport(() => ({ status: 401, text: "Unauthorized" }));
    await expect(unauthorized.transport.searchRead("sale.order", [], { fields: ["id"] })).rejects.toMatchObject({
      kind: "auth",
    });

    const malformed = makeTransport(() => ({ status: 200, text: "not json" }));
    await expect(malformed.transport.searchRead("sale.order", [], { fields: ["id"] })).rejects.toMatchObject({
      kind: "validation",
    });
  });

  it("loads the web menu tree through execute_kw", async () => {
    const { transport, calls } = makeTransport(() => ({
      status: 200,
      body: { result: { root: { id: "root", children: [] } } },
    }));
    const menus = await transport.loadMenus();
    expect(menus).toEqual({ root: { id: "root", children: [] } });
    expect((calls[1].body?.params as Params).args).toEqual([
      "testdb",
      7,
      "secret-key",
      "ir.ui.menu",
      "load_web_menus",
      [false],
      {},
    ]);
  });

  it("testConnection authenticates and reads res.company", async () => {
    const { transport, calls } = makeTransport(() => ({ status: 200, body: { result: [] } }));
    await transport.testConnection();
    expect(calls).toHaveLength(2);
    expect((calls[1].body?.params as Params).args[3]).toBe("res.company");
  });
});

describe("JsonRpcTransport security controls", () => {
  it("rejects insecure remote HTTP before authenticating", () => {
    expect(() => new JsonRpcTransport({ profile: { ...testProfile, url: "http://example.odoo.com" } })).toThrow(
      /HTTPS/,
    );
  });

  it("does not follow cross-origin redirects and never sends the API key to the target", async () => {
    const mock = createMockFetch(() => ({
      status: 307,
      headers: { location: "https://evil.example/jsonrpc" },
    }));
    const transport = new JsonRpcTransport({ profile: testProfile, fetchImpl: mock.fetchImpl });
    await expect(transport.searchRead("sale.order", [], { fields: ["id"] })).rejects.toMatchObject({
      kind: "redirect",
      status: 307,
    });
    expect(mock.calls).toHaveLength(1);
    expect(mock.calls[0].init?.redirect).toBe("manual");
    expect(JSON.stringify(mock.calls[0].body)).toContain("secret-key");
    await expect(transport.searchRead("sale.order", [], { fields: ["id"] })).rejects.toThrow(
      /Update the Odoo URL in your profile/,
    );
    expect(mock.calls).toHaveLength(2);
  });

  it("blocks HTTPS-to-HTTP redirects before the authentication body is sent", async () => {
    const mock = createMockFetch(() => ({
      status: 302,
      headers: { location: "http://example.odoo.com/jsonrpc" },
    }));
    const transport = new JsonRpcTransport({ profile: testProfile, fetchImpl: mock.fetchImpl });
    await expect(transport.searchRead("sale.order", [], { fields: ["id"] })).rejects.toMatchObject({
      kind: "redirect",
      status: 302,
    });
    expect(mock.calls).toHaveLength(1);
  });
});

describe("JsonRpcTransport error sanitization (SEC-06)", () => {
  it("sanitizes and truncates server error messages before exposing them", async () => {
    const long = `<script>alert(1)</script><i>Boom</i> ${"a".repeat(500)}`;
    const { transport } = makeTransport(() => ({
      status: 200,
      body: { error: { data: { name: "builtins.ValueError", message: long } } },
    }));
    try {
      await transport.searchRead("sale.order", [], { fields: ["id"] });
      throw new Error("expected rejection");
    } catch (error) {
      const err = error as Error & { message: string };
      expect(err.message).not.toContain("<script");
      expect(err.message).not.toContain("<i>");
      expect(err.message.length).toBeLessThanOrEqual(300);
    }
  });
});

describe("JsonRpcTransport concurrent authentication (PERF-03)", () => {
  it("deduplicates concurrent authenticate requests", async () => {
    let releaseAuth: (response: MockResponse) => void = () => undefined;
    const authGate = new Promise<MockResponse>((resolve) => {
      releaseAuth = resolve;
    });
    const mock = createMockFetch((call) => {
      const params = (call.body?.params ?? {}) as Params;
      if (params.service === "common" && params.method === "authenticate") {
        return authGate;
      }
      return { status: 200, body: { result: [] } };
    });
    const transport = new JsonRpcTransport({ profile: testProfile, fetchImpl: mock.fetchImpl });

    const first = transport.searchRead("sale.order", [], { fields: ["id"] });
    const second = transport.searchRead("sale.order", [], { fields: ["id"] });
    releaseAuth({ status: 200, body: { result: 7 } });
    await Promise.all([first, second]);

    const authCalls = mock.calls.filter((call) => (call.body?.params as Params)?.service === "common");
    const executeCalls = mock.calls.filter((call) => (call.body?.params as Params)?.service === "object");
    expect(authCalls).toHaveLength(1);
    expect(executeCalls).toHaveLength(2);
  });

  it("retries authentication after a failed attempt", async () => {
    let authAttempts = 0;
    const mock = createMockFetch((call) => {
      const params = (call.body?.params ?? {}) as Params;
      if (params.service === "common" && params.method === "authenticate") {
        authAttempts += 1;
        return { status: 200, body: { result: authAttempts === 1 ? false : 7 } };
      }
      return { status: 200, body: { result: [] } };
    });
    const transport = new JsonRpcTransport({ profile: testProfile, fetchImpl: mock.fetchImpl });

    await expect(transport.searchRead("sale.order", [], { fields: ["id"] })).rejects.toMatchObject({ kind: "auth" });
    await expect(transport.searchRead("sale.order", [], { fields: ["id"] })).resolves.toEqual([]);
    expect(authAttempts).toBe(2);
  });
});
