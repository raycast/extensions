import { API_BASE } from "./api";
import { titleCase } from "./format";
import { isRelicItem } from "./relics";
import type { MarketItem, MarketOrder, MarketTopOrders, Platform, WarframeItem } from "../types";

export const MARKET_API = "https://api.warframe.market/v2";
export const MARKET_SITE = "https://warframe.market";

/** Required by warframe.market — requests without a descriptive UA get Cloudflare 403. */
const MARKET_USER_AGENT = "warframe-rc/1.0.0 (Raycast extension; https://www.raycast.com/store)";

type MarketPlatform = "pc" | "ps4" | "xbox" | "switch" | "mobile";

interface MarketItemI18n {
  name?: string;
}

interface MarketApiItem {
  id: string;
  slug: string;
  gameRef?: string;
  tags?: string[];
  vaulted?: boolean;
  ducats?: number;
  maxRank?: number;
  i18n?: Record<string, MarketItemI18n>;
}

interface WarframeStatImageItem {
  uniqueName?: string;
  name?: string;
  imageName?: string;
}

interface MarketApiEnvelope<T> {
  data?: T;
}

/** Cached after the first typed search so keystrokes don't re-download the catalog. */
let marketCatalogPromise: Promise<MarketItem[]> | undefined;

interface MarketApiOrderUser {
  id?: string;
  ingameName?: string;
  slug?: string;
  reputation?: number;
  platform?: string;
  status?: string;
  lastSeen?: string;
}

interface MarketApiOrder {
  id: string;
  type?: string;
  platinum?: number;
  quantity?: number;
  perTrade?: number;
  rank?: number;
  charges?: number;
  subtype?: string;
  user?: MarketApiOrderUser;
}

interface MarketApiTopOrders {
  sell?: MarketApiOrder[];
  buy?: MarketApiOrder[];
}

function marketHeaders(platform?: MarketPlatform): Record<string, string> {
  return {
    Accept: "application/json",
    Language: "en",
    "User-Agent": MARKET_USER_AGENT,
    ...(platform ? { Platform: platform } : {}),
  };
}

export function toMarketPlatform(platform: Platform): MarketPlatform {
  switch (platform) {
    case "ps4":
      return "ps4";
    case "xb1":
      return "xbox";
    case "swi":
      return "switch";
    case "pc":
    default:
      return "pc";
  }
}

export function marketItemUrl(slug: string): string {
  return `${MARKET_SITE}/items/${encodeURIComponent(slug)}`;
}

/** Map WFM tags into category/type labels in the same “A · B” style as Search Items. */
export function marketItemMetaFromTags(tags: string[]): { category?: string; type?: string } {
  const labels = tags.map((tag) => titleCase(tag.replace(/_/g, " "))).filter(Boolean);
  if (labels.length === 0) {
    return {};
  }
  if (labels.length === 1) {
    return { category: labels[0] };
  }
  return { category: labels[0], type: labels[1] };
}

export function marketItemSubtitle(item: Pick<MarketItem, "category" | "type" | "tags">): string {
  const category = item.category ?? marketItemMetaFromTags(item.tags).category;
  const type = item.type ?? marketItemMetaFromTags(item.tags).type;
  return [category, type].filter(Boolean).join(" · ");
}

/** List accessories for market rows — same style as Search Items (text + optional Vaulted tag). */
export function marketItemAccessories(item: Pick<MarketItem, "ducats" | "maxRank" | "vaulted">) {
  return [
    ...(typeof item.ducats === "number" ? [{ text: `${item.ducats} ducats` }] : []),
    ...(typeof item.maxRank === "number" ? [{ text: `Max R${item.maxRank}` }] : []),
    ...(item.vaulted ? [{ tag: { value: "Vaulted", color: "#9B59B6" } }] : []),
  ];
}

export function slugifyMarketName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function resolveMarketSlug(item: Pick<WarframeItem, "name">): string | undefined {
  const slug = slugifyMarketName(item.name);
  return slug || undefined;
}

/** Build a market list entry from a warframestat item (same image/category fields as Search Items). */
export function marketItemFromWarframeItem(item: WarframeItem): MarketItem | undefined {
  if (!item.tradable || isRelicItem(item)) {
    return undefined;
  }

  const slug = resolveMarketSlug(item);
  if (!slug) {
    return undefined;
  }

  return {
    id: item.uniqueName || slug,
    slug,
    gameRef: item.uniqueName,
    tags: [],
    name: item.name,
    imageName: item.imageName,
    vaulted: item.vaulted,
    category: item.category,
    type: item.type,
  };
}

async function fetchWarframeStatImageIndex(): Promise<{
  byUniqueName: Map<string, string>;
  byName: Map<string, string>;
}> {
  // `only=` keeps this ~2MB instead of the full ~70MB /items dump.
  const response = await fetch(`${API_BASE}/items?only=uniqueName,name,imageName`, {
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`Warframe API error ${response.status} for /items`);
  }

  const items = (await response.json()) as WarframeStatImageItem[];
  const byUniqueName = new Map<string, string>();
  const byName = new Map<string, string>();

  for (const item of items) {
    const imageName = item.imageName?.trim();
    if (!imageName) {
      continue;
    }
    if (item.uniqueName) {
      byUniqueName.set(item.uniqueName, imageName);
    }
    const name = item.name?.trim().toLowerCase();
    if (name && !byName.has(name)) {
      byName.set(name, imageName);
    }
  }

  return { byUniqueName, byName };
}

/** Component suffixes on market blueprint names (e.g. "Rhino Prime Neuroptics Blueprint"). */
const BLUEPRINT_COMPONENT_SUFFIXES = [
  "upper limb",
  "lower limb",
  "neuroptics",
  "avionics",
  "fuselage",
  "engines",
  "harness",
  "systems",
  "chassis",
  "receiver",
  "barrel",
  "wings",
  "stock",
  "blade",
  "handle",
  "grip",
  "string",
].sort((a, b) => b.length - a.length);

/** Strip a trailing " Blueprint" for display (keeps component names like Neuroptics). */
export function marketDisplayName(name: string): string {
  return (
    name
      .trim()
      .replace(/\s+blueprint$/i, "")
      .trim() || name
  );
}

/**
 * Market lists blueprints (e.g. "Rhino Prime Blueprint"); resolve the finished
 * product name for image lookup (component BPs map to the parent item).
 */
export function craftedItemNameFromBlueprint(name: string): string | undefined {
  const withoutBlueprint = marketDisplayName(name);
  if (withoutBlueprint === name.trim()) {
    return undefined;
  }

  const lower = withoutBlueprint.toLowerCase();
  for (const suffix of BLUEPRINT_COMPONENT_SUFFIXES) {
    if (lower.endsWith(` ${suffix}`)) {
      return withoutBlueprint.slice(0, -(suffix.length + 1)).trim();
    }
  }

  return withoutBlueprint;
}

function resolveImageName(
  item: { gameRef?: string; name: string },
  index: { byUniqueName: Map<string, string>; byName: Map<string, string> },
): string | undefined {
  if (item.gameRef) {
    const byRef = index.byUniqueName.get(item.gameRef);
    if (byRef) {
      return byRef;
    }
  }

  const exact = index.byName.get(item.name.trim().toLowerCase());
  if (exact) {
    return exact;
  }

  const crafted = craftedItemNameFromBlueprint(item.name);
  if (crafted) {
    const byCrafted = index.byName.get(crafted.toLowerCase());
    if (byCrafted) {
      return byCrafted;
    }

    // Prefer the finished product; fall back to the component name if indexed.
    const withoutBlueprint = marketDisplayName(item.name);
    if (withoutBlueprint.toLowerCase() !== crafted.toLowerCase()) {
      return index.byName.get(withoutBlueprint.toLowerCase());
    }
  }

  return undefined;
}

async function fetchMarketCatalog(): Promise<MarketItem[]> {
  const [response, imageIndex] = await Promise.all([
    fetch(`${MARKET_API}/items`, {
      headers: marketHeaders(),
    }),
    fetchWarframeStatImageIndex().catch(() => ({
      byUniqueName: new Map<string, string>(),
      byName: new Map<string, string>(),
    })),
  ]);

  if (!response.ok) {
    throw new Error(`Warframe.market error ${response.status}`);
  }

  const payload = (await response.json()) as MarketApiEnvelope<MarketApiItem[]>;
  const items = payload.data ?? [];

  return items
    .map((item): MarketItem | null => {
      const en = item.i18n?.en;
      const name = en?.name?.trim();
      if (!name || !item.slug) {
        return null;
      }

      const tags = item.tags ?? [];
      const meta = marketItemMetaFromTags(tags);
      const gameRef = item.gameRef ?? "";

      return {
        id: item.id,
        slug: item.slug,
        gameRef,
        tags,
        name,
        imageName: resolveImageName({ gameRef, name }, imageIndex),
        vaulted: item.vaulted,
        ducats: typeof item.ducats === "number" ? item.ducats : undefined,
        maxRank: typeof item.maxRank === "number" ? item.maxRank : undefined,
        category: meta.category,
        type: meta.type,
      };
    })
    .filter((item): item is MarketItem => item !== null);
}

function getMarketCatalog(): Promise<MarketItem[]> {
  if (!marketCatalogPromise) {
    marketCatalogPromise = fetchMarketCatalog().catch((error) => {
      marketCatalogPromise = undefined;
      throw error;
    });
  }

  return marketCatalogPromise;
}

/**
 * Filter the warframe.market catalog locally.
 * The catalog (~4k items) loads once on the first 2+ character search, then is reused.
 */
export async function searchMarketItems(query: string): Promise<MarketItem[]> {
  const trimmed = query.trim().toLowerCase();
  if (trimmed.length < 2) {
    return [];
  }

  const catalog = await getMarketCatalog();
  return catalog
    .filter((item) => item.name.toLowerCase().includes(trimmed) || item.slug.includes(trimmed))
    .slice(0, 100);
}

function parseMarketOrder(order: MarketApiOrder, fallbackType: "buy" | "sell"): MarketOrder | null {
  const name = order.user?.ingameName?.trim();
  if (!order.id || !name || typeof order.platinum !== "number") {
    return null;
  }

  const type = order.type === "buy" || order.type === "sell" ? order.type : fallbackType;

  return {
    id: order.id,
    type,
    platinum: order.platinum,
    quantity: typeof order.quantity === "number" ? order.quantity : 1,
    perTrade: order.perTrade,
    rank: order.rank,
    charges: order.charges,
    subtype: order.subtype,
    user: {
      id: order.user?.id ?? order.id,
      ingameName: name,
      slug: order.user?.slug,
      reputation: order.user?.reputation,
      platform: order.user?.platform,
      status: order.user?.status,
      lastSeen: order.user?.lastSeen,
    },
  };
}

export async function fetchMarketTopOrders(slug: string, platform: Platform = "pc"): Promise<MarketTopOrders> {
  const response = await fetch(`${MARKET_API}/orders/item/${encodeURIComponent(slug)}/top`, {
    headers: marketHeaders(toMarketPlatform(platform)),
  });

  if (!response.ok) {
    throw new Error(`Warframe.market orders error ${response.status}`);
  }

  const payload = (await response.json()) as MarketApiEnvelope<MarketApiTopOrders>;
  const data = payload.data ?? {};

  return {
    sell: (data.sell ?? [])
      .map((order) => parseMarketOrder(order, "sell"))
      .filter((order): order is MarketOrder => order !== null),
    buy: (data.buy ?? [])
      .map((order) => parseMarketOrder(order, "buy"))
      .filter((order): order is MarketOrder => order !== null),
  };
}

export function marketWhisperMessage(itemName: string, order: MarketOrder): string {
  const verb = order.type === "sell" ? "buy" : "sell";
  return `/w ${order.user.ingameName} Hi! I want to ${verb}: ${itemName} for ${order.platinum} platinum. (warframe.market)`;
}

export function formatOrderStatus(status: string | undefined): string {
  switch (status) {
    case "ingame":
      return "In game";
    case "online":
      return "Online";
    case "offline":
      return "Offline";
    default:
      return status ? status.replace(/_/g, " ") : "Unknown";
  }
}
