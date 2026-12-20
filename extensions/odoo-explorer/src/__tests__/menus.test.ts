import { describe, expect, it } from "vitest";
import { buildMenuUrl, normalizeMenus, searchMenus } from "../lib/menus";

const modernRaw = {
  root: { id: "root", name: "root", children: [10, 20, 32] },
  10: {
    id: 10,
    name: "Sales",
    children: [11],
    actionID: 100,
    actionModel: "ir.actions.act_window",
    actionPath: "sales",
  },
  11: {
    id: 11,
    name: "Orders",
    children: [],
    actionID: 101,
    actionModel: "ir.actions.act_window",
    actionPath: "sales/orders",
  },
  20: {
    id: 20,
    name: "Settings",
    children: [],
    actionID: 200,
    actionModel: "ir.actions.act_window",
    actionPath: false,
  },
  30: {
    id: 30,
    name: "Server Action Menu",
    children: [],
    actionID: 300,
    actionModel: "ir.actions.server",
    actionPath: false,
  },
  31: { id: 31, name: "Container", children: [], actionID: false, actionModel: false, actionPath: false },
  32: {
    id: 32,
    name: "Dashboard",
    children: [],
    actionID: 320,
    actionModel: "ir.actions.client",
    actionPath: "dashboard",
  },
};

const legacyRaw = {
  root: { id: "root", name: "root", children: [10] },
  10: { id: 10, name: "Sales", children: [11], actionID: 100, actionModel: "ir.actions.act_window" },
  11: { id: 11, name: "Orders", children: [], actionID: 101, actionModel: "ir.actions.act_window" },
};

describe("normalizeMenus", () => {
  it("normalizes modern menus, builds paths and keeps only openable actions", () => {
    const menus = normalizeMenus(modernRaw);
    expect(menus).toHaveLength(4);
    const byId = new Map(menus.map((menu) => [menu.id, menu]));

    expect(byId.get(11)).toMatchObject({
      name: "Orders",
      path: "Sales / Orders",
      actionId: 101,
      actionModel: "ir.actions.act_window",
      actionPath: "sales/orders",
      modern: true,
    });
    expect(byId.get(10)?.path).toBe("Sales");
    expect(byId.get(20)).toMatchObject({ name: "Settings", modern: true });
    expect(byId.get(20)?.actionPath).toBeUndefined();
    expect(byId.get(32)).toMatchObject({ actionModel: "ir.actions.client", path: "Dashboard" });
    expect(byId.has(30)).toBe(false);
    expect(byId.has(31)).toBe(false);
    expect(menus.map((menu) => menu.id)).toEqual([10, 11, 20, 32]);
  });

  it("handles legacy menu payloads without actionPath", () => {
    const menus = normalizeMenus(legacyRaw);
    expect(menus).toHaveLength(2);
    const orders = menus.find((menu) => menu.id === 11);
    expect(orders).toMatchObject({ path: "Sales / Orders", modern: false });
    expect(orders?.actionPath).toBeUndefined();
  });

  it("returns an empty list for invalid payloads", () => {
    expect(normalizeMenus(null)).toEqual([]);
    expect(normalizeMenus([])).toEqual([]);
    expect(normalizeMenus({ root: { id: "root", children: [] } })).toEqual([]);
  });
});

describe("buildMenuUrl", () => {
  const base = "https://example.odoo.com/";

  it("uses action paths on modern Odoo versions", () => {
    const menus = normalizeMenus(modernRaw);
    const orders = menus.find((menu) => menu.id === 11)!;
    expect(buildMenuUrl(base, orders)).toBe("https://example.odoo.com/odoo/sales/orders?menu_id=11");
  });

  it("falls back to action-<id> when no action path exists", () => {
    const menus = normalizeMenus(modernRaw);
    const settings = menus.find((menu) => menu.id === 20)!;
    expect(buildMenuUrl(base, settings)).toBe("https://example.odoo.com/odoo/action-200?menu_id=20");
  });

  it("uses legacy hash URLs on older Odoo versions", () => {
    const menus = normalizeMenus(legacyRaw);
    const orders = menus.find((menu) => menu.id === 11)!;
    expect(buildMenuUrl(base, orders)).toBe("https://example.odoo.com/web#menu_id=11&action=101");
  });

  it("encodes action path segments", () => {
    const menu = {
      id: 5,
      name: "My App",
      path: "My App",
      actionId: 50,
      actionModel: "ir.actions.act_window",
      actionPath: "my app/orders list",
      modern: true,
      order: 1,
    };
    expect(buildMenuUrl(base, menu)).toBe("https://example.odoo.com/odoo/my%20app/orders%20list?menu_id=5");
  });
});

describe("searchMenus", () => {
  const menus = normalizeMenus(modernRaw);

  it("matches tokens across name and path", () => {
    const matches = searchMenus(menus, "sales orders");
    expect(matches.map((menu) => menu.id)).toEqual([11]);
  });

  it("returns matches in Odoo menu sequence order rather than alphabetical order", () => {
    const matches = searchMenus(menus, "s");
    expect(matches.map((menu) => menu.id)).toEqual([10, 11, 20, 32]);
    expect(searchMenus(menus, "orders").map((menu) => menu.id)).toEqual([11]);
  });

  it("respects the limit and ignores empty queries", () => {
    expect(searchMenus(menus, "s", 1)).toHaveLength(1);
    expect(searchMenus(menus, "   ")).toEqual([]);
    expect(searchMenus(menus, "zzz")).toEqual([]);
  });
});
