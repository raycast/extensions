import { normalizeBaseUrl } from "./url";

export interface MenuEntry {
  id: number;
  name: string;
  path: string;
  actionId: number;
  actionModel: string;
  actionPath?: string;
  modern: boolean;
  order: number;
}

const OPENABLE_ACTION_MODELS = new Set(["ir.actions.act_window", "ir.actions.client"]);

interface RawMenu {
  id?: unknown;
  name?: unknown;
  children?: unknown;
  actionID?: unknown;
  actionModel?: unknown;
  actionPath?: unknown;
}

export function normalizeMenus(raw: unknown): MenuEntry[] {
  if (typeof raw !== "object" || raw === null) {
    return [];
  }

  const rawRecord = raw as Record<string, unknown>;
  const menus = new Map<number, RawMenu>();
  const parentOf = new Map<number, number>();
  let modern = false;

  for (const value of Object.values(rawRecord)) {
    if (typeof value !== "object" || value === null) {
      continue;
    }
    const menu = value as RawMenu;
    if (Object.prototype.hasOwnProperty.call(menu, "actionPath")) {
      modern = true;
    }
    const id = typeof menu.id === "number" ? menu.id : Number(menu.id);
    if (!Number.isFinite(id)) {
      continue;
    }
    menus.set(id, menu);
    if (Array.isArray(menu.children)) {
      for (const child of menu.children) {
        const childId = typeof child === "number" ? child : Number(child);
        if (Number.isFinite(childId)) {
          parentOf.set(childId, id);
        }
      }
    }
  }

  const pathCache = new Map<number, string>();
  const buildPath = (id: number, seen: Set<number>): string => {
    const cached = pathCache.get(id);
    if (cached !== undefined) {
      return cached;
    }
    const menu = menus.get(id);
    if (!menu) {
      return "";
    }
    const name = typeof menu.name === "string" ? menu.name.trim() : "";
    if (seen.has(id)) {
      return name;
    }
    seen.add(id);
    const parentId = parentOf.get(id);
    const parentPath = parentId !== undefined && menus.has(parentId) ? buildPath(parentId, seen) : "";
    const path = parentPath ? `${parentPath} / ${name}` : name;
    pathCache.set(id, path);
    return path;
  };

  const orderedIds: number[] = [];
  const visited = new Set<number>();
  const visit = (id: number) => {
    if (visited.has(id)) {
      return;
    }
    const menu = menus.get(id);
    if (!menu) {
      return;
    }
    visited.add(id);
    orderedIds.push(id);
    if (Array.isArray(menu.children)) {
      for (const child of menu.children) {
        const childId = typeof child === "number" ? child : Number(child);
        if (Number.isFinite(childId)) {
          visit(childId);
        }
      }
    }
  };

  const root = rawRecord.root as RawMenu | undefined;
  if (root && Array.isArray(root.children)) {
    for (const child of root.children) {
      const childId = typeof child === "number" ? child : Number(child);
      if (Number.isFinite(childId)) {
        visit(childId);
      }
    }
  }
  for (const id of menus.keys()) {
    if (!visited.has(id)) {
      visit(id);
    }
  }

  const entries: MenuEntry[] = [];
  for (const id of orderedIds) {
    const menu = menus.get(id);
    if (!menu) {
      continue;
    }
    const actionId = typeof menu.actionID === "number" ? menu.actionID : Number(menu.actionID);
    const actionModel = typeof menu.actionModel === "string" ? menu.actionModel : "";
    const name = typeof menu.name === "string" ? menu.name.trim() : "";
    if (!name || !Number.isFinite(actionId) || actionId === 0 || !OPENABLE_ACTION_MODELS.has(actionModel)) {
      continue;
    }
    const actionPath = typeof menu.actionPath === "string" && menu.actionPath ? menu.actionPath : undefined;
    const path = buildPath(id, new Set()) || name;
    entries.push({
      id,
      name,
      path,
      actionId,
      actionModel,
      ...(actionPath ? { actionPath } : {}),
      modern,
      order: entries.length,
    });
  }

  return entries;
}

export function buildMenuUrl(baseUrl: string, menu: MenuEntry): string {
  const base = normalizeBaseUrl(baseUrl);
  if (menu.modern) {
    if (menu.actionPath) {
      const encodedPath = menu.actionPath.split("/").filter(Boolean).map(encodeURIComponent).join("/");
      if (encodedPath) {
        return `${base}/odoo/${encodedPath}?menu_id=${menu.id}`;
      }
    }
    return `${base}/odoo/action-${menu.actionId}?menu_id=${menu.id}`;
  }
  return `${base}/web#menu_id=${menu.id}&action=${menu.actionId}`;
}

export function searchMenus(menus: MenuEntry[], query: string, limit = 5): MenuEntry[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) {
    return [];
  }
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const matches: MenuEntry[] = [];

  for (const menu of menus) {
    const haystack = `${menu.name.toLowerCase()} ${menu.path.toLowerCase()}`;
    if (tokens.every((token) => haystack.includes(token))) {
      matches.push(menu);
    }
  }

  matches.sort((a, b) => a.order - b.order);
  return matches.slice(0, limit);
}
